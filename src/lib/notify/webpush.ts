import { generateVAPIDKeys, sendNotification, WebPushError } from "web-push";
import { getSetting, setSetting } from "@/lib/core/settings";
import { query, toInt } from "@/lib/db";
import type { NotificationPayload } from "./index";

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

const MAX_FAILURES = 8;

/** VAPID keys from the environment, else from the database (generated once on first use). */
export async function getVapidKeys(baseUrl: string): Promise<VapidKeys> {
  const subject =
    process.env.VAPID_SUBJECT?.trim() ||
    (baseUrl.startsWith("https://") ? baseUrl : "mailto:relaydesk-owner@example.com");
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim();
  if (envPublic && envPrivate) return { publicKey: envPublic, privateKey: envPrivate, subject };

  let publicKey = await getSetting("vapid_public_key");
  let privateKey = await getSetting("vapid_private_key");
  if (!publicKey || !privateKey) {
    const generated = generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    await setSetting("vapid_public_key", publicKey);
    await setSetting("vapid_private_key", privateKey);
  }
  return { publicKey, privateKey, subject };
}

export interface SubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function saveSubscription(sub: SubscriptionInput, userAgent: string): Promise<void> {
  await query(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_agent)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, user_agent = EXCLUDED.user_agent, failures = 0`,
    [sub.endpoint, sub.keys.p256dh, sub.keys.auth, userAgent.slice(0, 300)],
  );
}

export async function removeSubscription(endpoint: string): Promise<void> {
  await query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [endpoint]);
}

export async function countSubscriptions(): Promise<number> {
  const rows = await query<{ n: unknown }>(`SELECT COUNT(*)::int AS n FROM push_subscriptions`);
  return rows[0] ? toInt(rows[0].n) : 0;
}

/** Sends to every registered device; dead subscriptions (404/410) are dropped. */
export async function sendPushToAll(
  payload: NotificationPayload,
  baseUrl: string,
): Promise<{ sent: number; failed: number; removed: number }> {
  const subs = await query<{ id: unknown; endpoint: string; p256dh: string; auth: string; failures: unknown }>(
    `SELECT id, endpoint, p256dh, auth, failures FROM push_subscriptions`,
  );
  const result = { sent: 0, failed: 0, removed: 0 };
  if (subs.length === 0) return result;
  const vapid = await getVapidKeys(baseUrl);
  const body = JSON.stringify(payload);

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body, {
          vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
          TTL: payload.priority === "high" ? 24 * 3600 : 3600,
          urgency: payload.priority === "high" ? "high" : "normal",
          timeout: 10_000,
        });
        result.sent += 1;
        await query(`UPDATE push_subscriptions SET last_used_at = now(), failures = 0 WHERE id = $1`, [toInt(sub.id)]);
      } catch (err) {
        const status = err instanceof WebPushError ? err.statusCode : 0;
        const failures = toInt(sub.failures) + 1;
        if (status === 404 || status === 410 || failures >= MAX_FAILURES) {
          await query(`DELETE FROM push_subscriptions WHERE id = $1`, [toInt(sub.id)]);
          result.removed += 1;
        } else {
          await query(`UPDATE push_subscriptions SET failures = $2 WHERE id = $1`, [toInt(sub.id), failures]);
          result.failed += 1;
          console.warn("[relaydesk] push to one device failed:", status || (err instanceof Error ? err.message : err));
        }
      }
    }),
  );
  return result;
}
