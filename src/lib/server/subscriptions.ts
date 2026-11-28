import "server-only";
import { db, must } from "./db";
import { recordRecurringCharge } from "./donations";
import { HttpError } from "./http";
import { isTestnet } from "./network";
import { type PiNotification } from "./pi";
import { WALLET_RE } from "./wallet";

// Weekly giving through the Pi Subscription smart contract (Pi Testnet v1).
// The contract itself runs on chain; this file only keeps the app's side: which plans exist, who subscribed,
// and one completed donation per charged period. Nothing here moves money.

export type Plan = { id: string; service_id: string; amount: number; period_secs: number; label: string | null; campaign_id: string | null; active: boolean };
type PlanRow = Omit<Plan, "amount" | "period_secs"> & { amount: string | number; period_secs: string | number };
const toPlan = (r: PlanRow): Plan => ({ ...r, amount: Number(r.amount), period_secs: Number(r.period_secs) });

const horizon = () => (isTestnet() ? "https://api.testnet.minepi.com" : "https://api.mainnet.minepi.com");
const NUM = /^[0-9]{1,20}$/;

export async function listPlans(includeInactive = false): Promise<Plan[]> {
  let q = db().from("dw_sub_plans").select("*").order("amount", { ascending: true });
  if (!includeInactive) q = q.eq("active", true);
  return (must(await q) as PlanRow[]).map(toPlan);
}

export async function savePlan(input: { serviceId: string; amount: number; periodSecs: number; label: string | null; campaignId: string | null; active: boolean }) {
  if (!NUM.test(input.serviceId)) throw new HttpError(400, "service_id_invalid");
  if (input.periodSecs < 3600 || input.periodSecs > 180 * 86400) throw new HttpError(400, "period_invalid");
  const row = { service_id: input.serviceId, amount: input.amount, period_secs: input.periodSecs, label: input.label, campaign_id: input.campaignId, active: input.active };
  return toPlan(must(await db().from("dw_sub_plans").upsert(row, { onConflict: "service_id" }).select("*").single()) as PlanRow);
}

export const APPROVE_RENEWALS = 4; // weeks the donor approves at a time; they renew the approval about once a month

type SubRow = { id: string; plan_id: string; sub_id: string; subscriber_address: string; auto_renew: boolean; status: string; periods_recorded: number; last_end_ts: number; created_at: string; approved_renewals: number };

// Renewals (weeks after the first, which is paid at sign-up) that the donor's current approval still covers.
const remainingOf = (r: { approved_renewals: number; periods_recorded: number }) => Math.max(0, r.approved_renewals - Math.max(0, r.periods_recorded - 1));

export async function mySubscriptions(uid: string) {
  const rows = must(
    await db().from("dw_subs").select("id,plan_id,sub_id,subscriber_address,auto_renew,status,periods_recorded,last_end_ts,created_at,approved_renewals").eq("pi_uid", uid).order("created_at", { ascending: false })
  ) as SubRow[];
  return rows.map(({ approved_renewals: _a, ...r }) => {
    void _a;
    return { ...r, last_end_ts: Number(r.last_end_ts), remaining: remainingOf({ approved_renewals: _a, periods_recorded: r.periods_recorded }) };
  });
}

