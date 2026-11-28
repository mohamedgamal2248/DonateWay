import { handler, json, readJson, requireSession, str, uuid } from "@/lib/server/http";
import { markExtended } from "@/lib/server/subscriptions";

// The browser already extended the approval on chain (extendSubscription); this verifies it and adds the weeks.
export const POST = handler(async (request, ctx: RouteContext<"/api/subscriptions/[id]/extended">) => {
  const session = requireSession(request);
  const b = await readJson<{ txHash?: string }>(request);
  return json(await markExtended(session.uid, uuid((await ctx.params).id, "id"), str(b.txHash, 80, "txid")!));
});
