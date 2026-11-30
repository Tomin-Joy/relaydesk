import { z } from "zod";
import { answerRequest, MAX_QUESTION_CHARS } from "@/lib/core/requests";
import { intParam, jsonResponse, readJson, userRoute } from "@/lib/http";

type P = { id: string };

const schema = z.object({
  choice: z.string().max(200).nullable().optional(),
  text: z.string().max(MAX_QUESTION_CHARS).nullable().optional(),
});

/** The user answers a question: by option, by text, or both. */
export const POST = userRoute<P>(async (req, { params }) => {
  const body = await readJson(req, schema);
  const result = await answerRequest(intParam(params.id), { choice: body.choice, text: body.text });
  return jsonResponse(result, { status: 201 });
});
