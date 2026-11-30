import { z } from "zod";
import { addMessage, MAX_BODY_CHARS } from "@/lib/core/messages";
import { requireThread } from "@/lib/core/threads";
import { agentRoute, intParam, jsonResponse, publicBaseUrl, readJson } from "@/lib/http";
import { notifyAgentMessage } from "@/lib/notify";

type P = { id: string };

const schema = z.object({
  body: z.string().min(1).max(MAX_BODY_CHARS),
  /** false = store the update without pushing it to the phone (for frequent progress notes). */
  notify: z.boolean().optional().default(true),
});

/** The agent posts a progress update or a result. */
export const POST = agentRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  const thread = await requireThread(id);
  const body = await readJson(req, schema);
  const message = await addMessage(id, "agent", "text", body.body.trim());
  const notified = body.notify ? await notifyAgentMessage(thread, message, null, await publicBaseUrl(req)) : null;
  return jsonResponse({ message, notified }, { status: 201 });
});
