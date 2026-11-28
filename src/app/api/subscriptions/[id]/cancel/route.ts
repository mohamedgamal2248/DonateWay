import { handler, json, requireSession, uuid } from "@/lib/server/http";
import { markCancelled } from "@/lib/server/subscriptions";

// The browser already cancelled on chain; this only updates the app's record.
export const POST = handler(async (request, ctx: RouteContext<"/api/subscriptions/[id]/cancel">) => {
  const session = requireSession(request);
  await markCancelled(session.uid, uuid((await ctx.params).id, "id"));
  return json({ ok: true });
});
