"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { useLang } from "@/lib/client/i18n";
import { usePi } from "@/lib/client/pi";
import { APPROVE_PERIODS, ownAddress, runTx, subApi, subscriptionFor } from "@/lib/client/subs";

type Plan = { id: string; service_id: string; amount: number; period_secs: number; label: string | null; campaign_id: string | null };
type Mine = { id: string; plan_id: string; sub_id: string; auto_renew: boolean; status: "active" | "cancelled" | "ended"; last_end_ts: number; remaining: number };

const ADDRESS = /^G[A-Z2-7]{55}$/;

// Weekly giving: one on-chain Pi subscription per plan. The app records each charged week as a normal donation.
export default function WeeklyPage() {
  const { t, lang } = useLang();
  const { api, user, signIn, ready } = usePi();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [mine, setMine] = useState<Mine[]>([]);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const noSdk = ready && typeof window !== "undefined" && !window.Pi?.SmartContract;

  const load = useCallback(async () => {
    const r = await api<{ plans: Plan[]; mine: Mine[] }>("/api/subscriptions").catch(() => null);
    if (r) {
      setPlans(r.plans);
      setMine(r.mine);
    }
  }, [api]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
  }, [load, user]);
  useEffect(() => {
    if (!user) return;
    api<{ walletAddress: string | null }>("/api/me")
      .then(async (me) => setAddress((await ownAddress(me.walletAddress)) ?? ""))
      .catch(() => undefined);
  }, [api, user]);

  // Pi does not hand over the wallet address, so it is typed once and kept for next time.
  function saveAddress() {
    if (user && ADDRESS.test(address)) api("/api/me/wallet", { method: "POST", body: JSON.stringify({ address }) }).catch(() => undefined);
  }

  const date = (ts: number) => (ts ? new Date(ts * 1000).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "long", year: "numeric" }) : "—");

  async function subscribe(plan: Plan) {
    setMsg(null);
    setBusy(plan.id);
    try {
      const addr = address.trim();
      if (!ADDRESS.test(addr)) return setMsg({ ok: false, text: t("weekly_address_needed") });
      if (!user) await signIn();
      const sub = subApi();
      setMsg({ ok: true, text: t("weekly_working") });
      const submitted = await runTx(() => sub.subscribe(addr, plan.service_id, true, APPROVE_PERIODS), (n) => setMsg({ ok: true, text: t("weekly_retry", { n: String(n) }) }));
      const status = submitted.status;
      if (status === "FAILED") throw new Error("failed");
      if (status === "PENDING") return setMsg({ ok: false, text: t("weekly_pending") });
      const mineOnChain = subscriptionFor(await sub.getSubscriberSubscriptions(addr), plan.service_id);
      if (!mineOnChain) throw new Error("not_found");
      await api("/api/subscriptions", { method: "POST", body: JSON.stringify({ planId: plan.id, address: addr, txHash: submitted.hash, subId: String(mineOnChain.sub_id) }) });
      setMsg({ ok: true, text: t("weekly_done") });
      await load();
    } catch {
      setMsg({ ok: false, text: t("weekly_failed") });
    } finally {
      setBusy(null);
    }
  }

  async function cancel(s: Mine) {
    setMsg(null);
    setBusy(s.id);
    try {
      const submitted = await runTx(() => subApi().cancel(address.trim(), s.sub_id), (n) => setMsg({ ok: true, text: t("weekly_retry", { n: String(n) }) }));
      const status = submitted.status;
      if (status === "FAILED") throw new Error("failed");
      if (status === "PENDING") return setMsg({ ok: false, text: t("weekly_pending") });
      await api(`/api/subscriptions/${s.id}/cancel`, { method: "POST" });
      await load();
    } catch {
      setMsg({ ok: false, text: t("weekly_failed") });
    } finally {
      setBusy(null);
    }
  }

  // Adds 4 more approved weeks to a running subscription (the donor signs it in their wallet).
  async function renew(s: Mine) {
    setMsg(null);
    setBusy(s.id);
    try {
      const done = await runTx(() => subApi().extendSubscription(address.trim(), s.sub_id, APPROVE_PERIODS), (n) => setMsg({ ok: true, text: t("weekly_retry", { n: String(n) }) }));
      if (done.status === "FAILED") throw new Error("failed");
      if (done.status === "PENDING") return setMsg({ ok: false, text: t("weekly_pending") });
      await api(`/api/subscriptions/${s.id}/extended`, { method: "POST", body: JSON.stringify({ txHash: done.hash }) });
      setMsg({ ok: true, text: t("weekly_renewed") });
      await load();
    } catch {
      setMsg({ ok: false, text: t("weekly_failed") });
    } finally {
      setBusy(null);
    }
  }

  const planOf = (id: string) => plans.find((p) => p.id === id);
  const subscribed = (planId: string) => mine.some((m) => m.plan_id === planId && m.status === "active");

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <section className="card space-y-2 p-6">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Icon name="flame" className="text-brand" /> {t("weekly_title")}
        </h1>
        <p className="text-sm text-muted">{t("weekly_sub")}</p>
        <p className="text-xs text-muted">{t("weekly_net")}</p>
        <p className="text-xs text-muted">{t("weekly_renew_note")}</p>
      </section>

      {noSdk && <p className="card p-4 text-sm text-muted">{t("weekly_need_pi")}</p>}

      <section className="space-y-3">
        <label className="block text-sm">
          <span className="mb-1 block text-muted">{t("weekly_address")}</span>
          <input className="input num" dir="ltr" value={address} onChange={(e) => setAddress(e.target.value.trim())} onBlur={saveAddress} placeholder="G…" />
          <span className="mt-1 block text-xs text-muted">{t("weekly_address_help")}</span>
        </label>
        {plans.length === 0 && <p className="card p-6 text-center text-muted">{t("weekly_none")}</p>}
        {plans.map((p) => (
          <div key={p.id} className="card flex items-center justify-between gap-3 p-4">
            <div>
              <b className="num text-xl text-brand">{t("weekly_per", { amount: String(p.amount) })}</b>
              <div className="text-xs text-muted">{p.label ?? t("weekly_fund_general")}</div>
            </div>
            <button className="btn btn-primary" disabled={!!busy || subscribed(p.id) || noSdk} onClick={() => subscribe(p)}>
              {busy === p.id ? t("processing") : subscribed(p.id) ? t("weekly_active") : t("weekly_subscribe")}
            </button>
          </div>
        ))}
        {msg && <p className={`text-sm ${msg.ok ? "text-brand" : "text-danger"}`}>{msg.text}</p>}
      </section>

      {mine.length > 0 && (
        <section className="card divide-y divide-line">
          <h2 className="p-4 font-bold">{t("weekly_mine")}</h2>
          {mine.map((s) => {
            const p = planOf(s.plan_id);
            return (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <b className="num">{p ? t("weekly_per", { amount: String(p.amount) }) : "—"}</b>
                  <div className="text-xs text-muted">{t(s.status === "active" ? "weekly_active" : s.status === "cancelled" ? "weekly_cancelled" : "weekly_ended")}</div>
                  {s.status === "active" && <div className="text-xs text-muted">{t("weekly_next")}: {date(s.last_end_ts)}</div>}
                  {s.status === "active" && <div className={`text-xs ${s.remaining <= 1 ? "text-danger" : "text-muted"}`}>{t("weekly_remaining", { n: String(s.remaining) })}</div>}
                </div>
                {s.status === "active" && (
                  <div className="flex flex-wrap gap-2">
                    <button className={`btn ${s.remaining <= 2 ? "btn-primary" : "btn-ghost"}`} disabled={!!busy} onClick={() => renew(s)}>
                      {busy === s.id ? t("processing") : t("weekly_renew")}
                    </button>
                    <button className="btn btn-ghost" disabled={!!busy} onClick={() => cancel(s)}>
                      {t("weekly_cancel")}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
