import { z } from "zod";
import { expireDueRequests } from "@/lib/core/requests";
import { createThread, listThreads, MAX_TITLE_CHARS } from "@/lib/core/threads";
import { boolQuery, jsonResponse, readJson, userRoute } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = userRoute(async (req) => {
  await expireDueRequests();
  const url = new URL(req.url);
  return jsonResponse({ threads: await listThreads({ includeArchived: boolQuery(url, "archived") }) });
});

const createSchema = z.object({
  title: z.string().min(1).max(MAX_TITLE_CHARS),
  message: z.string().max(20_000).optional(),
});

/** The user starts a thread (for example to leave instructions for the next session). */
export const POST = userRoute(async (req) => {
  const body = await readJson(req, createSchema);
  const thread = await createThread(body.title, body.message ? { sender: "user", body: body.message } : undefined);
  return jsonResponse({ thread }, { status: 201 });
});
