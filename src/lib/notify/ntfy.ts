import { getSettings } from "@/lib/core/settings";
import type { NotificationPayload } from "./index";

/** ntfy header values must be Latin-1; anything else is RFC 2047 encoded, which ntfy understands. */
export function ntfyHeaderValue(value: string): string {
  // eslint-disable-next-line no-control-regex
  if (/^[\x20-\x7e]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

/**
 * Pushes through ntfy (https://ntfy.sh or a self-hosted server). Works over plain http locally, no HTTPS
 * needed on the app side. Returns "skipped" when no topic is configured.
 */
export async function sendNtfy(payload: NotificationPayload, clickUrl: string): Promise<"sent" | "skipped" | "failed"> {
  const s = await getSettings(["ntfy_url", "ntfy_topic", "ntfy_token"]);
  const topic = (s.ntfy_topic || "").trim();
  if (!topic) return "skipped";
  const base = (s.ntfy_url || "https://ntfy.sh").trim().replace(/\/+$/, "");
  const headers: Record<string, string> = {
    "Content-Type": "text/plain; charset=utf-8",
    Title: ntfyHeaderValue(payload.title),
    Priority: payload.priority === "high" ? "high" : "default",
    Tags: payload.kind === "request" ? "question" : payload.kind === "test" ? "white_check_mark" : "speech_balloon",
    Click: clickUrl,
    Actions: `view, Open, ${clickUrl}, clear=true`,
  };
  if (s.ntfy_token?.trim()) headers.Authorization = `Bearer ${s.ntfy_token.trim()}`;
  const res = await fetch(`${base}/${encodeURIComponent(topic)}`, {
    method: "POST",
    headers,
    body: payload.body || payload.title,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    console.warn("[relaydesk] ntfy responded", res.status);
    return "failed";
  }
  return "sent";
}
