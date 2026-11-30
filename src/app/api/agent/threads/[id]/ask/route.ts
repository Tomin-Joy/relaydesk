import { z } from "zod";
import { createRequest, MAX_EXPIRY_SEC, MAX_OPTION_CHARS, MAX_OPTIONS, MAX_QUESTION_CHARS } from "@/lib/core/requests";
import { requireThread } from "@/lib/core/threads";
import { WAIT_MAX_SEC, waitForRequest } from "@/lib/core/wait";
import { agentRoute, intParam, intQuery, jsonResponse, publicBaseUrl, readJson } from "@/lib/http";
import { notifyAgentMessage } from "@/lib/notify";

export const maxDuration = 60;

type P = { id: string };

const schema = z.object({
  question: z.string().min(1).max(MAX_QUESTION_CHARS),
  options: z.array(z.string().max(MAX_OPTION_CHARS)).max(MAX_OPTIONS).optional(),
  allowText: z.boolean().optional(),
  expiresInSec: z.number().int().positive().max(MAX_EXPIRY_SEC).optional(),
  context: z.string().max(MAX_QUESTION_CHARS).optional(),
});

/**
 * The agent asks the user something. The phone is notified. With ?wait=50 the call also waits up to that
 * many seconds for the answer (same result shape as /api/agent/requests/{id}/wait).
 */
export const POST = agentRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  const thread = await requireThread(id);
  const body = await readJson(req, schema);
  const { request, message } = await createRequest(id, body);
  const notified = await notifyAgentMessage(thread, message, request, await publicBaseUrl(req));
  const url = new URL(req.url);
  const waitSec = intQuery(url, "wait", 0, 0, WAIT_MAX_SEC);
  if (waitSec > 0) {
    const result = await waitForRequest(request.id, waitSec, true);
    return jsonResponse({ ...result, message, notified }, { status: 201 });
  }
  return jsonResponse({ status: "pending", request, message, answer: null, messages: [], notified }, { status: 201 });
});
