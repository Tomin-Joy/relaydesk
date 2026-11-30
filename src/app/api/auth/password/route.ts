import { z } from "zod";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { destroyAllSessions } from "@/lib/auth/session";
import { getSetting, setSetting } from "@/lib/core/settings";
import { HttpError, jsonResponse, readJson, userRoute } from "@/lib/http";

const schema = z.object({ current: z.string().max(500), next: z.string().max(500) });

/** Change the password; every other device is signed out. */
export const POST = userRoute(async (req, { token }) => {
  const body = await readJson(req, schema);
  if (!(await verifyPassword(body.current, await getSetting("password_hash")))) {
    throw new HttpError(403, "The current password is wrong.");
  }
  const problem = passwordProblem(body.next);
  if (problem) throw new HttpError(400, problem);
  await setSetting("password_hash", await hashPassword(body.next));
  await destroyAllSessions(token);
  return jsonResponse({ ok: true });
});
