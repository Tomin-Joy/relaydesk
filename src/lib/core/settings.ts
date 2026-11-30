import { query, queryOne } from "@/lib/db";

export const SETTING_DEFAULTS: Record<string, string> = {
  ntfy_url: "https://ntfy.sh",
  ntfy_topic: "",
  ntfy_token: "",
  notify_requests: "1",
  notify_updates: "1",
  public_url: "",
};

export async function getSetting(key: string): Promise<string | null> {
  const row = await queryOne<{ value: string }>(`SELECT value FROM settings WHERE key = $1`, [key]);
  if (row) return row.value;
  return key in SETTING_DEFAULTS ? SETTING_DEFAULTS[key] : null;
}

export async function getSettings(keys: string[]): Promise<Record<string, string | null>> {
  const rows = await query<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE key = ANY($1::text[])`, [
    keys,
  ]);
  const out: Record<string, string | null> = {};
  for (const key of keys) out[key] = key in SETTING_DEFAULTS ? SETTING_DEFAULTS[key] : null;
  for (const row of rows) out[row.key] = row.value;
  return out;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, value],
  );
}

export async function deleteSetting(key: string): Promise<void> {
  await query(`DELETE FROM settings WHERE key = $1`, [key]);
}

export async function passwordIsSet(): Promise<boolean> {
  return Boolean(await getSetting("password_hash"));
}