// After the browser submitted `subscribe`: confirm on the public chain that the transaction succeeded and was signed by the
// address the user gave, then record the subscription and its first (already paid) period.
export async function linkSubscription(uid: string, input: { planId: string; address: string; txHash: string; subId: string }) {
  if (!WALLET_RE.test(input.address)) throw new HttpError(400, "address_invalid");
  if (!/^[0-9a-f]{64}$/i.test(input.txHash)) throw new HttpError(400, "txid_invalid");
  if (!NUM.test(input.subId)) throw new HttpError(400, "sub_id_invalid");
  const plan = must(await db().from("dw_sub_plans").select("*").eq("id", input.planId).maybeSingle()) as PlanRow | null;
  if (!plan || !plan.active) throw new HttpError(404, "plan_not_found");

  const res = await fetch(`${horizon()}/transactions/${input.txHash}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (res.status === 404) throw new HttpError(409, "transaction_not_found_yet");
  if (!res.ok) throw new HttpError(502, "chain_unavailable");
  const tx = (await res.json()) as { successful?: boolean; source_account?: string };
  if (!tx.successful) throw new HttpError(400, "transaction_failed");
  if (tx.source_account !== input.address) throw new HttpError(403, "transaction_not_from_address");

  const existing = must(await db().from("dw_subs").select("id,pi_uid").eq("sub_id", input.subId).maybeSingle()) as { id: string; pi_uid: string } | null;
  if (existing && existing.pi_uid !== uid) throw new HttpError(409, "subscription_already_linked");
  let subRowId = existing?.id;
  if (!subRowId) {
    const ins = await db()
      .from("dw_subs")
      .insert({ pi_uid: uid, plan_id: plan.id, subscriber_address: input.address, sub_id: input.subId, subscribe_txid: input.txHash.toLowerCase(), periods_recorded: 1 })
      .select("id")
      .single();
    if (ins.error) throw new HttpError(409, "subscription_already_linked");
    subRowId = ins.data.id as string;
    await recordRecurringCharge({ uid, subId: input.subId, n: 1, amount: Number(plan.amount), campaignId: plan.campaign_id, txid: input.txHash.toLowerCase() });
  }
  await db().from("dw_users").update({ wallet_address: input.address }).eq("pi_uid", uid).is("wallet_address", null);
  return { id: subRowId };
}

// After the browser submitted `extendSubscription`: check the transaction on the public chain, then add the weeks.
export async function markExtended(uid: string, id: string, txHash: string) {
  if (!/^[0-9a-f]{64}$/i.test(txHash)) throw new HttpError(400, "txid_invalid");
  const sub = must(await db().from("dw_subs").select("id,subscriber_address,approved_renewals").eq("id", id).eq("pi_uid", uid).maybeSingle()) as { id: string; subscriber_address: string; approved_renewals: number } | null;
  if (!sub) throw new HttpError(404, "subscription_not_found");
  const res = await fetch(`${horizon()}/transactions/${txHash}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (res.status === 404) throw new HttpError(409, "transaction_not_found_yet");
  if (!res.ok) throw new HttpError(502, "chain_unavailable");
  const tx = (await res.json()) as { successful?: boolean; source_account?: string };
  if (!tx.successful) throw new HttpError(400, "transaction_failed");
  if (tx.source_account !== sub.subscriber_address) throw new HttpError(403, "transaction_not_from_address");
  const used = must(await db().from("dw_sub_extends").select("tx").eq("tx", txHash.toLowerCase()).maybeSingle()) as { tx: string } | null;
  if (used) return { approvedRenewals: sub.approved_renewals };
  must(await db().from("dw_sub_extends").insert({ tx: txHash.toLowerCase(), sub_row: id }));
  const approved = sub.approved_renewals + APPROVE_RENEWALS;
  await db().from("dw_subs").update({ approved_renewals: approved, reminded_at: null, updated_at: new Date().toISOString() }).eq("id", id);
  return { approvedRenewals: approved };
}

export async function markCancelled(uid: string, id: string) {
  const { data } = await db().from("dw_subs").update({ auto_renew: false, status: "cancelled", updated_at: new Date().toISOString() }).eq("id", id).eq("pi_uid", uid).select("id");
  if (!data?.length) throw new HttpError(404, "subscription_not_found");
}

// What the merchant's own `getMerchantSubscriptions` returned (read in the admin's Pi Browser; the admin is trusted).
export type ChainSub = { sub_id: string; subscriber?: string; service_id?: string; auto_renew?: boolean; service_end_ts: string; created_at: string };

// Turns renewals that `process` charged into donations: one per newly paid period. Safe to run any number of times.
export async function syncFromMerchant(serviceId: string, chain: ChainSub[]) {
  const plan = must(await db().from("dw_sub_plans").select("*").eq("service_id", serviceId).maybeSingle()) as PlanRow | null;
  if (!plan) throw new HttpError(404, "plan_not_found");
  const period = Number(plan.period_secs);
  let recorded = 0;
  let matched = 0;
  const now = Math.floor(Date.now() / 1000);
  for (const c of chain.slice(0, 5000)) {
    if (!NUM.test(String(c.sub_id)) || !NUM.test(String(c.service_end_ts)) || !NUM.test(String(c.created_at))) continue;
    const sub = must(await db().from("dw_subs").select("*").eq("sub_id", String(c.sub_id)).eq("plan_id", plan.id).maybeSingle()) as (SubRow & { pi_uid: string }) | null;
    if (!sub) continue;
    if (c.subscriber && c.subscriber !== sub.subscriber_address) continue; // someone linked a subscription that is not theirs
    matched++;
    const end = Number(c.service_end_ts);
    const paid = Math.min(520, Math.max(1, Math.round((end - Number(c.created_at)) / period)));
    for (let n = sub.periods_recorded + 1; n <= paid; n++) {
      if (await recordRecurringCharge({ uid: sub.pi_uid, subId: sub.sub_id, n, amount: Number(plan.amount), campaignId: plan.campaign_id })) recorded++;
    }
    const autoRenew = c.auto_renew !== false;
    const status = autoRenew ? "active" : end < now ? "ended" : "cancelled";
    await db()
      .from("dw_subs")
      .update({ periods_recorded: Math.max(sub.periods_recorded, paid), last_end_ts: end, auto_renew: autoRenew, status, updated_at: new Date().toISOString() })
      .eq("id", sub.id);
  }
  return { matched, recorded };
}

// Daily: donors whose approval covers at most one more week get a Pi notification to renew it.
export async function subscriptionReminders(): Promise<PiNotification[]> {
  const rows = must(await db().from("dw_subs").select("id,pi_uid,periods_recorded,approved_renewals,reminded_at").eq("status", "active").eq("auto_renew", true)) as {
    id: string;
    pi_uid: string;
    periods_recorded: number;
    approved_renewals: number;
    reminded_at: string | null;
  }[];
  const today = new Date().toISOString().slice(0, 10);
  const out: PiNotification[] = [];
  for (const r of rows) {
    if (remainingOf(r) > 1) continue;
    if (r.reminded_at && Date.now() - new Date(r.reminded_at).getTime() < 3 * 86_400_000) continue;
    out.push({ user_uid: r.pi_uid, title: "جدّد موافقة تبرعك الأسبوعي", body: "موافقتك على التبرع الأسبوعي قربت تخلص. افتح التبرع الأسبوعي وجدّدها 4 أسابيع عشان يكمل.", subroute: "/weekly" });
    await db().from("dw_subs").update({ reminded_at: today }).eq("id", r.id);
  }
  return out;
}

export async function adminOverview() {
  const [plans, subs] = await Promise.all([
    listPlans(true),
    db().from("dw_subs").select("plan_id,status,periods_recorded"),
  ]);
  const rows = (subs.data ?? []) as { plan_id: string; status: string; periods_recorded: number }[];
  return plans.map((p) => {
    const mine = rows.filter((r) => r.plan_id === p.id);
    return { ...p, subscribers: mine.filter((r) => r.status === "active").length, charges: mine.reduce((s, r) => s + r.periods_recorded, 0) };
  });
}
