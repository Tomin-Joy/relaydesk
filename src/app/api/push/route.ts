import { z } from "zod";
import { jsonResponse, readJson, requestBaseUrl, userRoute } from "@/lib/http";
import { countSubscriptions, getVapidKeys, removeSubscription, saveSubscription } from "@/lib/notify/webpush";

export const dynamic = "force-dynamic";

/** The browser needs the VAPID public key to subscribe. */
export const GET = userRoute(async (req) => {
  const keys = await getVapidKeys(requestBaseUrl(req));
  return jsonResponse({ publicKey: keys.publicKey, devices: await countSubscriptions() });
});

const subscribeSchema = z.object({
  subscription: z.object({
    endpoint: z.string().url().max(2000),
    keys: z.object({ p256dh: z.string().min(1).max(500), auth: z.string().min(1).max(500) }),
  }),
});

export const POST = userRoute(async (req) => {
  const body = await readJson(req, subscribeSchema);
  await saveSubscription(body.subscription, req.headers.get("user-agent") || "");
  return jsonResponse({ ok: true, devices: await countSubscriptions() }, { status: 201 });
});

const unsubscribeSchema = z.object({ endpoint: z.string().max(2000) });

export const DELETE = userRoute(async (req) => {
  const body = await readJson(req, unsubscribeSchema);
  await removeSubscription(body.endpoint);
  return jsonResponse({ ok: true, devices: await countSubscriptions() });
});
