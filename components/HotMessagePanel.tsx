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
import { PHOTO_GAPS_HREF, photoAgeLabel } from "@/lib/aw/photo-gaps";

type Recommendation = { id: string; title: string; body: string; ctaLabel: string; href: string; detail?: string; progress?: number };

const GENERAL_RECOMMENDATIONS: Recommendation[] = [
  { id: "accuracy", title: "Každý dobrý tip se počítá.", body: "Přesné tipování posiluje tvoje Power skóre i kvalitu výsledků ve feedu.", ctaLabel: "Tipni věk ve Feedu", href: "/#tipovani" },
  { id: "stability", title: "Alespoň 10 tipů u fotky dává už velmi přesný výsledek.", body: "Čím více hodnotíš, tím více tipů dostaneš.", ctaLabel: "Tipni věk ve Feedu", href: "/#tipovani" },
  { id: "trend", title: "Nedělej závěry z jedné fotky, nahraj jich více, různě starých.", body: "A sleduj svůj vývoj.", ctaLabel: "Podívej se na svůj vývoj", href: "/stats" },
];

function stableIndex(seed: string, length: number) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  return length ? hash % length : 0;
}

function czechCount(count: number, one: string, few: string, many: string) {
  if (count === 1) return { text: `${count} ${one}`, isSingular: true, isFew: false };
  if (count >= 2 && count <= 4) return { text: `${count} ${few}`, isSingular: false, isFew: true };
  return { text: `${count} ${many}`, isSingular: false, isFew: false };
}

function dailyRecommendation(stats: HotMessageStats): Recommendation {
  const tips = stats.tipsGivenToday;
  const remaining = Math.max(0, DAILY_TIP_TARGET - tips);
  if (tips >= DAILY_TIP_TARGET) return { id: "daily-goal-done", title: "Dnešní dávka je hotová.", body: "Díky — tvoje tipy dnes posunuly výsledky ostatních.", ctaLabel: "Podívej se na své tipy", href: "/my-tips", detail: `Cíl splněn · ${tips} tipů dnes`, progress: 100 };
  return { id: "daily-goal", title: stats.streakDoneToday ? "Jsi blízko dnešní dávce." : "Dnešní série ještě čeká.", body: stats.streakDoneToday ? `Do dnešního cíle zbývá ${remaining}.` : "Tipni věk na jedné fotce a udrž dnešní sérii.", ctaLabel: "Tipni věk ve Feedu", href: "/#tipovani", detail: stats.streakDoneToday ? `${tips}/${DAILY_TIP_TARGET} tipů dnes` : `1 tip udrží sérii · ${tips}/${DAILY_TIP_TARGET} dnes`, progress: (tips / DAILY_TIP_TARGET) * 100 };
}

function buildRecommendations(stats: HotMessageStats, seed: string, isDemoSession: boolean): Recommendation[] {
  if (!stats.hasGivenTip && !isDemoSession) {
    return [{
      id: "first-tip", title: "Zkus svůj první tip.", body: "Podívej se na fotku a odhadni, kolik let bylo člověku při jejím pořízení.",
      ctaLabel: "Přejít k prvnímu tipu", href: "/#tipovani",
    }];
  }
  const recommendations: Recommendation[] = [];
  if (stats.revealReadyCount > 0) {
    const count = czechCount(stats.revealReadyCount, "výsledek", "výsledky", "výsledků");
    recommendations.push({ id: "reveal", title: "Máš připravené AW výsledky.", body: "Podívej se, jak tvoje fotky působily na ostatní.", ctaLabel: "Podívej se na své výsledky", href: "/my-tips", detail: `${count.text} ${count.isFew ? "čekají" : "čeká"} na zobrazení` });
  }
  if (!stats.streakDoneToday || !stats.dailyTipTargetDone) recommendations.push(dailyRecommendation(stats));
  const largestGap = [...(stats.photoGaps?.missing ?? [])].sort((a, b) => (b.to - b.from) - (a.to - a.from) || a.from - b.from)[0];
  if (largestGap) recommendations.push({
    id: "photo-gap",
    title: `Přidej fotku z období věku ${photoAgeLabel(largestGap)}.`,
    body: "Z těchto let zatím nemáš datované fotky. Jejich doplnění pomůže lépe zachytit tvůj vývoj.",
    ctaLabel: "Podívej se, která období chybí",
    href: PHOTO_GAPS_HREF,
  });
  if (stats.ownPhotosBelow30Tips > 0) {
    const closest = Math.max(0, stats.closestPhotoTipsToStable ?? 0);
    const count = czechCount(stats.ownPhotosBelow30Tips, "tvoje fotka", "tvoje fotky", "tvých fotek");
    recommendations.push({ id: "own-photos", title: `${count.text} ${count.isFew ? "potřebují" : "potřebuje"} více hlasů.`, body: closest >= 24 ? "Nejblíž stabilnímu výsledku jí chybí už jen pár hlasů." : "Tipováním ostatních pomáháš udržet živý a férový koloběh hodnocení.", ctaLabel: "Tipni věk ve Feedu", href: "/#tipovani", detail: closest >= 24 ? `${closest}/30 hlasů na nejbližší fotce` : `${count.text} ${count.isFew ? "čekají" : "čeká"} na další hlasy`, progress: (closest / 30) * 100 });
  }
  if (stats.tipsGiven30d >= 30 && stats.uploads30d <= 1) recommendations.push({ id: "upload", title: "Máš dobrý rytmus tipování.", body: "Přidej novou fotku a zjisti, jak dnes působíš na ostatní.", ctaLabel: "Nahraj novou fotku", href: "/my-posts", detail: stats.uploads30d ? "1 nová fotka za 30 dní" : "Žádná nová fotka za 30 dní" });
  if (stats.referralBonusActive) recommendations.push({ id: "referral", title: "Bonus za aktivní známé běží.", body: "Pozvi dalšího člověka, kterého by mohlo bavit společné tipování.", ctaLabel: "Pozvi své známé", href: "/profile/basic", detail: "Bonus se počítá 30 dní" });
  const start = stableIndex(seed, GENERAL_RECOMMENDATIONS.length);
  recommendations.push(...GENERAL_RECOMMENDATIONS.slice(start), ...GENERAL_RECOMMENDATIONS.slice(0, start));
  return recommendations.filter((recommendation, index, all) => all.findIndex((item) => item.id === recommendation.id || item.href === recommendation.href) === index);
}

