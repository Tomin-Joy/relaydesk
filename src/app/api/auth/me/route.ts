import { sessionFromRequest } from "@/lib/auth/session";
import { passwordIsSet } from "@/lib/core/settings";
import { jsonResponse, publicRoute } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = publicRoute(async (req) => {
  const [session, setUp] = await Promise.all([sessionFromRequest(req), passwordIsSet()]);
  return jsonResponse({ authenticated: Boolean(session), needsSetup: !setUp });
});
