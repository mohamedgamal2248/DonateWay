"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Cover, Progress, StatusBadge } from "@/components/CampaignCard";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/Sheet";
import { DonateSheet } from "@/components/DonateSheet";
import { Icon } from "@/components/Icon";
import { Money } from "@/components/Money";
import { PhotoGrid } from "@/components/Lightbox";
import { MonthlySadaqa } from "@/components/MonthlySadaqa";
import { NeedFundPanel } from "@/components/NeedFundPanel";
import { Portal } from "@/components/Portal";
import { useLang, type TKey } from "@/lib/client/i18n";
import { usePi } from "@/lib/client/pi";
import { daysLeft, fmt, pi, shareUrl, sharePi, youtubeEmbed, type CampaignDetail } from "@/lib/client/types";

type Tab = "story" | "proof" | "donors";

function CampaignView() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const { t, lang } = useLang();
  const { api, user, signIn } = usePi();
  const [c, setC] = useState<CampaignDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState<Tab>(search.get("tab") === "proof" ? "proof" : "story");
  const [donateOpen, setDonateOpen] = useState(false);
  const router = useRouter();
  const [friendOpen, setFriendOpen] = useState(false);
  const [fGoal, setFGoal] = useState("");
  const [fMsg, setFMsg] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState(false);
  const [myRef, setMyRef] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ campaign: CampaignDetail }>(`/api/campaigns/${id}`)
      .then((r) => setC(r.campaign))
      .catch(() => setMissing(true));
  }, [api, id]);

   
  useEffect(load, [load, user]);

  useEffect(() => {
    if (user) api<{ referralCode: string | null }>("/api/me").then((m) => setMyRef(m.referralCode)).catch(() => undefined);
  }, [api, user]);

  async function toggleFollow() {
    if (!c) return;
    if (!user && !(await signIn())) return;
    const r = await api<{ following: boolean }>(`/api/campaigns/${c.id}/follow`, { method: "POST", body: JSON.stringify({ follow: !c.following }) });
    setC({ ...c, following: r.following });
  }

  async function createFriendPage() {
    if (!c || !(Number(fGoal) > 0)) return;
    if (!user && !(await signIn())) return;
    const r = await api<{ id: string }>("/api/friend-pages", { method: "POST", body: JSON.stringify({ campaign_id: c.id, goal: Number(fGoal), message: fMsg.trim() || null }) }).catch(() => null);
    if (r) router.push(`/friend/${r.id}`);
  }

  async function sendReport() {
    if (!c || reason.trim().length < 3) return;
    if (!user && !(await signIn())) return;
    await api(`/api/campaigns/${c.id}/report`, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) }).catch(() => undefined);
    setReported(true);
  }

  if (missing) return <p className="py-20 text-center text-muted">404</p>;
  if (!c) return <div className="card h-96 animate-pulse" />;

  const left = daysLeft(c.deadline);
  // A verified-need fund stops taking donations when its goal is reached or its window ends.
  const canDonate = (c.kind === "need" ? c.status === "active" : ["active", "funded"].includes(c.status)) && (left === null || left > 0);
  const video = youtubeEmbed(c.video_url);
  const date = (s: string) => new Date(s).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
  const remaining = Math.max(0, c.goal - c.raised);

  return (
    <div className="space-y-5 pb-20 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-6 lg:space-y-0 lg:pb-0">
      <aside className="card overflow-hidden lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1">
        <div className="relative">
          <Cover src={c.cover_url} sizes="(min-width:1024px) 400px, 100vw" priority className="aspect-[16/10] max-h-[340px] w-full" />
          <div className="absolute start-3 top-3 flex gap-1.5">
            <StatusBadge c={c} />
            {c.zakat_eligible && <span className="rounded-full bg-bg/80 px-2.5 py-1 text-xs font-bold text-brand backdrop-blur">{t("zakat_ok")}</span>}
          </div>
        </div>
        <div className="space-y-4 p-5">
          <div className="text-xs text-muted">
            {t(`cat_${c.category}` as TKey)} · {c.country}
            {left !== null && ` · ${left > 0 ? `${left} ${t("days_left")}` : t("ended")}`}
          </div>
          <h1 className="text-xl font-bold leading-snug sm:text-2xl">{c.title}</h1>
          {c.summary && <p className="text-muted">{c.summary}</p>}
          <Progress raised={c.raised} goal={c.goal} className="h-3" />
          <div>
            <div className="text-2xl text-brand">
              <Money value={c.raised} animate />
            </div>
            <div className="text-sm text-muted">
              {t("of_goal")} {pi(c.goal)} · {c.donors} {t("donors")}
              {c.status === "active" && ` · ${t("remaining", { amount: pi(remaining) })}`}
            </div>
          </div>
          {c.released > 0 && (
            <div className="flex items-center gap-2 rounded-2xl bg-gold-soft px-3 py-2 text-sm text-gold">
              <Icon name="receipt" size={18} /> <b className="num">{pi(c.released)}</b> {t("released")}
            </div>
          )}
          <div className="flex gap-2">
            {canDonate && (
              <button className="btn btn-primary hidden flex-1 text-lg lg:flex" onClick={() => setDonateOpen(true)}>
                {t("donate_now")}
              </button>
            )}
            <button className="btn btn-ghost" onClick={toggleFollow} aria-pressed={c.following} aria-label={c.following ? t("following") : t("follow")}>
              <Icon name={c.following ? "bellOn" : "bell"} size={18} className={c.following ? "text-brand" : ""} />
            </button>
            <button className="btn btn-ghost" onClick={() => sharePi(c.title, c.summary ?? "", shareUrl(`/campaigns/${c.id}`, myRef))} aria-label={t("share")}>
              <Icon name="share" size={18} />
            </button>
          </div>
          <p className="flex items-start gap-2 text-xs text-muted">
            <Icon name="shield" size={16} className="mt-0.5 shrink-0" /> {t("how_2_b")} {t("policy_note")}
          </p>
          {canDonate && (
            <button className="btn btn-ghost w-full" onClick={() => setFriendOpen(true)}>
              <Icon name="link" size={18} /> {t("friend_start")}
            </button>
          )}
          <button className="text-xs text-muted underline" onClick={() => setReportOpen(true)}>
            {t("report_campaign")}
          </button>
        </div>
      </aside>

      <div className="space-y-5 lg:col-start-1 lg:row-start-1">
        {c.need && <NeedFundPanel need={c.need} />}
        {c.match && (
          <section className="card space-y-1 border-brand/50 p-4 text-sm">
            <b className="flex items-center gap-2 text-brand">
              <Icon name="flame" size={18} /> {t("match_label")}
            </b>
            <p>{t("match_banner", { sponsor: c.match.sponsor, x: c.match.multiplier, cap: fmt(c.match.cap) })}</p>
            <p className="text-xs text-muted">{t("match_progress", { m: fmt(c.match.matched), r: fmt(c.match.remaining) })}</p>
          </section>
        )}

        {c.impact_units.length > 0 && (
          <section className="card p-5">
            <h2 className="mb-3 font-bold">{t("impact_units_title")}</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {c.impact_units.map((u) => (
                <button key={u.label} disabled={!canDonate} onClick={() => setDonateOpen(true)} className="rounded-2xl bg-surface-2 p-3 text-start transition hover:ring-1 hover:ring-brand">
                  <div className="num text-lg font-bold text-brand">{fmt(u.amount)} π</div>
                  <div className="text-sm text-muted">= {u.label}</div>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="flex gap-1 rounded-full bg-surface p-1" role="tablist">
          {(["story", "proof", "donors"] as Tab[]).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} className="chip flex-1 justify-center !bg-transparent data-[active=true]:!bg-brand" data-active={tab === k} onClick={() => setTab(k)}>
              {t(k === "donors" ? "donors_list" : k === "proof" ? "proofs" : "story")}
              {k === "proof" && c.updates.length > 0 && <span className="num ms-1 text-xs opacity-70">{c.updates.length}</span>}
            </button>
          ))}
        </div>

        {tab === "story" && (
          <div className="card fade-in space-y-4 p-5">
            <p className="whitespace-pre-line leading-loose">{c.story}</p>
            {video && (
              <div className="aspect-video overflow-hidden rounded-2xl">
                <iframe src={video} className="h-full w-full" allowFullScreen title="video" loading="lazy" />
              </div>
            )}
            {!!c.gallery?.length && <PhotoGrid images={c.gallery} />}
          </div>
        )}

        {tab === "proof" && (
          <div className="fade-in space-y-3">
            {c.released > 0 && (
              <div className="card flex items-center justify-between gap-3 p-4 text-sm">
                <span className="flex items-center gap-2 font-bold text-gold">
                  <Icon name="receipt" size={18} /> {t("timeline")}
                </span>
                <span className="num">{t("spent_total", { a: pi(c.released), b: pi(c.raised) })}</span>
              </div>
            )}
            <ol className="relative space-y-4 border-s-2 border-line ps-5">
              {(c.status === "funded" || c.status === "completed") && (
                <li className="relative">
                  <span className="absolute -start-[29px] top-3 h-4 w-4 rounded-full border-4 border-bg bg-brand" />
                  <p className="font-bold text-brand">{t("tl_funded")}</p>
                </li>
              )}
              {c.updates.length === 0 && <p className="text-muted">{t("no_updates")}</p>}
              {c.updates.map((u) => (
                <li key={u.id} className="relative">
                  <span className={`absolute -start-[29px] top-4 h-4 w-4 rounded-full border-4 border-bg ${u.kind === "proof_of_spend" ? "bg-gold" : "bg-brand"}`} />
                  <div className="card space-y-2 p-4">
                    <div className="flex items-center justify-between text-xs text-muted">
                      {u.kind === "proof_of_spend" ? (
                        <span className="chip !min-h-7 !bg-gold-soft !text-gold">
                          <Icon name="check" size={14} /> {t("spent_badge")}
                        </span>
                      ) : (
                        <span>{t("update")}</span>
                      )}
                      <span>{date(u.created_at)}</span>
                    </div>
                    <h3 className="font-bold">{u.title}</h3>
                    <p className="whitespace-pre-line text-sm leading-relaxed">{u.body}</p>
                    {u.amount_spent != null && (
                      <p className="text-sm text-gold">
                        {t("spent")}: <b className="num">{pi(u.amount_spent)}</b>
                      </p>
                    )}
                    {u.media.length > 0 && <PhotoGrid images={u.media} />}
                  </div>
                </li>
              ))}
              <li className="relative">
                <span className="absolute -start-[29px] top-1 h-4 w-4 rounded-full border-4 border-bg bg-line" />
                <p className="text-sm text-muted">
                  {t("tl_created")} · {date(c.created_at)}
                </p>
              </li>
            </ol>
          </div>
        )}

        {tab === "donors" && (
          <div className="card fade-in divide-y divide-line">
            {c.recentDonors.length === 0 && <p className="p-5 text-center text-muted">{t("no_donors")}</p>}
            {c.recentDonors.map((d, i) => (
              <div key={i} className="p-4 text-sm">
                <div className="flex justify-between">
                  <b>{d.name ? `@${d.name}` : t("anonymous_donor")}</b>
                  <span className="num font-bold text-brand">{pi(d.amount)}</span>
                </div>
                {d.message && <p className="mt-1 text-muted">“{d.message}”</p>}
              </div>
            ))}
          </div>
        )}

        <MonthlySadaqa campaigns={[{ id: c.id, title: c.title }]} defaultId={c.id} />
      </div>

      {canDonate && (
        <Portal>
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom)+0.5rem)] z-20 px-4 lg:hidden">
          <button className="btn btn-primary w-full text-lg shadow-[0_8px_30px_rgba(104,65,140,0.35)]" onClick={() => setDonateOpen(true)}>
            {t("donate_now")}
          </button>
        </div>
        </Portal>
      )}

      {friendOpen && (
        <Sheet title={t("friend_start")} onClose={() => setFriendOpen(false)}>
          <div className="space-y-3">
            <input className="input num" inputMode="decimal" placeholder={t("friend_goal")} value={fGoal} onChange={(e) => setFGoal(e.target.value.replace(/[^0-9.]/g, ""))} />
            <textarea className="input min-h-20" maxLength={200} placeholder={t("friend_msg")} value={fMsg} onChange={(e) => setFMsg(e.target.value)} />
            <button className="btn btn-primary w-full" disabled={!(Number(fGoal) > 0)} onClick={createFriendPage}>
              {t("friend_create")}
            </button>
          </div>
        </Sheet>
      )}

      {reportOpen && (
        <Sheet title={t("report_campaign")} onClose={() => setReportOpen(false)}>
          {reported ? (
            <p className="py-4 text-center text-brand">{t("report_sent")}</p>
          ) : (
            <div className="space-y-3">
              <textarea className="input min-h-24" maxLength={300} placeholder={t("report_ph")} value={reason} onChange={(e) => setReason(e.target.value)} />
              <button className="btn btn-primary w-full" disabled={reason.trim().length < 3} onClick={sendReport}>
                {t("report_send")}
              </button>
            </div>
          )}
        </Sheet>
      )}

      {donateOpen && <DonateSheet target={{ kind: "campaign", id: c.id, title: c.title, impactUnits: c.impact_units, needFund: c.need ? { stage1Pct: c.need.stage1Pct } : undefined }} onClose={() => setDonateOpen(false)} onDone={load} />}
    </div>
  );
}

export default function CampaignPage() {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <CampaignView />
    </Suspense>
  );
}
