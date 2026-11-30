import { query, queryOne, toIso } from "@/lib/db";
import { randomToken, sha256Hex } from "./tokens";

export const SESSION_COOKIE = "rd_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export interface Session {
  id: string;
  createdAt: string;
  expiresAt: string;
}

interface SessionRow {
  id: string;
  created_at: unknown;
  last_seen_at: unknown;
  expires_at: unknown;
  [key: string]: unknown;
}

/** Server-side session: the cookie holds a random token, the table holds only its SHA-256. */
export async function createSession(userAgent: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await query(
    `INSERT INTO sessions (id, expires_at, user_agent) VALUES ($1, $2, $3)`,
    [sha256Hex(token), expiresAt, userAgent.slice(0, 300)],
  );
  return { token, expiresAt };
}

export async function sessionFromToken(token: string | null | undefined): Promise<Session | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const id = sha256Hex(token);
  const row = await queryOne<SessionRow>(`SELECT * FROM sessions WHERE id = $1 AND expires_at > now()`, [id]);
  if (!row) return null;
  const lastSeen = new Date(toIso(row.last_seen_at)).getTime();
  if (Date.now() - lastSeen > TOUCH_INTERVAL_MS) {
    // Sliding expiry: an active phone stays signed in; an abandoned session dies after 30 days.
    await query(`UPDATE sessions SET last_seen_at = now(), expires_at = $2 WHERE id = $1`, [
      id,
      new Date(Date.now() + SESSION_TTL_MS),
    ]);
  }
  return { id, createdAt: toIso(row.created_at), expiresAt: toIso(row.expires_at) };
}

export async function destroySession(token: string | null | undefined): Promise<void> {
  if (!token) return;
  await query(`DELETE FROM sessions WHERE id = $1`, [sha256Hex(token)]);
}

export async function destroyAllSessions(exceptToken?: string): Promise<void> {
  if (exceptToken) await query(`DELETE FROM sessions WHERE id <> $1`, [sha256Hex(exceptToken)]);
  else await query(`DELETE FROM sessions`);
}

export async function purgeExpiredSessions(): Promise<void> {
  await query(`DELETE FROM sessions WHERE expires_at <= now()`);
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (name) {
      try {
        out[name] = decodeURIComponent(value);
      } catch {
        out[name] = value;
      }
    }
  }
  return out;
}

export function sessionTokenFromRequest(req: Request): string | undefined {
  return parseCookies(req.headers.get("cookie"))[SESSION_COOKIE];
}

export async function sessionFromRequest(req: Request): Promise<Session | null> {
  return sessionFromToken(sessionTokenFromRequest(req));
}
