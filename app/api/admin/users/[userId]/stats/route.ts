/**
 * File: app/api/admin/users/[userId]/stats/route.ts
 *
 * Purpose:
 * - Admin-only read API for viewing one user's development/stat history.
 * - Uses service role only after session role verification.
 * - Returns read-only profile, current counts, and AW stats history rows.
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

type AdminRole = "user" | "admin" | "moderator";
type StatsHistoryRow = {
  snapshot_date: string;
  aw_age: number | string | null;
  aw_score_norm_pct: number | string | null;
  avg_accuracy_pct: number | string | null;
  power_score: number | string | null;
};

function serviceRoleGuardError() {
  return NextResponse.json(
    {
      error: "Server nema SERVICE ROLE klic. Zkontroluj .env.local: SUPABASE_SERVICE_ROLE_KEY a restartuj dev server.",
    },
    { status: 500 }
  );
}

async function getAdminIdentity(): Promise<{ userId: string | null; role: AdminRole }> {
  const cookieStore = await cookies();

  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: () => {},
    },
  });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return { userId: null, role: "user" };

  const { data, error } = await supabase.rpc("admin_get_my_role");
  if (error) return { userId: auth.user.id, role: "user" };

  const row = Array.isArray(data) ? data[0] : null;
  return { userId: auth.user.id, role: (row?.role ?? "user") as AdminRole };
}

async function countRows(admin: ReturnType<typeof getSupabaseAdmin>, table: string, column: string, value: string) {
  const { count, error } = await admin.from(table).select("*", { count: "exact", head: true }).eq(column, value);
  if (error) throw error;
  return count ?? 0;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function GET(req: Request, context: { params: Promise<{ userId: string }> }) {
  const identity = await getAdminIdentity();
  if (identity.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return serviceRoleGuardError();

  const { userId } = await context.params;
  const targetUserId = String(userId ?? "").trim();
  if (!targetUserId) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? "180"), 1), 500);
  const admin = getSupabaseAdmin();

  const { data: profileRow, error: profileError } = await admin
    .from("user_profiles")
    .select("user_id, display_name, avatar_url, registration_number, account_status, aw_guesses_count, aw_accuracy_sum, allow_age_visible")
    .eq("user_id", targetUserId)
    .maybeSingle();

  if (profileError) return NextResponse.json({ error: profileError.message }, { status: 500 });

  const { data: historyRows, error: historyError } = await admin
    .from("aw_user_stats_history")
    .select("snapshot_date, aw_age, aw_score_norm_pct, avg_accuracy_pct, power_score")
    .eq("user_id", targetUserId)
    .order("snapshot_date", { ascending: false })
    .limit(limit);

  if (historyError) return NextResponse.json({ error: historyError.message }, { status: 500 });

  try {
    const [photosCount, postsCount, tipsCount, loginCount] = await Promise.all([
      countRows(admin, "images", "uploader_user_id", targetUserId),
      countRows(admin, "posts", "author_user_id", targetUserId),
      countRows(admin, "age_guesses", "guesser_user_id", targetUserId),
      countRows(admin, "user_login_events", "user_id", targetUserId).catch(() => 0),
    ]);

    const latest = ((historyRows ?? []) as StatsHistoryRow[])[0] ?? null;
    return NextResponse.json({
      user: {
        user_id: targetUserId,
        display_name: profileRow?.display_name ?? null,
        avatar_url: profileRow?.avatar_url ?? null,
        registration_number: profileRow?.registration_number ?? null,
        account_status: profileRow?.account_status ?? "active",
        aw_guesses_count: profileRow?.aw_guesses_count ?? 0,
        aw_accuracy_sum: profileRow?.aw_accuracy_sum ?? 0,
        allow_age_visible: profileRow?.allow_age_visible ?? true,
      },
      counts: {
        photos: photosCount,
        posts: postsCount,
        tips: tipsCount,
        logins: loginCount,
      },
      latest,
      history: (historyRows ?? []).reverse(),
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: errorMessage(error, "Nepodařilo se načíst vývoj uživatele.") }, { status: 500 });
  }
}
