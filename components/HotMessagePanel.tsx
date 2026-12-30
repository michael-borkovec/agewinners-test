/**
 * Personalized next-step panel for the desktop sidebar.
 * Prioritizes one useful action alongside the daily goal.
 * Related APIs: lib/api/hotMessages and components/LeftSidebar.
 */

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DAILY_TIP_TARGET, loadHotMessageStats, type HotMessageStats } from "@/lib/api/hotMessages";
import { useAuth } from "@/components/auth/AuthContext";
import { PHOTO_GAPS_HREF, photoAgeLabel } from "@/lib/aw/photo-gaps";

type Recommendation = { id: string; title: string; body: string; ctaLabel: string; href: string; detail?: string; progress?: number };

function czechCount(count: number, one: string, few: string, many: string) {
  if (count === 1) return { text: `${count} ${one}`, isSingular: true, isFew: false };
  if (count >= 2 && count <= 4) return { text: `${count} ${few}`, isSingular: false, isFew: true };
  return { text: `${count} ${many}`, isSingular: false, isFew: false };
}

function buildRecommendations(stats: HotMessageStats): Recommendation[] {
  const recommendations: Recommendation[] = [];
  if (stats.revealReadyCount > 0) {
    const count = czechCount(stats.revealReadyCount, "výsledek", "výsledky", "výsledků");
    recommendations.push({ id: "reveal", title: "Máš připravené AW výsledky.", body: "Podívej se, jak přesné byly tvoje tipy.", ctaLabel: "Podívej se na své výsledky", href: "/my-tips", detail: `${count.text} ${count.isFew ? "čekají" : "čeká"} na zobrazení` });
  }
  const largestGap = [...(stats.photoGaps?.missing ?? [])].sort((a, b) => (b.to - b.from) - (a.to - a.from) || a.from - b.from)[0];
  if (largestGap) recommendations.push({
    id: "photo-gap",
    title: `Přidej fotku z období věku ${photoAgeLabel(largestGap)}.`,
    body: "Z těchto let zatím nemáš datované fotky. Jejich doplnění pomůže lépe zachytit tvůj vývoj.",
    ctaLabel: "Podívej se, která období chybí",
    href: PHOTO_GAPS_HREF,
  });
  if (stats.tipsGiven30d >= 30 && stats.uploads30d <= 1) recommendations.push({ id: "upload", title: "Máš dobrý rytmus tipování.", body: "Přidej novou fotku a zjisti, jak dnes působíš na ostatní.", ctaLabel: "Nahraj novou fotku", href: "/my-posts", detail: stats.uploads30d ? "1 nová fotka za 30 dní" : "Žádná nová fotka za 30 dní" });
  if (stats.referralBonusActive) recommendations.push({ id: "referral", title: "Bonus za aktivní známé běží.", body: "Pozvi dalšího člověka, kterého by mohlo bavit společné tipování.", ctaLabel: "Pozvi své známé", href: "/profile/basic", detail: "Bonus se počítá 30 dní" });
  return recommendations;
}

function RecommendationCard({ recommendation }: { recommendation: Recommendation }) {
  return <div>
    <p className="text-sm font-bold leading-snug text-slate-950">{recommendation.title}</p>
    <p className="mt-1 text-xs leading-relaxed text-slate-600">{recommendation.body}</p>
    {recommendation.progress != null ? <div className="mt-3"><div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#32CD32] transition-all" style={{ width: `${Math.max(0, Math.min(100, recommendation.progress))}%` }} /></div></div> : null}
    {recommendation.detail ? <p className="mt-2 text-xs font-semibold leading-tight text-slate-500">{recommendation.detail}</p> : null}
    <Link
      href={recommendation.href}
      className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-emerald-700 hover:underline"
    >
      <span>{recommendation.ctaLabel}</span>
      <span aria-hidden="true">→</span>
    </Link>
  </div>;
}

export default function HotMessagePanel() {
  const { userId } = useAuth();
  const [stats, setStats] = useState<HotMessageStats | null>(null);
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let idleCallbackId: number | null = null;
    const load = async () => { try { const data = await loadHotMessageStats(userId); if (!cancelled) setStats(data); } catch (error) { console.warn("HotMessagePanel load failed", error); if (!cancelled) setStats(null); } };
    const idleWindow = window as Window & { requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number; cancelIdleCallback?: (handle: number) => void; };
    if (idleWindow.requestIdleCallback) idleCallbackId = idleWindow.requestIdleCallback(() => { idleCallbackId = null; void load(); }, { timeout: 1500 }); else timeoutId = setTimeout(() => { timeoutId = null; void load(); }, 900);
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(load, 350); };
    window.addEventListener("aw:tip-views", refresh); window.addEventListener("aw-hot-message-refresh", refresh);
    return () => { cancelled = true; clearTimeout(timer); window.removeEventListener("aw:tip-views", refresh); if (timeoutId) clearTimeout(timeoutId); if (idleCallbackId != null) idleWindow.cancelIdleCallback?.(idleCallbackId); window.removeEventListener("aw-hot-message-refresh", refresh); };
  }, [userId]);

  if (!userId || !stats) return null;
  const [next] = buildRecommendations(stats);
  const tips = stats.tipsGivenToday;
  return <>
    <section className="awDaily rounded-2xl bg-white px-4 py-6">
      <h2 className="flex items-center justify-between text-lg font-bold">Dnešní série <span className="text-green-700">{tips} / {DAILY_TIP_TARGET}</span></h2>
      <progress className="my-4 block h-4 w-full overflow-hidden rounded-full" aria-label="Dnešní tipy" max={DAILY_TIP_TARGET} value={tips}/>
      <p className="mb-6 text-sm">{stats.dailyTipTargetDone?"Dnešní cíl máš splněný.":stats.streakDoneToday?"Sérii máš dnes udrženou.":"Jeden tip udrží tvou sérii."}</p>
      <Link href="/#tipovani" className="flex min-h-11 items-center justify-between rounded-xl bg-green-700 px-3 font-semibold text-white">Tipni věk na fotkách <span aria-hidden="true">→</span></Link>
      <Link href="/inspirace" className="mt-4 block text-sm font-medium text-emerald-700 hover:underline">
        Přečti si příběhy členů →
      </Link>
    </section>
    {next && <section className="mt-4 rounded-2xl bg-white p-4">
      <h2 className="mb-2 text-lg font-bold">Doporučujeme</h2>
      <RecommendationCard recommendation={next} />
    </section>}
  </>;
}
