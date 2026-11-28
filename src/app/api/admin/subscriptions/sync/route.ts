import { handler, HttpError, json, readJson, requireAdmin, str } from "@/lib/server/http";
import { syncFromMerchant, type ChainSub } from "@/lib/server/subscriptions";

// The admin's Pi Browser reads getMerchantSubscriptions for a service and posts it here after running `process`.
export const POST = handler(async (request) => {
  await requireAdmin(request);
  const b = await readJson<{ serviceId?: string; subs?: ChainSub[] }>(request);
  if (!Array.isArray(b.subs)) throw new HttpError(400, "subs_invalid");
  return json(await syncFromMerchant(str(b.serviceId, 24, "service_id")!, b.subs));
});
