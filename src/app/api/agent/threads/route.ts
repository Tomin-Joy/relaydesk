import { z } from "zod";
import { MAX_BODY_CHARS } from "@/lib/core/messages";
import { expireDueRequests } from "@/lib/core/requests";
import { createThread, listThreads, MAX_TITLE_CHARS } from "@/lib/core/threads";
import { agentRoute, boolQuery, jsonResponse, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

/** GET /api/agent/threads?archived=1&unread=1 */
export const GET = agentRoute(async (req) => {
  await expireDueRequests();
  const url = new URL(req.url);
  const threads = await listThreads({
    includeArchived: boolQuery(url, "archived"),
    onlyUnreadForAgent: boolQuery(url, "unread"),
  });
  return jsonResponse({ threads });
});

const createSchema = z.object({
  title: z.string().min(1).max(MAX_TITLE_CHARS),
  /** Optional first update, e.g. what the session is working on. Not pushed to the phone. */
  message: z.string().max(MAX_BODY_CHARS).optional(),
});

/** A session opens its own thread. */
export const POST = agentRoute(async (req) => {
  const body = await readJson(req, createSchema);
  const thread = await createThread(body.title, body.message ? { sender: "agent", body: body.message } : undefined);
  return jsonResponse({ thread }, { status: 201 });
});
