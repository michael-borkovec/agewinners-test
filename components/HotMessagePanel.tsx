/**
 * Personalized next-step panel for the sidebar and mobile menu.
 * Keeps manual navigation separate from automatic priority changes.
 * Related APIs: lib/api/hotMessages and components/LeftSidebar.
 */

"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import {
  DAILY_TIP_TARGET,
  loadHotMessageStats,
  type HotMessageStats,
} from "@/lib/api/hotMessages";
import { useAuth } from "@/components/auth/AuthContext";
import { PHOTO_GAPS_HREF, photoAgeLabel } from "@/lib/aw/photo-gaps";

type Recommendation = {
  id: string;
  title: string;
  body: string;
  ctaLabel: string;
  href: string;
  detail?: string;
  progress?: number;
};

function czechCount(count: number, one: string, few: string, many: string) {
  if (count === 1)
    return { text: `${count} ${one}`, isSingular: true, isFew: false };
  if (count >= 2 && count <= 4)
    return { text: `${count} ${few}`, isSingular: false, isFew: true };
  return { text: `${count} ${many}`, isSingular: false, isFew: false };
}

function powerHint(stats: HotMessageStats) {
  const g = stats.goals,
    score = stats.powerScore;
  if (!g || score == null || ![0, 1, 2].includes(g.effective))
    return "Podívej se, jak aktivita ovlivňuje tvoji úroveň.";
  const keep =
    g.effective === 2
      ? score < g.leader
      : g.effective === 1 && score < g.player;
  const leader = g.effective === 2 || (g.effective === 1 && !keep);
  const target = leader ? g.leader : g.player;
  if (!Number.isFinite(target)) return "Podívej se na podmínky své úrovně.";
  if (score >= target) return "Splňuješ bodovou hranici pro AgeLeader.";
  const gap = target - score;
  const amount =
    gap < 0.1
      ? "méně než 0,1"
      : gap.toLocaleString("cs-CZ", { maximumFractionDigits: 1 });
  return (
    (keep ? "Pro udržení úrovně " : "Pro postup na ") +
    (leader ? "AgeLeader" : "AgePlayer") +
    " potřebuješ ještě " +
    amount +
    " " +
    (amount === "1"
      ? "bod"
      : ["2", "3", "4"].includes(amount)
        ? "body"
        : amount.includes(",")
          ? "bodu"
          : "bodů") +
    "."
  );
}

function photoHint(stats: HotMessageStats, photos: number | null) {
  const goal = stats.goals?.min_photos;
  if (photos == null || !goal)
    return "Prohlédni si obě cesty k titulu a zjisti, které podmínky už splňuješ.";
  const left = goal - photos;
  if (left <= 0)
    return "Počet fotek splňuješ. Zkontroluj i ostatní podmínky titulu.";
  return (
    "Do minima pro titul " +
    (left === 1
      ? "chybí 1 fotka"
      : left <= 4
        ? "chybějí " + left + " fotky"
        : "chybí " + left + " fotek") +
    ". Počítají se jen fotky zahrnuté do AW skóre."
  );
}

