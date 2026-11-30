import type { Db } from "./index";

export const SCHEMA_VERSION = 1;

/** Idempotent schema. Every statement is safe to run again; the version table records what was applied. */
const STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS sessions (
     id TEXT PRIMARY KEY,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     expires_at TIMESTAMPTZ NOT NULL,
     user_agent TEXT NOT NULL DEFAULT ''
   )`,
  `CREATE TABLE IF NOT EXISTS login_attempts (
     key TEXT NOT NULL,
     attempted_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS login_attempts_key_idx ON login_attempts (key, attempted_at)`,
  `CREATE TABLE IF NOT EXISTS threads (
     id SERIAL PRIMARY KEY,
     title TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     user_read_id INTEGER NOT NULL DEFAULT 0,
     agent_read_id INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE TABLE IF NOT EXISTS messages (
     id SERIAL PRIMARY KEY,
     thread_id INTEGER NOT NULL REFERENCES threads (id) ON DELETE CASCADE,
     sender TEXT NOT NULL CHECK (sender IN ('user', 'agent', 'system')),
     kind TEXT NOT NULL CHECK (kind IN ('text', 'request', 'answer', 'event')),
     body TEXT NOT NULL,
     meta JSONB NOT NULL DEFAULT '{}'::jsonb,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS messages_thread_idx ON messages (thread_id, id)`,
  `CREATE TABLE IF NOT EXISTS requests (
     id SERIAL PRIMARY KEY,
     thread_id INTEGER NOT NULL REFERENCES threads (id) ON DELETE CASCADE,
     message_id INTEGER NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
     question TEXT NOT NULL,
     options JSONB NOT NULL DEFAULT '[]'::jsonb,
     allow_text BOOLEAN NOT NULL DEFAULT true,
     status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'answered', 'cancelled', 'expired')),
     answer_choice TEXT,
     answer_text TEXT,
     answer_message_id INTEGER,
     expires_at TIMESTAMPTZ,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     resolved_at TIMESTAMPTZ
   )`,
  `CREATE INDEX IF NOT EXISTS requests_thread_status_idx ON requests (thread_id, status)`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
     id SERIAL PRIMARY KEY,
     endpoint TEXT NOT NULL UNIQUE,
     p256dh TEXT NOT NULL,
     auth TEXT NOT NULL,
     user_agent TEXT NOT NULL DEFAULT '',
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     last_used_at TIMESTAMPTZ,
     failures INTEGER NOT NULL DEFAULT 0
   )`,
  `CREATE TABLE IF NOT EXISTS schema_version (
     version INTEGER PRIMARY KEY,
     applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `INSERT INTO schema_version (version) VALUES (${SCHEMA_VERSION}) ON CONFLICT DO NOTHING`,
];

export async function ensureSchema(db: Db): Promise<void> {
  for (const statement of STATEMENTS) {
    try {
      await db.query(statement);
    } catch (err) {
      // Two cold starts can race on CREATE ... IF NOT EXISTS; the retry then finds the object in place.
      const message = err instanceof Error ? err.message : String(err);
      if (/already exists|duplicate key/i.test(message)) {
        await db.query(statement);
      } else {
        throw err;
      }
    }
  }
}
