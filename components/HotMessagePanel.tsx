/**
 * Personalized next-step panel for the desktop sidebar.
 * Prioritizes one useful action and lets users browse other recommendations in a carousel.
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

function czechCount(count: number, one: string, few: string, many: string) {
  const lastTwo = count % 100;
  const last = count % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return { text: `${count} ${many}`, isSingular: false, isFew: false };
  if (last === 1) return { text: `${count} ${one}`, isSingular: true, isFew: false };
  if (last >= 2 && last <= 4) return { text: `${count} ${few}`, isSingular: false, isFew: true };
  return { text: `${count} ${many}`, isSingular: false, isFew: false };
}

function dailyRecommendation(stats: HotMessageStats): Recommendation {
  const tips = stats.tipsGivenToday;
  const remaining = Math.max(0, DAILY_TIP_TARGET - tips);
  if (tips >= DAILY_TIP_TARGET) return { id: "daily-goal-done", title: "Dnešní dávka je hotová.", body: "Díky — tvoje tipy dnes posunuly výsledky ostatních.", ctaLabel: "Moje tipy", href: "/my-tips", detail: `Cíl splněn · ${tips} tipů dnes`, progress: 100 };
  return { id: "daily-goal", title: stats.streakDoneToday ? "Jsi blízko dnešní dávce." : "Dnešní série ještě čeká.", body: stats.streakDoneToday ? `Ještě ${remaining} tipů a máš dnes splněno.` : "Jeden tip udrží tvůj AW rytmus. Potom můžeš pokračovat k dennímu cíli.", ctaLabel: "Tipovat", href: "/", detail: stats.streakDoneToday ? `${tips}/${DAILY_TIP_TARGET} tipů dnes` : `1 tip udrží sérii · ${tips}/${DAILY_TIP_TARGET} dnes`, progress: (tips / DAILY_TIP_TARGET) * 100 };
}

function buildRecommendations(stats: HotMessageStats, seed: string): Recommendation[] {
  const recommendations: Recommendation[] = [];
  if (stats.revealReadyCount > 0) {
    const count = czechCount(stats.revealReadyCount, "výsledek", "výsledky", "výsledků");
    recommendations.push({ id: "reveal", title: "Máš připravený nový AW výsledek.", body: "Podívej se, jak tvoje fotka působila na ostatní.", ctaLabel: "Zobrazit výsledky", href: "/my-tips", detail: `${count.text} ${count.isFew ? "čekají" : "čeká"}` });
  }
  if (!stats.streakDoneToday || !stats.dailyTipTargetDone) recommendations.push(dailyRecommendation(stats));
  if (stats.ownPhotosBelow30Tips > 0) {
    const closest = Math.max(0, stats.closestPhotoTipsToStable ?? 0);
    const count = czechCount(stats.ownPhotosBelow30Tips, "tvoje fotka", "tvoje fotky", "tvých fotek");
    recommendations.push({ id: "own-photos", title: `${count.text} ${count.isFew ? "potřebují" : "potřebuje"} více hlasů.`, body: closest >= 24 ? "Nejblíž stabilnímu výsledku jí chybí už jen pár hlasů." : "Tipováním ostatních pomáháš udržet živý a férový koloběh hodnocení.", ctaLabel: "Tipovat", href: "/", detail: closest >= 24 ? `${closest}/30 hlasů na nejbližší fotce` : `${count.text.replace("tvoje ", "").replace("tvých ", "")} ${count.isFew ? "čekají" : "čeká"}`, progress: (closest / 30) * 100 });
  }
  if (stats.tipsGiven30d >= 30 && stats.uploads30d <= 1) recommendations.push({ id: "upload", title: "Máš dobrý rytmus tipování.", body: "Přidej novou fotku a zjisti, jak dnes působíš na ostatní.", ctaLabel: "Nahrát fotku", href: "/my-posts", detail: stats.uploads30d ? "1 nová fotka za 30 dní" : "Žádná nová fotka za 30 dní" });
  if (stats.referralBonusActive) recommendations.push({ id: "referral", title: "Bonus za aktivní známé běží.", body: "Pozvi dalšího člověka, kterého by mohlo bavit společné tipování.", ctaLabel: "Pozvat známé", href: "/profile/basic", detail: "Bonus se počítá 30 dní" });
  const start = stableIndex(seed, GENERAL_RECOMMENDATIONS.length);
  recommendations.push(...GENERAL_RECOMMENDATIONS.slice(start), ...GENERAL_RECOMMENDATIONS.slice(0, start));
  return recommendations.filter((recommendation, index, all) => all.findIndex((item) => item.id === recommendation.id) === index);
}

const fallback: Recommendation = { id: "fallback", title: "Máš hezky našlápnuto.", body: "Tipni dnes pár fotek ostatních a podpoř další AW výsledky.", ctaLabel: "Tipovat", href: "/", detail: "Jeden tip udrží sérii" };

function RecommendationCard({ recommendation }: { recommendation: Recommendation }) {
  return <div>
    <p className="text-sm font-bold leading-snug text-slate-950">{recommendation.title}</p>
    <p className="mt-1 text-xs leading-relaxed text-slate-600">{recommendation.body}</p>
    {recommendation.progress != null ? <div className="mt-3"><div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#32CD32] transition-all" style={{ width: `${Math.max(0, Math.min(100, recommendation.progress))}%` }} /></div></div> : null}
    <div className="mt-3 flex items-center justify-between gap-2"><span className="min-w-0 text-[11px] font-semibold leading-tight text-slate-500">{recommendation.detail}</span><Link href={recommendation.href} className="shrink-0 rounded-full bg-[#32CD32] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#28b828] focus:outline-none focus:ring-2 focus:ring-emerald-200">{recommendation.ctaLabel}</Link></div>
  </div>;
}

export default function HotMessagePanel() {
  const { userId } = useAuth();
  const [stats, setStats] = useState<HotMessageStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeRecommendationIndex, setActiveRecommendationIndex] = useState(0);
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
  useEffect(() => setActiveRecommendationIndex(0), [stats]);
  if (!userId) return null;
  const activeIndex = recommendations.length ? activeRecommendationIndex % recommendations.length : 0;
  const activeRecommendation = recommendations[activeIndex] ?? fallback;
  const showPrevious = () => setActiveRecommendationIndex((current) => recommendations.length <= 1 ? 0 : (current - 1 + recommendations.length) % recommendations.length);
  const showNext = () => setActiveRecommendationIndex((current) => recommendations.length <= 1 ? 0 : (current + 1) % recommendations.length);
  return <section aria-label="Doporučený další krok" className="rounded-2xl bg-gradient-to-br from-[#effdef] via-white to-white p-4 shadow-[0_10px_28px_rgba(50,205,50,0.14)]">
    <div className="mb-3 flex items-center justify-between gap-2"><p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-emerald-700">Doporučený další krok</p>{loading ? <span className="text-[11px] font-medium text-slate-400">Aktualizuji…</span> : null}</div>
    <RecommendationCard recommendation={activeRecommendation} />
    <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-emerald-100 pt-3">
      <button type="button" onClick={showPrevious} disabled={recommendations.length <= 1} aria-label="Předchozí doporučení" title="Předchozí doporučení" className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-100 text-base font-bold leading-none text-slate-500 transition hover:border-emerald-100 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-default disabled:opacity-30">‹</button>
      <span aria-live="polite" className="min-w-8 text-center text-[11px] font-semibold text-slate-400">{activeIndex + 1}/{recommendations.length}</span>
      <button type="button" onClick={showNext} disabled={recommendations.length <= 1} aria-label="Další doporučení" title="Další doporučení" className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-100 text-base font-bold leading-none text-slate-500 transition hover:border-emerald-100 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-default disabled:opacity-30">›</button>
    </div>
  </section>;
}
