import os from "node:os";
import path from "node:path";

export const APP_NAME = "RelayDesk";
export const APP_VERSION = "0.1.0";

/** Local data folder: RELAYDESK_DATA_DIR or %USERPROFILE%\.relaydesk (outside OneDrive and LOCALAPPDATA). */
export function dataDir(): string {
  return process.env.RELAYDESK_DATA_DIR?.trim() || path.join(os.homedir(), ".relaydesk");
}

export function databaseUrl(): string | undefined {
  const v = process.env.DATABASE_URL?.trim();
  return v ? v : undefined;
}

export type DbMode = "memory" | "pglite" | "postgres";

/** "postgres" when DATABASE_URL is set (hosted), "pglite" locally, "memory" in unit tests. */
export function dbMode(): DbMode {
  if (process.env.RELAYDESK_DB?.trim() === "memory") return "memory";
  return databaseUrl() ? "postgres" : "pglite";
}

export function setupSecret(): string | undefined {
  const v = process.env.RELAYDESK_SETUP_SECRET?.trim();
  return v ? v : undefined;
}

export function configuredPublicUrl(): string | undefined {
  const v = process.env.RELAYDESK_PUBLIC_URL?.trim();
  return v ? v.replace(/\/+$/, "") : undefined;
}
