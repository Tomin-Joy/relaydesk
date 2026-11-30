import { jsonResponse, publicBaseUrl, userRoute } from "@/lib/http";
import { sendTestNotification } from "@/lib/notify";

export const POST = userRoute(async (req) => {
  const result = await sendTestNotification(await publicBaseUrl(req));
  return jsonResponse(result);
});
