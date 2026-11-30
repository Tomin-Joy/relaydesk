import type { Db, Row } from "./index";

/** Embedded Postgres (WASM). In memory when no location is given; otherwise persisted in that folder. */
export async function createPglite(location?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = location ? new PGlite(location) : new PGlite();
  await pg.waitReady;
  return {
    async query<T extends Row>(text: string, params: unknown[] = []): Promise<T[]> {
      const res = await pg.query<T>(text, params);
      return res.rows;
    },
    async close() {
      await pg.close();
    },
  };
}
