import { requireThread } from "@/lib/core/threads";
import { WAIT_MAX_SEC, waitForInbox } from "@/lib/core/wait";
import { agentRoute, boolQuery, intParam, intQuery, jsonResponse } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type P = { id: string };

/**
 * GET /api/agent/threads/{id}/inbox?wait=50&ack=1
 * User messages the agent has not read yet. wait>0 blocks until one arrives (or the timeout);
 * ack=1 (default) marks what is returned as read.
 */
export const GET = agentRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  await requireThread(id);
  const url = new URL(req.url);
  const waitSec = intQuery(url, "wait", 0, 0, WAIT_MAX_SEC);
  const ack = boolQuery(url, "ack", true);
  const messages = await waitForInbox(id, waitSec, ack);
  return jsonResponse({ status: messages.length ? "message" : "empty", messages });
});
