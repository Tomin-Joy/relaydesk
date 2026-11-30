import { z } from "zod";
import { listMessages } from "@/lib/core/messages";
import { expireDueRequests, listPendingRequests } from "@/lib/core/requests";
import { MAX_TITLE_CHARS, renameThread, requireThread, setThreadStatus } from "@/lib/core/threads";
import { agentRoute, intParam, intQuery, jsonResponse, readJson } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { id: string };

/** Thread state for the agent: summary, latest messages and the questions still open. */
export const GET = agentRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  await expireDueRequests();
  const url = new URL(req.url);
  const [thread, messages, pending] = await Promise.all([
    requireThread(id),
    listMessages(id, { limit: intQuery(url, "limit", 50, 1, 500) }),
    listPendingRequests(id),
  ]);
  return jsonResponse({ thread, messages, pending });
});

const patchSchema = z.object({
  title: z.string().min(1).max(MAX_TITLE_CHARS).optional(),
  status: z.enum(["active", "archived"]).optional(),
});

export const PATCH = agentRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  const body = await readJson(req, patchSchema);
  let thread = await requireThread(id);
  if (body.title !== undefined) thread = await renameThread(id, body.title, "agent");
  if (body.status !== undefined) thread = await setThreadStatus(id, body.status, "agent");
  return jsonResponse({ thread });
});
