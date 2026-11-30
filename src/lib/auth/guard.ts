import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { passwordIsSet } from "@/lib/core/settings";
import { SESSION_COOKIE, sessionFromToken } from "./session";

/** Server components: send the visitor to /setup or /login unless they hold a valid session. */
export async function requirePageSession(): Promise<void> {
  if (!(await passwordIsSet())) redirect("/setup");
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!(await sessionFromToken(token))) redirect("/login");
}

export async function hasPageSession(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return Boolean(await sessionFromToken(token));
}
