import { clearedSessionCookieHeader, withSetCookie } from "@/lib/auth/cookies";
import { destroySession, sessionTokenFromRequest } from "@/lib/auth/session";
import { checkOrigin, isSecureRequest, jsonResponse, publicRoute } from "@/lib/http";

export const POST = publicRoute(async (req) => {
  checkOrigin(req);
  await destroySession(sessionTokenFromRequest(req));
  return withSetCookie(jsonResponse({ ok: true }), clearedSessionCookieHeader(isSecureRequest(req)));
});
