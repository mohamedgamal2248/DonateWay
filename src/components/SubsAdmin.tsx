"use client";

import { useCallback, useEffect, useState } from "react";
import { useLang } from "@/lib/client/i18n";
import { usePi } from "@/lib/client/pi";
import { ownAddress, stroops, subApi, waitForTx, WEEK } from "@/lib/client/subs";

type PlanRow = { id: string; service_id: string; amount: number; label: string | null; active: boolean; subscribers: number; charges: number };
const BATCH = 20;

// Admin: weekly-giving plans (Pi subscription services) and the "collect now" button that runs `process` from this
// Pi Browser (signed in with the merchant wallet), then books each newly charged week as a donation.
export function SubsAdmin() {
  const { lang } = useLang();
  const ar = lang === "ar";
  const { api } = usePi();
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("5");
  const [serviceId, setServiceId] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const say = (s: string) => setLog((l) => [...l.slice(-12), s]);

  const load = useCallback(async () => {
    const r = await api<{ plans: PlanRow[] }>("/api/admin/subscriptions").catch(() => null);
    if (r) setPlans(r.plans);
  }, [api]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
    try {
      const saved = localStorage.getItem("dw_merchant");
      if (saved) setMerchant(saved);
    } catch {}
    ownAddress(null).then((a) => a && setMerchant((m) => m || a));
  }, [load]);

  const addr = merchant.trim();
  const okAddr = /^G[A-Z2-7]{55}$/.test(addr);
  const remember = () => {
    try {
      localStorage.setItem("dw_merchant", addr);
    } catch {}
  };

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      remember();
      await fn();
    } catch (e) {
      say(`✗ ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
      load();
    }
  }

  // Registers a weekly service on chain with the merchant wallet, finds its id, and saves the plan.
  const register = () =>
    run(async () => {
      const value = Number(amount);
      if (!(value > 0)) throw new Error("amount");
      const name = `DonateWay weekly ${value} Pi`;
      const sub = subApi();
      say(ar ? "تسجيل الخدمة… أكّد من محفظة Pi" : "Registering the service… confirm in your Pi wallet");
      const tx = await sub.registerService(addr, name, stroops(value), String(WEEK), "0", "4");
      if ((await waitForTx(tx.hash)) !== "SUCCESS") throw new Error("registerService");
      const services = await sub.getMerchantServices(addr);
      const found = [...services].reverse().find((s) => s.name === name && s.price === stroops(value));
      if (!found) throw new Error("service not found yet, add it by id below");
      await api("/api/admin/subscriptions", { method: "POST", body: JSON.stringify({ serviceId: String(found.service_id), amount: value, periodSecs: WEEK, label: null }) });
      say(`✓ service #${found.service_id}`);
    });

  // For a service registered in the Pi Developer Portal.
  const addById = () =>
    run(async () => {
      await api("/api/admin/subscriptions", { method: "POST", body: JSON.stringify({ serviceId: serviceId.trim(), amount: Number(amount), periodSecs: WEEK, label: null }) });
      say(`✓ service #${serviceId.trim()}`);
      setServiceId("");
    });

  const toggle = (p: PlanRow) =>
    run(async () => {
      await api("/api/admin/subscriptions", { method: "POST", body: JSON.stringify({ serviceId: p.service_id, amount: p.amount, periodSecs: WEEK, label: p.label, active: !p.active }) });
    });

  // process (charge everyone who is due) in batches, then read the merchant's subscriptions and book the new weeks.
  const collect = () =>
    run(async () => {
      const sub = subApi();
      for (const p of plans.filter((x) => x.active)) {
        const preview = (await sub.process(addr, p.service_id, 0, BATCH, { mode: "simulate" })) as { charged: number; failed: number; skipped: number; total: number };
        say(`#${p.service_id}: total ${preview.total}, due ${preview.charged}`);
        if (preview.charged > 0) {
          for (let offset = 0; offset < preview.total; offset += BATCH) {
            const tx = (await sub.process(addr, p.service_id, offset, BATCH)) as { hash: string };
            if ((await waitForTx(tx.hash)) === "FAILED") throw new Error(`process #${p.service_id} failed`);
          }
        }
        const chain = await sub.getMerchantSubscriptions(addr, p.service_id);
        const r = await api<{ matched: number; recorded: number }>("/api/admin/subscriptions/sync", { method: "POST", body: JSON.stringify({ serviceId: p.service_id, subs: chain }) });
        say(`✓ #${p.service_id}: ${r.recorded} new, ${r.matched} matched`);
      }
    });

  return (
    <section className="card space-y-3 p-4">
      <h2 className="font-bold">{ar ? "التبرع الأسبوعي (اشتراكات Pi)" : "Weekly giving (Pi subscriptions)"}</h2>
      <label className="block text-sm">
        <span className="mb-1 block text-muted">{ar ? "محفظة التاجر (محفظة التطبيق) G…" : "Merchant wallet (app wallet) G…"}</span>
        <input className="input num" dir="ltr" value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="G…" />
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="mb-1 block text-muted">{ar ? "المبلغ الأسبوعي (π)" : "Weekly amount (π)"}</span>
          <input className="input num w-32" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
        </label>
        <button className="btn btn-primary" disabled={busy || !okAddr} onClick={register}>
          {ar ? "سجّل خطة جديدة" : "Register new plan"}
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <input className="input num w-40" inputMode="numeric" placeholder={ar ? "رقم الخدمة (Portal)" : "Service id (Portal)"} value={serviceId} onChange={(e) => setServiceId(e.target.value.replace(/\D/g, ""))} />
        <button className="btn btn-ghost" disabled={busy || !serviceId || !(Number(amount) > 0)} onClick={addById}>
          {ar ? "أضف بالرقم" : "Add by id"}
        </button>
      </div>

      {plans.length > 0 && (
        <ul className="divide-y divide-line text-sm">
          {plans.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <span className="num">
                #{p.service_id} · {p.amount} π · {p.subscribers} {ar ? "مشترك" : "subscribers"} · {p.charges} {ar ? "تحصيل" : "charges"}
              </span>
              <button className="chip" data-active={p.active} onClick={() => toggle(p)} disabled={busy}>
                {p.active ? (ar ? "شغالة" : "On") : ar ? "موقوفة" : "Off"}
              </button>
            </li>
          ))}
        </ul>
      )}

      <button className="btn btn-gold w-full" disabled={busy || !okAddr || plans.length === 0} onClick={collect}>
        {busy ? "…" : ar ? "حصّل الاشتراكات المستحقة الآن" : "Collect due subscriptions now"}
      </button>
      <p className="text-xs text-muted">
        {ar ? "شغّلها مرة على الأقل كل أسبوع من Pi Browser وأنت داخل بمحفظة التطبيق. لو اتأخر تحصيل أكتر من أسبوع بيتوقف تجديد المشترك." : "Run it at least once a week from Pi Browser signed in with the app wallet. A renewal missed by more than one period stops auto-renewing."}
      </p>
      {log.length > 0 && <pre className="overflow-x-auto rounded-xl bg-surface-2 p-3 text-xs" dir="ltr">{log.join("\n")}</pre>}
    </section>
  );
}