const fallback: Recommendation = { id: "fallback", title: "Máš hezky našlápnuto.", body: "Tipni dnes pár fotek ostatních a podpoř další AW výsledky.", ctaLabel: "Tipni věk ve Feedu", href: "/#tipovani", detail: "Jeden tip udrží sérii" };

function RecommendationCard({ recommendation }: { recommendation: Recommendation }) {
  return <div>
    <p className="text-sm font-bold leading-snug text-slate-950">{recommendation.title}</p>
    <p className="mt-1 text-xs leading-relaxed text-slate-600">{recommendation.body}</p>
    {recommendation.progress != null ? <div className="mt-3"><div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#32CD32] transition-all" style={{ width: `${Math.max(0, Math.min(100, recommendation.progress))}%` }} /></div></div> : null}
    {recommendation.detail ? <p className="mt-2 text-xs font-semibold leading-tight text-slate-500">{recommendation.detail}</p> : null}
    <Link
      href={recommendation.href === "/" ? "/#tipovani" : recommendation.href}
      onClick={(event) => {
        if (recommendation.href !== "/" || window.location.pathname !== "/" ||
            event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        window.dispatchEvent(new Event("aw:focus-feed-guess"));
      }}
      className="mt-3 flex min-h-11 w-full items-center justify-between gap-2 rounded-xl bg-[#32CD32] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#28b828] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
    >
      <span>{recommendation.ctaLabel}</span>
      <span aria-hidden="true">→</span>
    </Link>
  </div>;
}

export default function HotMessagePanel({daily=false}:{daily?:boolean}) {
  const { userId, isDemoSession } = useAuth();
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

  const recommendations = useMemo(() => stats ? buildRecommendations(stats, refreshSeed, isDemoSession) : [fallback], [refreshSeed, stats, isDemoSession]);
  useEffect(() => setActiveRecommendationIndex(0), [stats]);
  if (!userId) return null;
  if(daily&&stats){
    const tips=stats.tipsGivenToday;
    return <section className="awDaily rounded-2xl bg-white px-4 py-6">
      <h2 className="flex items-center justify-between text-lg font-bold">Dnešní série <span className="text-green-700">{tips} / {DAILY_TIP_TARGET}</span></h2>
      <progress className="my-4 block h-4 w-full overflow-hidden rounded-full" aria-label="Dnešní tipy" max={DAILY_TIP_TARGET} value={tips}/>
      <p className="mb-6 text-sm">{stats.dailyTipTargetDone?"Dnešní cíl máš splněný.":stats.streakDoneToday?"Sérii máš dnes udrženou.":"Jeden tip udrží tvou sérii."}</p>
      <a href="#tipovani" className="flex min-h-11 items-center justify-between rounded-xl bg-green-700 px-3 font-semibold text-white">Tipni věk na fotkách <span aria-hidden="true">→</span></a>
      <Link href="/inspirace" className="mt-4 block text-sm font-medium text-emerald-700 hover:underline">
        Přečti si příběhy členů →
      </Link>
    </section>
  }
  const activeIndex = recommendations.length ? activeRecommendationIndex % recommendations.length : 0;
  const activeRecommendation = recommendations[activeIndex] ?? fallback;
  const showPrevious = () => setActiveRecommendationIndex((current) => recommendations.length <= 1 ? 0 : (current - 1 + recommendations.length) % recommendations.length);
  const showNext = () => setActiveRecommendationIndex((current) => recommendations.length <= 1 ? 0 : (current + 1) % recommendations.length);
  return <section aria-label="Doporučený další krok" className="rounded-2xl bg-gradient-to-br from-[#effdef] via-white to-white p-4 shadow-[0_10px_28px_rgba(50,205,50,0.14)]">
    <div className="mb-3 flex items-center justify-between gap-2"><p className="text-xs font-extrabold uppercase tracking-[0.08em] text-emerald-700">Doporučený další krok</p>{loading ? <span className="text-xs font-medium text-slate-400">Aktualizuji…</span> : null}</div>
    <RecommendationCard recommendation={activeRecommendation} />
    {recommendations.length > 1 && <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-emerald-100 pt-3">
      <button type="button" onClick={showPrevious} disabled={recommendations.length <= 1} aria-label="Předchozí doporučení" title="Předchozí doporučení" className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-100 text-base font-bold leading-none text-slate-500 transition hover:border-emerald-100 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-default disabled:opacity-30">‹</button>
      <span aria-live="polite" className="min-w-8 text-center text-xs font-semibold text-slate-400">{activeIndex + 1}/{recommendations.length}</span>
      <button type="button" onClick={showNext} disabled={recommendations.length <= 1} aria-label="Další doporučení" title="Další doporučení" className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-100 text-base font-bold leading-none text-slate-500 transition hover:border-emerald-100 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-default disabled:opacity-30">›</button>
    </div>}
  </section>;
}
