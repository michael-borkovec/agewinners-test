/**
 * Record the current authenticated login session.
 * Delegates identity, deduplication and timestamp enforcement to Supabase RPC.
 */

import { supabase } from "@/lib/supabaseClient";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";

export type LoginHistoryView = "50d" | "1y" | "life";

export type LoginHistoryRow = {
  bucketStart: string;
  loginTimes: string[];
  loginCount: number;
  photosCount: number;
  tipsCount: number;
  postsCount: number;
  commentsCount: number;
  imageLikesGiven: number;
  commentLikesGiven: number;
  imageLikesReceived: number;
  commentLikesReceived: number;
};

export async function recordCurrentLoginSession(): Promise<boolean> {
  if (isCloudflareBackend) {
    const response = await fetch("/api/cloudflare/login-history", { method: "POST", credentials: "include" });
    if (!response.ok) throw new Error("Přihlášení se nepodařilo zaznamenat.");
    return true;
  }
  const { data, error } = await supabase.rpc("record_my_login_event");
  if (error) throw new Error(error.message);
  return data === true;
}

export async function getMyLoginHistory(view: LoginHistoryView): Promise<LoginHistoryRow[]> {
  if (isCloudflareBackend) {
    const response = await fetch(`/api/cloudflare/login-history?view=${encodeURIComponent(view)}`, { credentials: "include" });
    const payload = await response.json().catch(() => null) as { error?: string; rows?: Array<Record<string, unknown>> } | null;
    if (!response.ok) throw new Error(payload?.error ?? "Historii aktivity se nepodařilo načíst.");
    return (payload?.rows ?? []).map((row) => ({
      bucketStart: String(row.bucketStart ?? ""), loginTimes: Array.isArray(row.loginTimes) ? row.loginTimes.map(String) : [], loginCount: Number(row.loginCount ?? 0), photosCount: Number(row.photosCount ?? 0), tipsCount: Number(row.tipsCount ?? 0), postsCount: Number(row.postsCount ?? 0), commentsCount: Number(row.commentsCount ?? 0), imageLikesGiven: Number(row.imageLikesGiven ?? 0), commentLikesGiven: Number(row.commentLikesGiven ?? 0), imageLikesReceived: Number(row.imageLikesReceived ?? 0), commentLikesReceived: Number(row.commentLikesReceived ?? 0),
    }));
  }
  const { data, error } = await supabase.rpc("get_my_login_history_stats", { p_view: view });
  if (error) throw new Error(error.message);

  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    bucketStart: String(row.bucket_start ?? ""),
    loginTimes: Array.isArray(row.login_times) ? row.login_times.map(String) : [],
    loginCount: Number(row.login_count ?? 0),
    photosCount: Number(row.photos_count ?? 0),
    tipsCount: Number(row.tips_count ?? 0),
    postsCount: Number(row.posts_count ?? 0),
    commentsCount: Number(row.comments_count ?? 0),
    imageLikesGiven: Number(row.image_likes_given ?? 0),
    commentLikesGiven: Number(row.comment_likes_given ?? 0),
    imageLikesReceived: Number(row.image_likes_received ?? 0),
    commentLikesReceived: Number(row.comment_likes_received ?? 0),
  }));
}
