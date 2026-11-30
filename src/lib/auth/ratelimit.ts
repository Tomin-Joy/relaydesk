import { query, toIso } from "@/lib/db";

export const LOGIN_LIMIT_PER_IP = 8;
export const LOGIN_LIMIT_GLOBAL = 40;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

/** Best-effort client address behind Vercel / Render / a proxy; "unknown" when nothing is sent. */
export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim().slice(0, 64);
  return "unknown";
}

/** Pure decision used by the database-backed check below (and by the unit tests). */
export function evaluateAttempts(
  attempts: Date[],
  now: Date,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const since = now.getTime() - windowMs;
  const recent = attempts.filter((d) => d.getTime() > since).sort((a, b) => a.getTime() - b.getTime());
  if (recent.length < limit) return { allowed: true, retryAfterSec: 0 };
  const oldest = recent[recent.length - limit];
  const retryAfterSec = Math.max(1, Math.ceil((oldest.getTime() + windowMs - now.getTime()) / 1000));
  return { allowed: false, retryAfterSec };
}

async function recentAttempts(key: string): Promise<Date[]> {
  const rows = await query<{ attempted_at: unknown }>(
    `SELECT attempted_at FROM login_attempts WHERE key = $1 AND attempted_at > now() - ($2::int * interval '1 millisecond')`,
    [key, LOGIN_WINDOW_MS],
  );
  return rows.map((r) => new Date(toIso(r.attempted_at)));
}

/** Failed logins are counted per address and overall, so a distributed guess is slowed down too. */
export async function loginAllowed(ip: string): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = new Date();
  const perIp = evaluateAttempts(await recentAttempts("ip:" + ip), now, LOGIN_LIMIT_PER_IP, LOGIN_WINDOW_MS);
  if (!perIp.allowed) return perIp;
  return evaluateAttempts(await recentAttempts("global"), now, LOGIN_LIMIT_GLOBAL, LOGIN_WINDOW_MS);
}

export async function recordLoginFailure(ip: string): Promise<void> {
  await query(`INSERT INTO login_attempts (key) VALUES ($1), ($2)`, ["ip:" + ip, "global"]);
  // Keep the table small; anything outside the window is irrelevant.
  await query(`DELETE FROM login_attempts WHERE attempted_at < now() - ($1::int * interval '1 millisecond')`, [
    LOGIN_WINDOW_MS * 2,
  ]);
}

export async function clearLoginFailures(ip: string): Promise<void> {
  await query(`DELETE FROM login_attempts WHERE key = $1`, ["ip:" + ip]);
}
