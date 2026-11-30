import { z } from "zod";
import { listMessages } from "@/lib/core/messages";
import { expireDueRequests, listRequests } from "@/lib/core/requests";
import { deleteThread, MAX_TITLE_CHARS, renameThread, requireThread, setThreadStatus } from "@/lib/core/threads";
import type { ThreadDetail } from "@/lib/core/types";
import { intParam, intQuery, jsonResponse, readJson, userRoute } from "@/lib/http";

export const dynamic = "force-dynamic";

type P = { id: string };

export const GET = userRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  await expireDueRequests();
  const url = new URL(req.url);
  const [thread, messages, requests] = await Promise.all([
    requireThread(id),
    listMessages(id, { limit: intQuery(url, "limit", 300, 1, 1000) }),
    listRequests(id),
  ]);
  const detail: ThreadDetail = { thread, messages, requests };
  return jsonResponse(detail);
});

const patchSchema = z.object({
  title: z.string().min(1).max(MAX_TITLE_CHARS).optional(),
  status: z.enum(["active", "archived"]).optional(),
});

export const PATCH = userRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  const body = await readJson(req, patchSchema);
  let thread = await requireThread(id);
  if (body.title !== undefined) thread = await renameThread(id, body.title, "user");
  if (body.status !== undefined) thread = await setThreadStatus(id, body.status, "user");
  return jsonResponse({ thread });
});

export const DELETE = userRoute<P>(async (_req, { params }) => {
  await deleteThread(intParam(params.id));
  return jsonResponse({ ok: true });
});
