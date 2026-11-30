import { requireRequest } from "@/lib/core/requests";
import { WAIT_DEFAULT_SEC, WAIT_MAX_SEC, waitForRequest } from "@/lib/core/wait";
import { agentRoute, boolQuery, intParam, intQuery, jsonResponse } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type P = { id: string };

/**
 * GET /api/agent/requests/{id}/wait?timeout=50&ack=1
 * Returns as soon as the question is answered, withdrawn or expired, or when the user posts any other
 * message in the thread; otherwise {"status":"pending"} after the timeout, and the agent calls again.
 */
export const GET = agentRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  await requireRequest(id);
  const url = new URL(req.url);
  const timeout = intQuery(url, "timeout", WAIT_DEFAULT_SEC, 0, WAIT_MAX_SEC);
  const result = await waitForRequest(id, timeout, boolQuery(url, "ack", true));
  return jsonResponse(result);
});
