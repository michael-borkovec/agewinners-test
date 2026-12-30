/**
 * Hot message panel data
 * Main responsibilities:
 * - Load compact motivation aggregates for the authenticated sidebar panel
 * - Keep privacy-sensitive reveal checks aligned with loadMyTipPosts()
 * Related APIs, components, or modules:
 * - components/HotMessagePanel
 * - lib/api/myTips
 * - lib/api/stats
 */

import { supabase } from "@/lib/supabaseClient";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";
import { DEFAULT_POST_REVEAL_DELAY_DAYS, getPostRevealDelayDays } from "@/lib/api/appSettings";
import { loadMyTipPosts } from "@/lib/api/myTips";
import { getMyPowerScoreSafe } from "@/lib/api/stats";
import type { PhotoGapSummary } from "@/lib/aw/photo-gaps";

export const STREAK_MIN_TIPS = 1;
export const DAILY_TIP_TARGET = 10;
const TARGET_TIPS = 30;

export type HotMessageStats = {
  hasGivenTip: boolean;
  photoGaps?: PhotoGapSummary | null;
  tipsGivenToday: number;
  tipsGiven30d: number;
  tipsReceived30d: number;
  uploads30d: number;
  ownPhotosBelow30Tips: number;
  closestPhotoTipsToStable?: number | null;
  revealReadyCount: number;
  currentStreakDays: number;
  streakDoneToday: boolean;
  dailyTipTargetDone: boolean;
  goals?: { effective: number; player: number; leader: number; min_photos: number };
  powerScore?: number | null;
  referralBonusActive?: boolean;
};

