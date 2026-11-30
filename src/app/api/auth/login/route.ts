import { z } from "zod";
import { sessionCookieHeader, withSetCookie } from "@/lib/auth/cookies";
import { verifyPassword } from "@/lib/auth/password";
import { clearLoginFailures, clientIp, loginAllowed, recordLoginFailure } from "@/lib/auth/ratelimit";
import { createSession, purgeExpiredSessions } from "@/lib/auth/session";
import { getSetting } from "@/lib/core/settings";
import { HttpError, isSecureRequest, jsonResponse, publicRoute, readJson } from "@/lib/http";

const schema = z.object({ password: z.string().max(500) });

export const POST = publicRoute(async (req) => {
  const ip = clientIp(req);
  const limit = await loginAllowed(ip);
  if (!limit.allowed) {
    throw new HttpError(429, `Too many attempts. Try again in ${limit.retryAfterSec} seconds.`, {
      retryAfterSec: limit.retryAfterSec,
    });
  }
  const body = await readJson(req, schema);
  const stored = await getSetting("password_hash");
  if (!stored) throw new HttpError(409, "RelayDesk is not set up yet.", { needsSetup: true });
  if (!(await verifyPassword(body.password, stored))) {
    await recordLoginFailure(ip);
    throw new HttpError(401, "Wrong password.");
  }
  await clearLoginFailures(ip);
  await purgeExpiredSessions();
  const session = await createSession(req.headers.get("user-agent") || "");
  return withSetCookie(
    jsonResponse({ ok: true }),
    sessionCookieHeader(session.token, session.expiresAt, isSecureRequest(req)),
  );
});
