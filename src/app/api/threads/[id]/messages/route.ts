import { z } from "zod";
import { addMessage, listMessages, MAX_BODY_CHARS } from "@/lib/core/messages";
import { answerRequest, expireDueRequests, listRequests, requireRequest } from "@/lib/core/requests";
import { requireThread } from "@/lib/core/threads";
import { HttpError, intParam, intQuery, jsonResponse, readJson, userRoute } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { id: string };

/** Catch-up fetch: messages after a known id plus the current state of every question in the thread. */
export const GET = userRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  await requireThread(id);
  await expireDueRequests();
  const url = new URL(req.url);
  const afterId = intQuery(url, "after", 0, 0, Number.MAX_SAFE_INTEGER);
  const [messages, requests] = await Promise.all([listMessages(id, { afterId, limit: 500 }), listRequests(id)]);
  return jsonResponse({ messages, requests });
});

const postSchema = z.object({
  body: z.string().min(1).max(MAX_BODY_CHARS),
  /** When set, the text answers that open question instead of being a free-standing message. */
  answersRequestId: z.number().int().positive().optional(),
});

export const POST = userRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  await requireThread(id);
  const body = await readJson(req, postSchema);
  const text = body.body.trim();
  if (!text) throw new HttpError(400, "The message is empty.");
  if (body.answersRequestId) {
    const request = await requireRequest(body.answersRequestId);
    if (request.threadId !== id) throw new HttpError(400, "That question belongs to another thread.");
    const result = await answerRequest(request.id, { text });
    return jsonResponse(result, { status: 201 });
  }
  const message = await addMessage(id, "user", "text", text);
  return jsonResponse({ message, request: null }, { status: 201 });
});
