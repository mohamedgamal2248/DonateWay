import { handler, json, readJson, rateLimit, requireSession, str, uuid } from "@/lib/server/http";
import { readSession } from "@/lib/server/session";
import { linkSubscription, listPlans, mySubscriptions } from "@/lib/server/subscriptions";

// Active weekly-giving plans (public) and, when signed in, the caller's own subscriptions.
export const GET = handler(async (request) => {
  const uid = readSession(request)?.uid;
  const [plans, mine] = await Promise.all([listPlans(), uid ? mySubscriptions(uid) : Promise.resolve([])]);
  return json({ plans, mine });
});

// Called by the browser after Pi.SmartContract.Subscription.subscribe succeeded.
export const POST = handler(async (request) => {
  const session = requireSession(request);
  rateLimit(`sub:${session.uid}`, 10, 60_000);
  const b = await readJson<{ planId?: string; address?: string; txHash?: string; subId?: string }>(request);
  const out = await linkSubscription(session.uid, {
    planId: uuid(b.planId, "plan"),
    address: str(b.address, 60, "address")!,
    txHash: str(b.txHash, 80, "txid")!,
    subId: str(b.subId, 24, "sub_id")!,
  });
  return json(out, 201);
});
