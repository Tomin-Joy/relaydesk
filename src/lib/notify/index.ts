import { getSettings } from "@/lib/core/settings";
import type { Message, RequestInfo, ThreadSummary } from "@/lib/core/types";
import { sendNtfy } from "./ntfy";
import { sendPushToAll } from "./webpush";

export interface NotificationPayload {
  kind: "request" | "update" | "test";
  title: string;
  body: string;
  /** Path on this origin (the service worker resolves it) */
  url: string;
  /** Same tag per thread: a newer notification replaces the older one on the phone. */
  tag: string;
  priority: "high" | "normal";
  threadId: number;
  requestId?: number;
  /** Short options become notification action buttons (Android). */
  options?: string[];
}

export interface NotifyResult {
  push: { sent: number; failed: number; removed: number };
  ntfy: "sent" | "skipped" | "failed";
  skipped?: string;
}

/** Strip the light markdown the agent may use so the notification reads as plain text. */
export function plainText(markdown: string, max = 240): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, " [code] ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]*)\*\*/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\s*\n\s*/g, " ")
    .trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text;
}

export function buildPayload(
  thread: Pick<ThreadSummary, "id" | "title">,
  message: Message,
  request: RequestInfo | null,
): NotificationPayload {
  if (request && message.kind === "request") {
    const shortOptions = request.options.filter((o) => o.length <= 20).slice(0, 3);
    return {
      kind: "request",
      title: `Question · ${thread.title}`,
      body: plainText(message.body),
      url: `/t/${thread.id}`,
      tag: `thread-${thread.id}`,
      priority: "high",
      threadId: thread.id,
      requestId: request.id,
      options: shortOptions.length === request.options.length ? shortOptions : undefined,
    };
  }
  return {
    kind: "update",
    title: thread.title,
    body: plainText(message.body),
    url: `/t/${thread.id}`,
    tag: `thread-${thread.id}`,
    priority: "normal",
    threadId: thread.id,
  };
}

/** Fan a new agent message out to every channel the user enabled. Never throws. */
export async function notifyAgentMessage(
  thread: Pick<ThreadSummary, "id" | "title">,
  message: Message,
  request: RequestInfo | null,
  baseUrl: string,
): Promise<NotifyResult> {
  const prefs = await getSettings(["notify_requests", "notify_updates"]);
  const isRequest = message.kind === "request";
  if (isRequest && prefs.notify_requests === "0") return skipped("notifications for questions are off");
  if (!isRequest && prefs.notify_updates === "0") return skipped("notifications for updates are off");
  return deliver(buildPayload(thread, message, request), baseUrl);
}

export async function sendTestNotification(baseUrl: string): Promise<NotifyResult> {
  return deliver(
    {
      kind: "test",
      title: "RelayDesk test",
      body: "Notifications reach this device. You are all set.",
      url: "/",
      tag: "relaydesk-test",
      priority: "normal",
      threadId: 0,
    },
    baseUrl,
  );
}

async function deliver(payload: NotificationPayload, baseUrl: string): Promise<NotifyResult> {
  const [push, ntfy] = await Promise.all([
    sendPushToAll(payload, baseUrl).catch((err: unknown) => {
      console.warn("[relaydesk] web push failed:", err instanceof Error ? err.message : err);
      return { sent: 0, failed: 1, removed: 0 };
    }),
    sendNtfy(payload, baseUrl + payload.url).catch((err: unknown) => {
      console.warn("[relaydesk] ntfy failed:", err instanceof Error ? err.message : err);
      return "failed" as const;
    }),
  ]);
  return { push, ntfy };
}

function skipped(reason: string): NotifyResult {
  return { push: { sent: 0, failed: 0, removed: 0 }, ntfy: "skipped", skipped: reason };
}
