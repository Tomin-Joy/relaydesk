import { z } from "zod";
import { agentTokenHint } from "@/lib/auth/agent";
import { getSettings, setSetting } from "@/lib/core/settings";
import type { PublicSettings } from "@/lib/core/types";
import { APP_VERSION, dbMode } from "@/lib/env";
import { HttpError, jsonResponse, readJson, requestBaseUrl, userRoute } from "@/lib/http";
import { countSubscriptions, getVapidKeys } from "@/lib/notify/webpush";

export const dynamic = "force-dynamic";

async function currentSettings(req: Request): Promise<PublicSettings> {
  const s = await getSettings(["ntfy_url", "ntfy_topic", "ntfy_token", "notify_requests", "notify_updates", "public_url"]);
  const [hint, devices, vapid] = await Promise.all([agentTokenHint(), countSubscriptions(), getVapidKeys(requestBaseUrl(req))]);
  return {
    ntfyUrl: s.ntfy_url || "https://ntfy.sh",
    ntfyTopic: s.ntfy_topic || "",
    ntfyTokenSet: Boolean(s.ntfy_token),
    notifyRequests: s.notify_requests !== "0",
    notifyUpdates: s.notify_updates !== "0",
    publicUrl: s.public_url || "",
    agentTokenHint: hint,
    pushDevices: devices,
    vapidPublicKey: vapid.publicKey,
    version: APP_VERSION,
    dbMode: dbMode(),
  };
}

export const GET = userRoute(async (req) => jsonResponse(await currentSettings(req)));

const httpUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https?:\/\/[^\s/]+/i.test(v), "Must start with http:// or https://");

const patchSchema = z.object({
  ntfyUrl: httpUrl.optional(),
  ntfyTopic: z
    .string()
    .trim()
    .max(128)
    .refine((v) => v === "" || /^[A-Za-z0-9_-]+$/.test(v), "Letters, digits, - and _ only")
    .optional(),
  /** null leaves the stored token alone; "" clears it. */
  ntfyToken: z.string().max(500).nullable().optional(),
  notifyRequests: z.boolean().optional(),
  notifyUpdates: z.boolean().optional(),
  publicUrl: httpUrl.optional(),
});

export const PATCH = userRoute(async (req) => {
  const body = await readJson(req, patchSchema);
  if (Object.keys(body).length === 0) throw new HttpError(400, "Nothing to change.");
  if (body.ntfyUrl !== undefined) await setSetting("ntfy_url", body.ntfyUrl || "https://ntfy.sh");
  if (body.ntfyTopic !== undefined) await setSetting("ntfy_topic", body.ntfyTopic);
  if (body.ntfyToken !== undefined && body.ntfyToken !== null) await setSetting("ntfy_token", body.ntfyToken.trim());
  if (body.notifyRequests !== undefined) await setSetting("notify_requests", body.notifyRequests ? "1" : "0");
  if (body.notifyUpdates !== undefined) await setSetting("notify_updates", body.notifyUpdates ? "1" : "0");
  if (body.publicUrl !== undefined) await setSetting("public_url", body.publicUrl.replace(/\/+$/, ""));
  return jsonResponse(await currentSettings(req));
});
