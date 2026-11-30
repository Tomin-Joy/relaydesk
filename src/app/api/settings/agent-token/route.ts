import { rotateAgentToken } from "@/lib/auth/agent";
import { tokenHint } from "@/lib/auth/tokens";
import { jsonResponse, userRoute } from "@/lib/http";

/** Issues a new agent token (shown once) and invalidates the old one. */
export const POST = userRoute(async () => {
  const token = await rotateAgentToken();
  return jsonResponse({ token, hint: tokenHint(token) }, { status: 201 });
});
