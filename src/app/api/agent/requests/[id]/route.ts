import { z } from "zod";
import { cancelRequest, expireDueRequests, requireRequest } from "@/lib/core/requests";
import { agentRoute, intParam, jsonResponse, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = agentRoute<P>(async (_req, { params }) => {
  await expireDueRequests();
  return jsonResponse({ request: await requireRequest(intParam(params.id)) });
});

const cancelSchema = z.object({ reason: z.string().max(300).optional() });

/** Withdraw a question the agent no longer needs answered. */
export const DELETE = agentRoute<P>(async (req, { params }) => {
  const body = await readJson(req, cancelSchema).catch(() => ({ reason: undefined }));
  const result = await cancelRequest(intParam(params.id), body.reason);
  return jsonResponse(result);
});
