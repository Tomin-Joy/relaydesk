import { query, queryOne, toInt, toIso, toIsoOrNull, toJson, type Row } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { addMessage, getMessage, updateMessageMeta } from "./messages";
import { requireThread } from "./threads";
import type { Message, RequestInfo, RequestStatus } from "./types";

export const MAX_OPTIONS = 8;
export const MAX_OPTION_CHARS = 80;
export const MAX_QUESTION_CHARS = 4000;
export const MAX_EXPIRY_SEC = 30 * 24 * 3600;

export function mapRequest(row: Row): RequestInfo {
  return {
    id: toInt(row.id),
    threadId: toInt(row.thread_id),
    messageId: toInt(row.message_id),
    question: String(row.question),
    options: toJson<string[]>(row.options, []),
    allowText: Boolean(row.allow_text),
    status: String(row.status) as RequestStatus,
    answerChoice: row.answer_choice === null || row.answer_choice === undefined ? null : String(row.answer_choice),
    answerText: row.answer_text === null || row.answer_text === undefined ? null : String(row.answer_text),
    answerMessageId: row.answer_message_id === null || row.answer_message_id === undefined ? null : toInt(row.answer_message_id),
    expiresAt: toIsoOrNull(row.expires_at),
    createdAt: toIso(row.created_at),
    resolvedAt: toIsoOrNull(row.resolved_at),
  };
}

export interface AskInput {
  question: string;
  options?: string[];
  allowText?: boolean;
  expiresInSec?: number;
  /** Optional extra context shown under the question (what the agent was doing). */
  context?: string;
}

export function normaliseOptions(options: string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of options ?? []) {
    const o = String(raw).replace(/\s+/g, " ").trim().slice(0, MAX_OPTION_CHARS);
    if (!o || seen.has(o.toLowerCase())) continue;
    seen.add(o.toLowerCase());
    out.push(o);
    if (out.length >= MAX_OPTIONS) break;
  }
  return out;
}

/** The agent asks something: one request row plus a message of kind "request" in the thread. */
export async function createRequest(threadId: number, input: AskInput): Promise<{ request: RequestInfo; message: Message }> {
  await requireThread(threadId);
  const question = input.question.trim().slice(0, MAX_QUESTION_CHARS);
  if (!question) throw new HttpError(400, "The question is empty.");
  const options = normaliseOptions(input.options);
  const allowText = input.allowText ?? true;
  if (!allowText && options.length === 0) throw new HttpError(400, "Give at least one option or allow free text.");
  const context = input.context?.trim().slice(0, MAX_QUESTION_CHARS) || null;
  const expiresAt =
    input.expiresInSec && input.expiresInSec > 0
      ? new Date(Date.now() + Math.min(input.expiresInSec, MAX_EXPIRY_SEC) * 1000)
      : null;

  const message = await addMessage(threadId, "agent", "request", question, { options, allowText, context });
  const row = await queryOne(
    `INSERT INTO requests (thread_id, message_id, question, options, allow_text, expires_at)
     VALUES ($1, $2, $3, $4::jsonb, $5, $6) RETURNING *`,
    [threadId, message.id, question, JSON.stringify(options), allowText, expiresAt],
  );
  if (!row) throw new Error("insert returned no row");
  const request = mapRequest(row);
  await updateMessageMeta(message.id, { requestId: request.id });
  message.meta = { ...message.meta, requestId: request.id };
  return { request, message };
}

export async function getRequest(id: number): Promise<RequestInfo | null> {
  const row = await queryOne(`SELECT * FROM requests WHERE id = $1`, [id]);
  return row ? mapRequest(row) : null;
}

export async function requireRequest(id: number): Promise<RequestInfo> {
  const request = await getRequest(id);
  if (!request) throw new HttpError(404, "No such question.");
  return request;
}

export async function listRequests(threadId: number): Promise<RequestInfo[]> {
  const rows = await query(`SELECT * FROM requests WHERE thread_id = $1 ORDER BY id ASC`, [threadId]);
  return rows.map(mapRequest);
}

