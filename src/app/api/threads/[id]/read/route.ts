import { z } from "zod";
import { markUserRead } from "@/lib/core/messages";
import { requireThread } from "@/lib/core/threads";
import { intParam, jsonResponse, readJson, userRoute } from "@/lib/http";

type P = { id: string };

const schema = z.object({ upTo: z.number().int().nonnegative() });

export const POST = userRoute<P>(async (req, { params }) => {
  const id = intParam(params.id);
  await requireThread(id);
  const body = await readJson(req, schema);
  await markUserRead(id, body.upTo);
  return jsonResponse({ ok: true });
});
