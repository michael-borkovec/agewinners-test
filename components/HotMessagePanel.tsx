/**
 * Personalized next-step panel for the desktop sidebar.
 * Prioritizes one useful action and reveals secondary recommendations on demand.
 * Related APIs: lib/api/hotMessages and components/LeftSidebar.
 */

"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DAILY_TIP_TARGET, loadHotMessageStats, type HotMessageStats } from "@/lib/api/hotMessages";
import { useAuth } from "@/components/auth/AuthContext";

type Recommendation = { id: string; title: string; body: string; ctaLabel: string; href: string; detail: string; progress?: number };

const GENERAL_RECOMMENDATIONS: Recommendation[] = [
  { id: "accuracy", title: "Každý dobrý tip se počítá.", body: "Přesné tipování posiluje tvoje Power skóre i kvalitu výsledků ve feedu.", ctaLabel: "Tipovat", href: "/", detail: "Tipuj podle prvního dojmu" },
  { id: "stability", title: "30 hlasů dává výsledku pevnější základ.", body: "Tvůj tip pomůže fotografii dostat se blíž ke stabilnímu AW výsledku.", ctaLabel: "Tipovat", href: "/", detail: "Pomáháš výsledkům dozrát" },
  { id: "trend", title: "AW věk je pohled ostatních v čase.", body: "Sleduj hlavně vývoj svých výsledků, ne jediný okamžik.", ctaLabel: "Můj vývoj", href: "/stats", detail: "Podívat se na vývoj" },
];

function stableIndex(seed: string, length: number) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  return length ? hash % length : 0;
}

function dailyRecommendation(stats: HotMessageStats): Recommendation {
  const tips = stats.tipsGivenToday;
  const remaining = Math.max(0, DAILY_TIP_TARGET - tips);
  if (tips >= DAILY_TIP_TARGET) return { id: "daily-goal-done", title: "Dnešní dávka je hotová.", body: "Díky — tvoje tipy dnes posunuly výsledky ostatních.", ctaLabel: "Moje tipy", href: "/my-tips", detail: `Cíl splněn · ${tips} tipů dnes`, progress: 100 };
  return { id: "daily-goal", title: stats.streakDoneToday ? "Jsi blízko dnešní dávce." : "Dnešní série ještě čeká.", body: stats.streakDoneToday ? `Ještě ${remaining} tipů a máš dnes splněno.` : "Jeden tip udrží tvůj AW rytmus. Potom můžeš pokračovat k dennímu cíli.", ctaLabel: "Tipovat", href: "/", detail: stats.streakDoneToday ? `${tips}/${DAILY_TIP_TARGET} tipů dnes` : `1 tip udrží sérii · ${tips}/${DAILY_TIP_TARGET} dnes`, progress: (tips / DAILY_TIP_TARGET) * 100 };
}

function buildRecommendations(stats: HotMessageStats, seed: string): Recommendation[] {
  const recommendations: Recommendation[] = [];
  if (stats.revealReadyCount > 0) recommendations.push({ id: "reveal", title: "Máš připravený nový AW výsledek.", body: "Podívej se, jak tvoje fotka působila na ostatní.", ctaLabel: "Zobrazit výsledky", href: "/my-tips", detail: `${stats.revealReadyCount} ${stats.revealReadyCount === 1 ? "výsledek čeká" : "výsledky čekají"}` });
  if (!stats.streakDoneToday || !stats.dailyTipTargetDone) recommendations.push(dailyRecommendation(stats));
  if (stats.ownPhotosBelow30Tips > 0) {
    const closest = Math.max(0, stats.closestPhotoTipsToStable ?? 0);
    recommendations.push({ id: "own-photos", title: stats.ownPhotosBelow30Tips === 1 ? "Jedna tvoje fotka potřebuje více hlasů." : `${stats.ownPhotosBelow30Tips} tvoje fotky potřebují více hlasů.`, body: closest >= 24 ? "Nejblíž stabilnímu výsledku jí chybí už jen pár hlasů." : "Tipováním ostatních pomáháš udržet živý a férový koloběh hodnocení.", ctaLabel: "Tipovat", href: "/", detail: closest >= 24 ? `${closest}/30 hlasů na nejbližší fotce` : `${stats.ownPhotosBelow30Tips} ${stats.ownPhotosBelow30Tips === 1 ? "fotka čeká" : "fotky čekají"}`, progress: (closest / 30) * 100 });
  }
  if (stats.tipsGiven30d >= 30 && stats.uploads30d <= 1) recommendations.push({ id: "upload", title: "Máš dobrý rytmus tipování.", body: "Přidej novou fotku a zjisti, jak dnes působíš na ostatní.", ctaLabel: "Nahrát fotku", href: "/my-posts", detail: stats.uploads30d ? "1 nová fotka za 30 dní" : "Žádná nová fotka za 30 dní" });
  if (stats.referralBonusActive) recommendations.push({ id: "referral", title: "Bonus za aktivní známé běží.", body: "Pozvi dalšího člověka, kterého by mohlo bavit společné tipování.", ctaLabel: "Pozvat známé", href: "/profile/basic", detail: "Bonus se počítá 30 dní" });
  const start = stableIndex(seed, GENERAL_RECOMMENDATIONS.length);
  recommendations.push(...GENERAL_RECOMMENDATIONS.slice(start), ...GENERAL_RECOMMENDATIONS.slice(0, start));
  return recommendations.filter((recommendation, index, all) => all.findIndex((item) => item.id === recommendation.id) === index);
}