function buildRecommendations(
  stats: HotMessageStats,
  demo: boolean,
  photos: number | null,
): Recommendation[] {
  const recommendations: Recommendation[] = [];
  if (stats.revealReadyCount > 0) {
    const count = czechCount(
      stats.revealReadyCount,
      "výsledek",
      "výsledky",
      "výsledků",
    );
    recommendations.push({
      id: "reveal",
      title: "Máš připravené AW výsledky.",
      body: "Podívej se, jak přesné byly tvoje tipy.",
      ctaLabel: "Podívej se na své výsledky",
      href: "/my-tips",
      detail: `${count.text} ${count.isFew ? "čekají" : "čeká"} na zobrazení`,
    });
  }
  const largestGap = [...(stats.photoGaps?.missing ?? [])].sort(
    (a, b) => b.to - b.from - (a.to - a.from) || a.from - b.from,
  )[0];
  if (largestGap)
    recommendations.push({
      id: "photo-gap",
      title: `Přidej fotku z období věku ${photoAgeLabel(largestGap)}.`,
      body: "Z těchto let zatím nemáš datované fotky. Jejich doplnění pomůže lépe zachytit tvůj vývoj.",
      ctaLabel: "Podívej se, která období chybí",
      href: PHOTO_GAPS_HREF,
    });
  if (!demo && stats.tipsGiven30d >= 30 && stats.uploads30d <= 1)
    recommendations.push({
      id: "upload",
      title: "Máš dobrý rytmus tipování.",
      body: "Přidej novou fotku a zjisti, jak dnes působíš na ostatní.",
      ctaLabel: "Nahraj novou fotku",
      href: "/my-posts",
      detail: stats.uploads30d
        ? "1 nová fotka za 30 dní"
        : "Žádná nová fotka za 30 dní",
    });

  const daily: Recommendation = {
    id: "daily",
    title: "Dnešní série",
    body: stats.dailyTipTargetDone
      ? "Dnešní cíl máš splněný."
      : stats.streakDoneToday
        ? "Sérii máš dnes udrženou."
        : "Jeden tip udrží tvou sérii.",
    href: "/#tipovani",
    ctaLabel: "Tipni věk na fotkách",
    progress: stats.tipsGivenToday,
  };
  if (!stats.dailyTipTargetDone) recommendations.unshift(daily);
  recommendations.push({
    id: "power",
    title: "Power Score",
    body: powerHint(stats),
    detail:
      stats.powerScore == null
        ? undefined
        : "Aktuální skóre: " +
          stats.powerScore.toLocaleString("cs-CZ", {
            maximumFractionDigits: 1,
          }),
    href: "/stats?section=power-score",
    ctaLabel: "Moje úroveň",
  });
  if (!demo)
    recommendations.push({
      id: "invite",
      title: "Pozvi své známé",
      body: stats.referralBonusActive
        ? "Bonus za aktivní známé už běží. Koho dalšího by bavilo tipování?"
        : "Pošli přátelům pozvánku a získej bonus do Power Score za jejich aktivitu.",
      href: "/stats?section=aw-invites",
      ctaLabel: "Moje pozvánky",
    });
  recommendations.push(
    {
      id: "winner",
      title: "Titul AgeWinner",
      body: photoHint(stats, photos),
      detail:
        photos != null && stats.goals?.min_photos
          ? "Započítané fotky: " + photos + " / " + stats.goals.min_photos
          : undefined,
      href: "/stats?section=power-score#agewinner",
      ctaLabel: "Zobrazit můj pokrok",
    },
    {
      id: "stories",
      title: "Inspirace",
      body: "Jak se v průběhu let měníme? Přečti si příběhy členů a zkus odhadnout jejich věk.",
      href: "/inspirace",
      ctaLabel: "Číst příběhy",
    },
  );
  if (stats.dailyTipTargetDone) recommendations.push(daily);
  return recommendations;
}

