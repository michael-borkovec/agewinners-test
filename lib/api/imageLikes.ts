/**
 * File purpose
 * - Manage simple photo likes for revealed images in My Tips.
 * Main responsibilities
 * - Load like counts and current-user like flags.
 * - Toggle current-user like for a photo.
 * Related APIs, components, or modules
 * - supabase/migrations/20260410_notification_preferences_and_image_likes.sql
 * - app/my-tips/page.tsx
 */

import { supabase } from "@/lib/supabaseClient";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";

async function cloudflareReactions<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: "include", ...init });
  const payload = await response.json().catch(() => null) as ({ error?: string } & T) | null;
  if (!response.ok) throw new Error(payload?.error ?? "Reakce se nepodařilo načíst.");
  return payload as T;
}

async function getAuthUserId(): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) throw error;
  if (!user?.id) throw new Error("Musíš být přihlášen/a.");
  return user.id;
}

function toImageIds(imageIds: number[]) {
  return Array.from(new Set(imageIds.map((id) => Math.trunc(Number(id))).filter((id) => Number.isFinite(id) && id > 0)));
}

export async function getImageLikeCounts(imageIds: number[]): Promise<Record<number, number>> {
  const ids = toImageIds(imageIds);
  if (ids.length === 0) return {};

  if (isCloudflareBackend) {
    const payload = await cloudflareReactions<{ summaries?: Record<string, { total?: number }> }>(`/api/cloudflare/image-reactions?imageIds=${encodeURIComponent(ids.join(","))}`);
    return Object.fromEntries(Object.entries(payload.summaries ?? {}).map(([imageId, summary]) => [Number(imageId), Number(summary.total ?? 0)]));
  }

  const { data, error } = await supabase.from("image_likes").select("image_id").in("image_id", ids);
  if (error) throw error;

  const counts: Record<number, number> = {};
  for (const row of data ?? []) {
    const imageId = Number((row as Record<string, unknown>).image_id ?? 0);
    if (!Number.isFinite(imageId) || imageId <= 0) continue;
    counts[imageId] = (counts[imageId] ?? 0) + 1;
  }

  return counts;
}

export async function getMyLikedImageIds(imageIds: number[]): Promise<Set<number>> {
  const ids = toImageIds(imageIds);
  if (ids.length === 0) return new Set<number>();

  if (isCloudflareBackend) {
    const payload = await cloudflareReactions<{ reactions?: Record<string, string> }>(`/api/cloudflare/image-reactions?action=my&imageIds=${encodeURIComponent(ids.join(","))}`);
    return new Set(Object.keys(payload.reactions ?? {}).map(Number).filter((imageId) => Number.isInteger(imageId) && imageId > 0));
  }

  const userId = await getAuthUserId();
  const { data, error } = await supabase.from("image_likes").select("image_id").eq("user_id", userId).in("image_id", ids);
  if (error) throw error;

  return new Set(
    (data ?? [])
      .map((row) => Number((row as Record<string, unknown>).image_id ?? 0))
      .filter((imageId) => Number.isFinite(imageId) && imageId > 0)
  );
}

export async function toggleImageLike(imageId: number): Promise<{ liked: boolean }> {
  const normalizedImageId = Math.trunc(Number(imageId));
  if (!Number.isFinite(normalizedImageId) || normalizedImageId <= 0) {
    throw new Error("Neplatné imageId.");
  }

  if (isCloudflareBackend) {
    const payload = await cloudflareReactions<{ reaction?: string | null }>("/api/cloudflare/image-reactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imageId: normalizedImageId, reaction: "like" }) });
    return { liked: payload.reaction === "like" };
  }

  const userId = await getAuthUserId();

  const { data: existing, error: existingError } = await supabase
    .from("image_likes")
    .select("image_id")
    .eq("image_id", normalizedImageId)
    .eq("user_id", userId)
    .maybeSingle();

  if (existingError) throw existingError;

  if (existing) {
    const { error } = await supabase.from("image_likes").delete().eq("image_id", normalizedImageId).eq("user_id", userId);
    if (error) throw error;
    return { liked: false };
  }

  const { error } = await supabase.from("image_likes").insert({
    image_id: normalizedImageId,
    user_id: userId,
  });

  if (error) throw error;
  return { liked: true };
}