const fallback: Recommendation = { id: "fallback", title: "Máš hezky našlápnuto.", body: "Tipni dnes pár fotek ostatních a podpoř další AW výsledky.", ctaLabel: "Tipovat", href: "/", detail: "Jeden tip udrží sérii" };

function RecommendationCard({ recommendation, compact = false }: { recommendation: Recommendation; compact?: boolean }) {
  return <div className={compact ? "rounded-xl border border-emerald-100 bg-white p-3" : ""}>
    <p className={compact ? "text-xs font-bold leading-snug text-slate-900" : "text-sm font-bold leading-snug text-slate-950"}>{recommendation.title}</p>
    <p className="mt-1 text-xs leading-relaxed text-slate-600">{recommendation.body}</p>
    {recommendation.progress != null ? <div className="mt-3"><div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#32CD32] transition-all" style={{ width: `${Math.max(0, Math.min(100, recommendation.progress))}%` }} /></div></div> : null}
    <div className="mt-3 flex items-center justify-between gap-2"><span className="min-w-0 text-[11px] font-semibold leading-tight text-slate-500">{recommendation.detail}</span><Link href={recommendation.href} className="shrink-0 rounded-full bg-[#32CD32] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#28b828] focus:outline-none focus:ring-2 focus:ring-emerald-200">{recommendation.ctaLabel}</Link></div>
  </div>;
}

export default function HotMessagePanel() {
  const { userId } = useAuth();
  const [stats, setStats] = useState<HotMessageStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [refreshSeed] = useState(() => typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}:${Math.random()}`);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let idleCallbackId: number | null = null;
    const load = async () => { setLoading(true); try { const data = await loadHotMessageStats(userId); if (!cancelled) setStats(data); } catch (error) { console.warn("HotMessagePanel load failed", error); if (!cancelled) setStats(null); } finally { if (!cancelled) setLoading(false); } };
    const idleWindow = window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number; cancelIdleCallback?: (handle: number) => void; };
    if (idleWindow.requestIdleCallback) idleCallbackId = idleWindow.requestIdleCallback(() => { idleCallbackId = null; void load(); }, { timeout: 1500 }); else timeoutId = setTimeout(() => { timeoutId = null; void load(); }, 900);
    const refresh = () => void load(); window.addEventListener("aw-hot-message-refresh", refresh);
    return () => { cancelled = true; if (timeoutId) clearTimeout(timeoutId); if (idleCallbackId != null) idleWindow.cancelIdleCallback?.(idleCallbackId); window.removeEventListener("aw-hot-message-refresh", refresh); };
  }, [userId]);

  const recommendations = useMemo(() => stats ? buildRecommendations(stats, refreshSeed) : [fallback], [refreshSeed, stats]);
  useEffect(() => setShowMore(false), [stats]);
  if (!userId) return null;
  const [main, ...more] = recommendations;
  return <section aria-label="Doporučený další krok" className="rounded-2xl bg-gradient-to-br from-[#effdef] via-white to-white p-4 shadow-[0_10px_28px_rgba(50,205,50,0.14)]">
    <div className="mb-3 flex items-center justify-between gap-2"><p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-emerald-700">Doporučený další krok</p>{loading ? <span className="text-[11px] font-medium text-slate-400">Aktualizuji…</span> : null}</div>
    <RecommendationCard recommendation={main} />
    {more.length > 0 ? <div className="mt-3 border-t border-emerald-100 pt-3"><button type="button" onClick={() => setShowMore((current) => !current)} aria-expanded={showMore} className="inline-flex w-full items-center justify-between rounded-xl px-1 py-1 text-left text-xs font-bold text-emerald-800 transition hover:text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-200"><span>{showMore ? "Skrýt další doporučení" : `Další doporučení (${more.length})`}</span><span aria-hidden="true" className="text-base leading-none">{showMore ? "⌃" : "⌄"}</span></button>{showMore ? <div className="mt-3 space-y-2">{more.map((recommendation) => <RecommendationCard key={recommendation.id} recommendation={recommendation} compact />)}</div> : null}</div> : null}
  </section>;
}
