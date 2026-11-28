import { handler, json, positiveAmount, readJson, requireAdmin, str, uuid } from "@/lib/server/http";
import { adminOverview, savePlan } from "@/lib/server/subscriptions";

export const GET = handler(async (request) => {
  await requireAdmin(request);
  return json({ plans: await adminOverview() });
});

// Adds or updates a plan after its service exists on chain (registered in the Pi Developer Portal or from the admin page).
export const POST = handler(async (request) => {
  await requireAdmin(request);
  const b = await readJson<{ serviceId?: unknown; amount?: unknown; periodSecs?: unknown; label?: unknown; campaignId?: unknown; active?: unknown }>(request);
  const campaignId = b.campaignId ? uuid(b.campaignId, "campaign") : null;
  const plan = await savePlan({
    serviceId: str(b.serviceId, 24, "service_id")!,
    amount: positiveAmount(b.amount),
    periodSecs: Number(b.periodSecs ?? 604800),
    label: str(b.label, 60, "label", true),
    campaignId,
    active: b.active !== false,
  });
  return json({ plan }, 201);
});
