import fs from "node:fs";
import path from "node:path";
import { dataDir, databaseUrl, dbMode } from "@/lib/env";
import { ensureSchema } from "./schema";

export type Row = Record<string, unknown>;

/** The one thing every storage backend must provide: parameterised SQL ($1, $2, ...) returning rows. */
export interface Db {
  query<T extends Row = Row>(text: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

type Globals = typeof globalThis & { __relaydeskDb?: Promise<Db> };
const g = globalThis as Globals;

/** Shared connection, cached on globalThis so dev hot-reload and serverless re-use do not open it twice. */
export function getDb(): Promise<Db> {
  if (!g.__relaydeskDb) {
    g.__relaydeskDb = open().catch((err: unknown) => {
      g.__relaydeskDb = undefined;
      throw err;
    });
  }
  return g.__relaydeskDb;
}

async function open(): Promise<Db> {
  const mode = dbMode();
  let db: Db;
  if (mode === "postgres") {
    const { createPostgres } = await import("./postgres");
    db = await createPostgres(databaseUrl() as string);
  } else {
    const { createPglite } = await import("./pglite");
    if (mode === "memory") {
      db = await createPglite();
    } else {
      const dir = path.join(dataDir(), "data", "pglite");
      fs.mkdirSync(dir, { recursive: true });
      db = await createPglite(dir);
    }
  }
  await ensureSchema(db);
  return db;
}

/** Tests: drop the shared database so the next call to getDb() opens a fresh one. */
export async function resetDbForTests(): Promise<void> {
  const current = g.__relaydeskDb;
  g.__relaydeskDb = undefined;
  if (current) {
    try {
      await (await current).close();
    } catch {
      /* already closed */
    }
  }
}

export async function query<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  return db.query<T>(text, params);
}

export async function queryOne<T extends Row = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/** Drivers return timestamps as Date (pg, PGlite) or text; the API always hands out ISO strings. */
export function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "string" || typeof v === "number") return new Date(v).toISOString();
  return new Date(0).toISOString();
}

export function toIsoOrNull(v: unknown): string | null {
  return v === null || v === undefined ? null : toIso(v);
}

export function toInt(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "bigint") return Number(v);
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) ? n : 0;
}

export function toJson<T>(v: unknown, fallback: T): T {
  if (v === null || v === undefined) return fallback;
  if (typeof v === "string") {
    try {
      return JSON.parse(v) as T;
    } catch {
      return fallback;
    }
  }
  return v as T;
}
