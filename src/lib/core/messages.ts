import { query, queryOne, toInt, toIso, toJson, type Row } from "@/lib/db";
import type { Message, MessageKind, Sender } from "./types";

export const MAX_BODY_CHARS = 20_000;

export function mapMessage(row: Row): Message {
  return {
    id: toInt(row.id),
    threadId: toInt(row.thread_id),
    sender: String(row.sender) as Sender,
    kind: String(row.kind) as MessageKind,
    body: String(row.body ?? ""),
    meta: toJson<Record<string, unknown>>(row.meta, {}),
    createdAt: toIso(row.created_at),
  };
}

/** Inserts a message and bumps the thread's updated_at so it sorts to the top. */
export async function addMessage(
  threadId: number,
  sender: Sender,
  kind: MessageKind,
  body: string,
  meta: Record<string, unknown> = {},
): Promise<Message> {
  const row = await queryOne(
    `INSERT INTO messages (thread_id, sender, kind, body, meta) VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING *`,
    [threadId, sender, kind, body.slice(0, MAX_BODY_CHARS), JSON.stringify(meta)],
  );
  if (!row) throw new Error("insert returned no row");
  const message = mapMessage(row);
  if (sender === "user") {
    // Whatever the user sends, they have seen everything before it.
    await query(`UPDATE threads SET updated_at = now(), user_read_id = GREATEST(user_read_id, $2) WHERE id = $1`, [
      threadId,
      message.id,
    ]);
  } else {
    await query(`UPDATE threads SET updated_at = now() WHERE id = $1`, [threadId]);
  }
  return message;
}

export async function updateMessageMeta(id: number, patch: Record<string, unknown>): Promise<void> {
  await query(`UPDATE messages SET meta = meta || $2::jsonb WHERE id = $1`, [id, JSON.stringify(patch)]);
}

export async function getMessage(id: number): Promise<Message | null> {
  const row = await queryOne(`SELECT * FROM messages WHERE id = $1`, [id]);
  return row ? mapMessage(row) : null;
}

/** Messages of one thread in id order. With afterId only newer ones; otherwise the latest `limit`. */
export async function listMessages(
  threadId: number,
  opts: { afterId?: number; limit?: number } = {},
): Promise<Message[]> {
  const limit = Math.min(Math.max(opts.limit ?? 500, 1), 1000);
  if (opts.afterId !== undefined) {
    const rows = await query(
      `SELECT * FROM messages WHERE thread_id = $1 AND id > $2 ORDER BY id ASC LIMIT $3`,
      [threadId, opts.afterId, limit],
    );
    return rows.map(mapMessage);
  }
  const rows = await query(
    `SELECT * FROM (SELECT * FROM messages WHERE thread_id = $1 ORDER BY id DESC LIMIT $2) latest ORDER BY id ASC`,
    [threadId, limit],
  );
  return rows.map(mapMessage);
}

/** New messages across all threads, for the live event stream. */
export async function listMessagesAfter(afterId: number, limit = 200): Promise<Message[]> {
  const rows = await query(`SELECT * FROM messages WHERE id > $1 ORDER BY id ASC LIMIT $2`, [afterId, limit]);
  return rows.map(mapMessage);
}

export async function latestMessageId(): Promise<number> {
  const row = await queryOne<{ max: unknown }>(`SELECT COALESCE(MAX(id), 0) AS max FROM messages`);
  return row ? toInt(row.max) : 0;
}

export async function markUserRead(threadId: number, upToId: number): Promise<void> {
  await query(`UPDATE threads SET user_read_id = GREATEST(user_read_id, $2) WHERE id = $1`, [threadId, upToId]);
}

export async function markAgentRead(threadId: number, upToId: number): Promise<void> {
  await query(`UPDATE threads SET agent_read_id = GREATEST(agent_read_id, $2) WHERE id = $1`, [threadId, upToId]);
}

/** User messages the agent has not acknowledged yet. */
export async function agentInbox(threadId: number, ack: boolean): Promise<Message[]> {
  const rows = await query(
    `SELECT m.* FROM messages m JOIN threads t ON t.id = m.thread_id
     WHERE m.thread_id = $1 AND m.sender = 'user' AND m.id > t.agent_read_id ORDER BY m.id ASC LIMIT 200`,
    [threadId],
  );
  const messages = rows.map(mapMessage);
  if (ack && messages.length) await markAgentRead(threadId, messages[messages.length - 1].id);
  return messages;
}