function RecommendationDeck({
  stats,
  demo,
  photos,
}: {
  photos: number | null;
  stats: HotMessageStats;
  demo: boolean;
}) {
  const items = buildRecommendations(stats, demo, photos);
  const [selected, setSelected] = useState<string | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === selected),
  );
  const current = items[index];
  const move = (step: number) =>
    setSelected(items[(index + step + items.length) % items.length].id);
  const daily = current.id === "daily";
  return (
    <section
      aria-label="Doporučení"
      aria-roledescription="karusel"
      className="awDaily aw-deck rounded-2xl bg-white px-4 pt-4 pb-2"
      onPointerDownCapture={() => {
        swiped.current = false;
      }}
      onTouchStart={(e) => {
        swiped.current = false;
        const t = e.touches[0];
        start.current =
          e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchCancel={() => {
        start.current = null;
      }}
      onTouchEnd={(e) => {
        const origin = start.current;
        start.current = null;
        if (!origin || e.touches.length) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - origin.x;
        if (
          Math.abs(dx) >= 42 &&
          Math.abs(dx) > Math.abs(t.clientY - origin.y) * 1.5
        ) {
          swiped.current = true;
          move(dx < 0 ? 1 : -1);
        }
      }}
      onClickCapture={(e) => {
        if (swiped.current && e.detail) {
          e.preventDefault();
          e.stopPropagation();
        }
        swiped.current = false;
      }}
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          move(e.key === "ArrowLeft" ? -1 : 1);
        }
      }}
    >
      <div className="aw-deck-body" aria-live="polite" aria-atomic="true">
        <h2 className="flex items-center justify-between gap-1 text-lg font-bold leading-tight">
          {current.title}
          {daily && (
            <span className="whitespace-nowrap text-green-700">
              {current.progress} / {DAILY_TIP_TARGET}
            </span>
          )}
        </h2>
        {daily && (
          <progress
            className="block h-3 w-full overflow-hidden rounded-full"
            aria-label="Dnešní tipy"
            max={DAILY_TIP_TARGET}
            value={current.progress}
          />
        )}
        <p className="text-sm">{current.body}</p>
        {current.detail && (
          <p className="text-xs font-semibold text-slate-500">
            {current.detail}
          </p>
        )}
        <Link
          prefetch={false}
          href={current.href}
          onClick={() => {
            window.dispatchEvent(new Event("aw:close-mobile-nav"));
            if (current.id === "winner")
              window.dispatchEvent(new Event("aw:focus-winner"));
          }}
          className="mt-auto flex min-h-11 items-center justify-between gap-2 rounded-xl bg-emerald-700 px-3 py-2 text-sm font-semibold text-white"
        >
          {current.ctaLabel}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
      <div className="aw-deck-nav">
        <button
          type="button"
          aria-label="Předchozí doporučení"
          onClick={() => move(-1)}
        >
          ‹
        </button>
        {items.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-label={item.title}
            aria-current={item.id === current.id ? "true" : undefined}
            onClick={() => setSelected(item.id)}
          >
            <span />
          </button>
        ))}
        <button
          type="button"
          aria-label="Další doporučení"
          onClick={() => move(1)}
        >
          ›
        </button>
      </div>
    </section>
  );
}

export default function HotMessagePanel({ photos }: { photos: number | null }) {
  const { userId, isDemoSession } = useAuth();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const media = matchMedia("(width < 768px)");
    const update = () =>
      setSlot(
        media.matches
          ? document.getElementById("aw-mobile-recommendations")
          : null,
      );
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [stats, setStats] = useState<HotMessageStats | null>(null);
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let idleCallbackId: number | null = null;
    const load = async () => {
      try {
        const data = await loadHotMessageStats(userId);
        if (!cancelled) setStats(data);
      } catch (error) {
        console.warn("HotMessagePanel load failed", error);
        if (!cancelled) setStats(null);
      }
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (
        callback: () => void,
        options?: { timeout?: number },
      ) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (idleWindow.requestIdleCallback)
      idleCallbackId = idleWindow.requestIdleCallback(
        () => {
          idleCallbackId = null;
          void load();
        },
        { timeout: 1500 },
      );
    else
      timeoutId = setTimeout(() => {
        timeoutId = null;
        void load();
      }, 900);
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(load, 350);
    };
    window.addEventListener("aw:tip-views", refresh);
    window.addEventListener("aw-hot-message-refresh", refresh);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener("aw:tip-views", refresh);
      if (timeoutId) clearTimeout(timeoutId);
      if (idleCallbackId != null)
        idleWindow.cancelIdleCallback?.(idleCallbackId);
      window.removeEventListener("aw-hot-message-refresh", refresh);
    };
  }, [userId]);

  if (!userId || !stats) return null;
  const deck = (
    <RecommendationDeck photos={photos} stats={stats} demo={isDemoSession} />
  );
  return slot ? createPortal(deck, slot) : deck;
}
