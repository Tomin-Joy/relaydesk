import { query, queryOne, toInt, toIso, type Row } from "@/lib/db";
import { HttpError } from "@/lib/http";
import { addMessage } from "./messages";
import type { MessageKind, Sender, ThreadStatus, ThreadSummary } from "./types";

export const MAX_TITLE_CHARS = 120;

const SUMMARY_SQL = `
  SELECT t.id, t.title, t.status, t.created_at, t.updated_at, t.user_read_id, t.agent_read_id,
    (SELECT COUNT(*)::int FROM messages m WHERE m.thread_id = t.id AND m.id > t.user_read_id AND m.sender <> 'user') AS unread,
    (SELECT COUNT(*)::int FROM requests r WHERE r.thread_id = t.id AND r.status = 'pending') AS pending,
    (SELECT COUNT(*)::int FROM messages m WHERE m.thread_id = t.id AND m.id > t.agent_read_id AND m.sender = 'user') AS unread_agent,
    lm.id AS last_id, lm.sender AS last_sender, lm.kind AS last_kind, lm.body AS last_body, lm.created_at AS last_at
  FROM threads t
  LEFT JOIN LATERAL (
    SELECT id, sender, kind, body, created_at FROM messages m WHERE m.thread_id = t.id ORDER BY id DESC LIMIT 1
  ) lm ON true`;

function mapSummary(row: Row): ThreadSummary {
  return {
    id: toInt(row.id),
    title: String(row.title),
    status: String(row.status) as ThreadStatus,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    userReadId: toInt(row.user_read_id),
    agentReadId: toInt(row.agent_read_id),
    unread: toInt(row.unread),
    pending: toInt(row.pending),
    unreadForAgent: toInt(row.unread_agent),
    last:
      row.last_id === null || row.last_id === undefined
        ? null
        : {
            id: toInt(row.last_id),
            sender: String(row.last_sender) as Sender,
            kind: String(row.last_kind) as MessageKind,
            body: String(row.last_body ?? "").slice(0, 300),
            createdAt: toIso(row.last_at),
          },
  };
}

export function cleanTitle(title: string): string {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) throw new HttpError(400, "Give the thread a title.");
  return t.slice(0, MAX_TITLE_CHARS);
}

export async function listThreads(opts: { includeArchived?: boolean; onlyUnreadForAgent?: boolean } = {}): Promise<ThreadSummary[]> {
  const rows = await query(
    `${SUMMARY_SQL}
     WHERE ($1::boolean OR t.status = 'active')
     ORDER BY t.updated_at DESC, t.id DESC LIMIT 500`,
    [Boolean(opts.includeArchived)],
  );
  const threads = rows.map(mapSummary);
  return opts.onlyUnreadForAgent ? threads.filter((t) => t.unreadForAgent > 0) : threads;
}

export async function getThread(id: number): Promise<ThreadSummary | null> {
  const row = await queryOne(`${SUMMARY_SQL} WHERE t.id = $1`, [id]);
  return row ? mapSummary(row) : null;
}

export async function requireThread(id: number): Promise<ThreadSummary> {
  const thread = await getThread(id);
  if (!thread) throw new HttpError(404, "No such thread.");
  return thread;
}

/** Creates a thread; an optional first message (from the agent or the user) goes in right away. */
export async function createThread(
  title: string,
  opener?: { sender: Sender; body: string },
): Promise<ThreadSummary> {
  const row = await queryOne(`INSERT INTO threads (title) VALUES ($1) RETURNING id`, [cleanTitle(title)]);
  if (!row) throw new Error("insert returned no row");
  const id = toInt(row.id);
  if (opener && opener.body.trim()) await addMessage(id, opener.sender, "text", opener.body.trim());
  return (await getThread(id)) as ThreadSummary;
}

export async function renameThread(id: number, title: string, by: Sender): Promise<ThreadSummary> {
  await requireThread(id);
  const clean = cleanTitle(title);
  await query(`UPDATE threads SET title = $2, updated_at = now() WHERE id = $1`, [id, clean]);
  await addMessage(id, "system", "event", `Thread renamed to "${clean}"`, { event: "renamed", by });
  return (await getThread(id)) as ThreadSummary;
}

export async function setThreadStatus(id: number, status: ThreadStatus, by: Sender): Promise<ThreadSummary> {
  const thread = await requireThread(id);
  if (thread.status !== status) {
    await query(`UPDATE threads SET status = $2, updated_at = now() WHERE id = $1`, [id, status]);
    await addMessage(id, "system", "event", status === "archived" ? "Thread archived" : "Thread reopened", {
      event: status,
      by,
    });
  }
  return (await getThread(id)) as ThreadSummary;
}

export async function deleteThread(id: number): Promise<void> {
  await requireThread(id);
  await query(`DELETE FROM threads WHERE id = $1`, [id]);
}
