import { z } from "zod";
import { rotateAgentToken } from "@/lib/auth/agent";
import { sessionCookieHeader, withSetCookie } from "@/lib/auth/cookies";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { constantTimeEqual } from "@/lib/auth/tokens";
import { passwordIsSet, setSetting } from "@/lib/core/settings";
import { setupSecret } from "@/lib/env";
import { HttpError, isLocalhostRequest, isSecureRequest, jsonResponse, publicRoute, readJson } from "@/lib/http";

const schema = z.object({
  secret: z.string().max(500).optional().default(""),
  password: z.string().max(500),
});

/** First run: create the password. Needs RELAYDESK_SETUP_SECRET unless the app is opened on localhost. */
export const POST = publicRoute(async (req) => {
  if (await passwordIsSet()) throw new HttpError(409, "RelayDesk is already set up. Sign in instead.");
  const body = await readJson(req, schema);
  const expected = setupSecret();
  if (expected) {
    if (!constantTimeEqual(body.secret, expected)) throw new HttpError(403, "The setup secret is wrong.");
  } else if (!isLocalhostRequest(req)) {
    throw new HttpError(
      403,
      "Set the RELAYDESK_SETUP_SECRET environment variable on the server, redeploy, then enter it here.",
    );
  }
  const problem = passwordProblem(body.password);
  if (problem) throw new HttpError(400, problem);

  await setSetting("password_hash", await hashPassword(body.password));
  const agentToken = await rotateAgentToken();
  const session = await createSession(req.headers.get("user-agent") || "");
  const res = jsonResponse({ ok: true, agentToken });
  return withSetCookie(res, sessionCookieHeader(session.token, session.expiresAt, isSecureRequest(req)));
});

/** Tells the setup page whether a secret is needed (so it can show or hide that field). */
export const GET = publicRoute(async (req) => {
  return jsonResponse({
    done: await passwordIsSet(),
    needsSecret: Boolean(setupSecret()) || !isLocalhostRequest(req),
    secretConfigured: Boolean(setupSecret()),
  });
});