export async function listPendingRequests(threadId?: number): Promise<RequestInfo[]> {
  const rows =
    threadId === undefined
      ? await query(`SELECT * FROM requests WHERE status = 'pending' ORDER BY id ASC`)
      : await query(`SELECT * FROM requests WHERE status = 'pending' AND thread_id = $1 ORDER BY id ASC`, [threadId]);
  return rows.map(mapRequest);
}

/** The request a message belongs to: its own (kind "request") or the one it answered / closed. */
export async function requestForMessage(message: Message): Promise<RequestInfo | null> {
  if (message.kind === "request") {
    const row = await queryOne(`SELECT * FROM requests WHERE message_id = $1`, [message.id]);
    return row ? mapRequest(row) : null;
  }
  const requestId = message.meta.requestId;
  if (typeof requestId === "number") return getRequest(requestId);
  return null;
}

export interface AnswerInput {
  choice?: string | null;
  text?: string | null;
}

/** The user answers: the request closes atomically and an "answer" message lands in the thread. */
export async function answerRequest(id: number, input: AnswerInput): Promise<{ request: RequestInfo; message: Message }> {
  const request = await requireRequest(id);
  if (request.status !== "pending") throw new HttpError(409, `This question is already ${request.status}.`);
  const choice = input.choice?.trim() || null;
  const text = input.text?.trim().slice(0, MAX_QUESTION_CHARS) || null;
  if (choice && !request.options.includes(choice)) throw new HttpError(400, "That option does not exist.");
  if (!choice && !text) throw new HttpError(400, "Choose an option or type an answer.");
  if (!choice && !request.allowText) throw new HttpError(400, "This question only accepts one of its options.");

  const body = choice && text ? `${choice}\n${text}` : (choice ?? text ?? "");
  const message = await addMessage(request.threadId, "user", "answer", body, { requestId: id, choice, text });
  const row = await queryOne(
    `UPDATE requests SET status = 'answered', answer_choice = $2, answer_text = $3, answer_message_id = $4, resolved_at = now()
     WHERE id = $1 AND status = 'pending' RETURNING *`,
    [id, choice, text, message.id],
  );
  if (!row) {
    // Lost a race with another answer: keep the thread honest and tell the caller.
    await query(`DELETE FROM messages WHERE id = $1`, [message.id]);
    throw new HttpError(409, "This question was answered a moment ago.");
  }
  return { request: mapRequest(row), message };
}

/** The agent withdraws a question (gave up waiting, or the task moved on). */
export async function cancelRequest(id: number, reason?: string): Promise<{ request: RequestInfo; message: Message | null }> {
  const row = await queryOne(
    `UPDATE requests SET status = 'cancelled', resolved_at = now() WHERE id = $1 AND status = 'pending' RETURNING *`,
    [id],
  );
  if (!row) {
    const existing = await requireRequest(id);
    return { request: existing, message: null };
  }
  const request = mapRequest(row);
  const note = reason?.trim() ? `Question withdrawn: ${reason.trim().slice(0, 300)}` : "Question withdrawn";
  const message = await addMessage(request.threadId, "system", "event", note, { event: "cancelled", requestId: id });
  return { request, message };
}

/** Marks overdue questions expired and leaves a note in each thread. Cheap; called before reads. */
export async function expireDueRequests(): Promise<RequestInfo[]> {
  const rows = await query(
    `UPDATE requests SET status = 'expired', resolved_at = now()
     WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at < now() RETURNING *`,
  );
  const expired = rows.map(mapRequest);
  for (const r of expired) {
    await addMessage(r.threadId, "system", "event", "Question expired without an answer", {
      event: "expired",
      requestId: r.id,
    });
  }
  return expired;
}

/** Everything a request's "request" message needs to render: re-read after changes. */
export async function requestMessage(request: RequestInfo): Promise<Message | null> {
  return getMessage(request.messageId);
}
