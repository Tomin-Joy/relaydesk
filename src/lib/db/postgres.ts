import type { Db, Row } from "./index";

/**
 * Hosted Postgres (Neon, Vercel Postgres, Render, Supabase...).
 * TLS: DATABASE_SSL = "verify" | "no-verify" | "disable"; default "verify" unless the host is localhost.
 * sslmode / channel_binding are removed from the URL so this explicit choice wins (node-postgres otherwise
 * lets URL parameters override the ssl option).
 */
export async function createPostgres(url: string): Promise<Db> {
  const pg = (await import("pg")).default;
  const u = new URL(url);
  const urlSslMode = u.searchParams.get("sslmode");
  u.searchParams.delete("sslmode");
  u.searchParams.delete("channel_binding");
  const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  const configured = (process.env.DATABASE_SSL || "").trim().toLowerCase();
  const mode = configured || (urlSslMode === "disable" || local ? "disable" : "verify");
  const ssl = mode === "disable" ? false : { rejectUnauthorized: mode !== "no-verify" };
  const pool = new pg.Pool({
    connectionString: u.toString(),
    ssl,
    max: 3,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
  });
  pool.on("error", (err: Error) => console.error("[relaydesk] postgres pool error:", err.message));
  return {
    async query<T extends Row>(text: string, params: unknown[] = []): Promise<T[]> {
      const res = await pool.query(text, params);
      return res.rows as T[];
    },
    async close() {
      await pool.end();
    },
  };
}