function startOfLocalDay(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function daysAgo(days: number, from = new Date()) {
  const date = new Date(from);
  date.setDate(date.getDate() - days);
  return date;
}

function isoDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toCount(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function toNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function msFromDays(days: number) {
  return days * 24 * 60 * 60 * 1000;
}

function countCurrentStreak(createdAtRows: Array<{ created_at?: string | null }>, now = new Date()) {
  const daySet = new Set<string>();
  for (const row of createdAtRows) {
    const date = row.created_at ? new Date(row.created_at) : null;
    if (!date || Number.isNaN(date.getTime())) continue;
    daySet.add(isoDateKey(date));
  }

  const cursor = startOfLocalDay(now);
  let count = 0;

  if (!daySet.has(isoDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (daySet.has(isoDateKey(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return count;
}

async function countRows(query: PromiseLike<{ count: number | null; error: { message?: string } | null }>) {
  const { count, error } = await query;
  if (error) throw new Error(error.message || "Nepodařilo se načíst souhrn.");
  return toCount(count);
}

async function loadRevealReadyCount(currentUserId: string) {
  try {
    const revealDelayDays = await getPostRevealDelayDays().catch(() => DEFAULT_POST_REVEAL_DELAY_DAYS);
    const groups = await loadMyTipPosts({ currentUserId, limit: 120, revealDelayDays });

    return groups.filter((group) => {
      const latestGuessAt = Math.max(
        ...group.photos
          .map((photo) => (photo.createdAt ? new Date(photo.createdAt).getTime() : Number.NaN))
          .filter((value) => Number.isFinite(value))
      );

      if (!Number.isFinite(latestGuessAt)) return false;
      return Date.now() >= latestGuessAt + msFromDays(revealDelayDays);
    }).length;
  } catch (error) {
    console.warn("hotMessages: reveal ready count failed", error);
    return 0;
  }
}

export async function loadHotMessageStats(currentUserId: string): Promise<HotMessageStats> {
  if (!currentUserId) throw new Error("loadHotMessageStats: missing currentUserId");

  if (isCloudflareBackend) {
    const [response, creditsResponse] = await Promise.all([
      fetch("/api/cloudflare/stats?action=hot-messages", { credentials: "include" }),
      fetch("/api/cloudflare/stats?action=credits", { credentials: "include" }),
    ]);
    const payload = await response.json().catch(() => null) as {
      error?: string;
      tipsGivenToday?: unknown;
      hasGivenTip?: boolean;
      tipsGiven30d?: unknown;
      recentGuessRows?: Array<{ created_at?: string | null }>;
      ownImages?: Array<{ created_at?: unknown; guesses_count?: unknown }>;
      tipsReceived30d?: unknown;
      powerScore?: unknown;
      referralBonusActive?: unknown;
      photoGaps?: PhotoGapSummary | null;
    } | null;
    const creditsPayload = await creditsResponse.json().catch(() => null) as { breakdown?: HotMessageStats["goals"] & { p_score?: number } } | null;
    if (!response.ok) throw new Error(payload?.error ?? "Nepodařilo se načíst souhrn aktivity.");

    const ownImages = payload?.ownImages ?? [];
    const underStableCounts = ownImages.map((image) => toNumber(image.guesses_count)).filter((count) => count < TARGET_TIPS);
    const thirtyDaysAgo = Date.now() - msFromDays(30);
    const revealReadyCount = await fetch("/api/cloudflare/inspiration?counts",{cache:"no-store"}).then(async r=>r.ok?Number(((await r.json()) as {tips:number}).tips):0).catch(()=>0);
    const tipsGivenToday = toNumber(payload?.tipsGivenToday);

    return {
      photoGaps: payload?.photoGaps ?? null,
      hasGivenTip: payload?.hasGivenTip ?? (toNumber(payload?.tipsGiven30d) > 0),
      tipsGivenToday,
      tipsGiven30d: toNumber(payload?.tipsGiven30d),
      tipsReceived30d: toNumber(payload?.tipsReceived30d),
      uploads30d: ownImages.filter((image) => Date.parse(String(image.created_at ?? "")) >= thirtyDaysAgo).length,
      ownPhotosBelow30Tips: underStableCounts.length,
      closestPhotoTipsToStable: underStableCounts.length > 0 ? Math.max(...underStableCounts) : null,
      revealReadyCount,
      currentStreakDays: countCurrentStreak(payload?.recentGuessRows ?? []),
      streakDoneToday: tipsGivenToday >= STREAK_MIN_TIPS,
      dailyTipTargetDone: tipsGivenToday >= DAILY_TIP_TARGET,
      goals: creditsPayload?.breakdown,
      powerScore: creditsPayload?.breakdown?.p_score ?? (typeof payload?.powerScore === "number" ? payload.powerScore : null),
      referralBonusActive: Boolean(payload?.referralBonusActive),
    };
  }

  const todayStartIso = startOfLocalDay().toISOString();
  const thirtyDaysAgoIso = daysAgo(30).toISOString();
  const ninetyDaysAgoIso = daysAgo(90).toISOString();

  const [tipsGivenToday, tipsGiven30d, recentGuessRows, ownImageRes, powerRes, revealReadyCount, previousTip] = await Promise.all([
    countRows(
      supabase
        .from("age_guesses")
        .select("id", { count: "exact", head: true })
        .eq("guesser_user_id", currentUserId)
        .gte("created_at", todayStartIso)
    ),
    countRows(
      supabase
        .from("age_guesses")
        .select("id", { count: "exact", head: true })
        .eq("guesser_user_id", currentUserId)
        .gte("created_at", thirtyDaysAgoIso)
    ),
    supabase
      .from("age_guesses")
      .select("created_at")
      .eq("guesser_user_id", currentUserId)
      .gte("created_at", ninetyDaysAgoIso)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("images")
      .select("id, created_at, guesses_count, hidden_by_suspension, hidden_by_admin")
      .eq("uploader_user_id", currentUserId)
      .eq("hidden_by_suspension", false)
      .eq("hidden_by_admin", false)
      .limit(1000),
    getMyPowerScoreSafe(),
    loadRevealReadyCount(currentUserId),
    supabase.from("age_guesses").select("id").eq("guesser_user_id", currentUserId).limit(1),
  ]);

  if (recentGuessRows.error) throw new Error(recentGuessRows.error.message);
  if (ownImageRes.error) throw new Error(ownImageRes.error.message);
  if (previousTip.error) throw new Error(previousTip.error.message);

  const ownImages = (ownImageRes.data ?? []) as Array<Record<string, unknown>>;
  const ownImageIds = ownImages.map((image) => toNumber(image.id)).filter((id) => id > 0);
  const uploads30d = ownImages.filter((image) => {
    const createdAt = image.created_at ? new Date(String(image.created_at)).getTime() : Number.NaN;
    return Number.isFinite(createdAt) && createdAt >= new Date(thirtyDaysAgoIso).getTime();
  }).length;

  const underStableCounts = ownImages
    .map((image) => toNumber(image.guesses_count))
    .filter((count) => count < TARGET_TIPS);

  const tipsReceived30d =
    ownImageIds.length === 0
      ? 0
      : await countRows(
          supabase
            .from("age_guesses")
            .select("id", { count: "exact", head: true })
            .in("image_id", ownImageIds)
            .gte("created_at", thirtyDaysAgoIso)
        );

  const currentStreakDays = countCurrentStreak((recentGuessRows.data ?? []) as Array<{ created_at?: string | null }>);
  const streakDoneToday = tipsGivenToday >= STREAK_MIN_TIPS;
  const powerScore =
    typeof powerRes.data?.p_score === "number" && Number.isFinite(powerRes.data.p_score) ? powerRes.data.p_score : null;
  const referralBonus =
    typeof powerRes.data?.b_score === "number" && Number.isFinite(powerRes.data.b_score) ? powerRes.data.b_score : 0;

  return {
    hasGivenTip: (previousTip.data?.length ?? 0) > 0,
    tipsGivenToday,
    tipsGiven30d,
    tipsReceived30d,
    uploads30d,
    ownPhotosBelow30Tips: underStableCounts.length,
    closestPhotoTipsToStable: underStableCounts.length > 0 ? Math.max(...underStableCounts) : null,
    revealReadyCount,
    currentStreakDays,
    streakDoneToday,
    dailyTipTargetDone: tipsGivenToday >= DAILY_TIP_TARGET,
    powerScore,
    referralBonusActive: referralBonus > 0,
  };
}
