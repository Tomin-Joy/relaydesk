import { APP_VERSION } from "@/lib/env";
import { agentRoute, jsonResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Cheap credential check for the relay script. */
export const GET = agentRoute(async () => jsonResponse({ ok: true, version: APP_VERSION, now: new Date().toISOString() }));
