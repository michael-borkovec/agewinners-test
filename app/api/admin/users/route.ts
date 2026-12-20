/**
 * File: app/api/admin/users/route.ts
 *
 * Purpose:
 * - Admin-only user management API.
 * - Lists auth users enriched with user_profiles.
 * - Updates role, super_user and reversible account suspension.
 * - Keeps hard delete as an explicit last-resort operation.
 */

import { isJsonObject } from "@/lib/json-object";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUserLifeStory } from "@/lib/admin/userLifeStories";

type AdminRole = "user" | "admin" | "moderator";
type CountMap = Map<string, number>;
type RangeQuery<T> = {
  range: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message?: string } | null }>;
};
type ConnectionCountRow = { user_id_a: string | null; user_id_b: string | null };
type FollowCountRow = { follower_id: string | null; following_id: string | null };
type ImageOwnerRow = { id: number | null; uploader_user_id: string | null; created_at: string | null };
type LoginOwnerRow = { user_id: string | null; logged_in_at: string | null };
type GuessGivenRow = { guesser_user_id: string | null; created_at: string | null };
type GuessImageRow = { image_id: number | null };
type AdminListUser = {
  id: string;
  email?: string | null;
  created_at?: string | null;
  last_sign_in_at?: string | null;
};
type AdminListUsersResponse = {
  users?: AdminListUser[];
  total?: number;
};
type AdminUserProfileRow = {
  user_id: string;
  display_name: string | null;
  date_of_birth: string | null;
  role: AdminRole | null;
  super_user: boolean | null;
  registration_number: number | null;
  account_status: "active" | "suspended" | null;
  suspended_at: string | null;
  suspension_reason: string | null;
};

function serviceRoleGuardError() {
  return NextResponse.json(
    {
      error:
        "Server nemá SERVICE ROLE klíč. Zkontroluj .env.local: SUPABASE_SERVICE_ROLE_KEY a restartuj dev server.",
    },
    { status: 500 }
  );
}

async function getAdminIdentity(): Promise<{ userId: string | null; role: AdminRole }> {
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: () => {},
      },
    }
  );

  const { data: auth } = await supabase.auth.getUser();
  if (!auth?.user) return { userId: null, role: "user" };

  const { data } = await supabase
    .from("user_profiles")
    .select("role")
    .eq("user_id", auth.user.id)
    .maybeSingle();

  return { userId: auth.user.id, role: (data?.role ?? "user") as AdminRole };
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function fetchAllRows<T>(queryFactory: () => RangeQuery<T>, pageSize = 1000): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await queryFactory().range(from, from + pageSize - 1);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

function increment(map: CountMap, userId: string, by = 1) {
  if (!userId) return;
  map.set(userId, (map.get(userId) ?? 0) + by);
}

function keepLatest(map: Map<string, string | null>, userId: string, value: string | null | undefined) {
  if (!userId || !value) return;
  const nextTime = new Date(value).getTime();
  if (!Number.isFinite(nextTime)) return;
  const current = map.get(userId);
  if (!current || nextTime > new Date(current).getTime()) map.set(userId, value);
}

function latestTimestamp(...values: Array<string | null | undefined>) {
  return values.reduce<string | null>((latest, value) => {
    if (!value) return latest;
    if (!latest || new Date(value).getTime() > new Date(latest).getTime()) return value;
    return latest;
  }, null);
}

async function loadUserOverviewCounts(admin: ReturnType<typeof getSupabaseAdmin>, userIds: string[]) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  const connections = new Map(ids.map((id) => [id, 0]));
  const following = new Map(ids.map((id) => [id, 0]));
  const followers = new Map(ids.map((id) => [id, 0]));
  const photos = new Map(ids.map((id) => [id, 0]));
  const logins = new Map(ids.map((id) => [id, 0]));
  const tipsReceived = new Map(ids.map((id) => [id, 0]));
  const tipsGiven = new Map(ids.map((id) => [id, 0]));
  const lastActivity = new Map(ids.map((id) => [id, null as string | null]));

  if (ids.length === 0) return { connections, following, followers, photos, logins, tipsReceived, tipsGiven, lastActivity };

  const [connectionsA, connectionsB, followsOut, followsIn, imageRows, loginRows, tipsGivenRows] = await Promise.all([
    fetchAllRows<ConnectionCountRow>(() =>
      admin.from("connections").select("user_id_a, user_id_b").eq("status", "accepted").in("user_id_a", ids)
    ),
    fetchAllRows<ConnectionCountRow>(() =>
      admin.from("connections").select("user_id_a, user_id_b").eq("status", "accepted").in("user_id_b", ids)
    ),
    fetchAllRows<FollowCountRow>(() => admin.from("follows").select("follower_id, following_id").in("follower_id", ids)),
    fetchAllRows<FollowCountRow>(() => admin.from("follows").select("follower_id, following_id").in("following_id", ids)),
    fetchAllRows<ImageOwnerRow>(() => admin.from("images").select("id, uploader_user_id, created_at").in("uploader_user_id", ids)),
    fetchAllRows<LoginOwnerRow>(() => admin.from("user_login_events").select("user_id, logged_in_at").in("user_id", ids)).catch(() => []),
    fetchAllRows<GuessGivenRow>(() => admin.from("age_guesses").select("guesser_user_id, created_at").in("guesser_user_id", ids)),
  ]);

  const seenConnections = new Set<string>();
  for (const row of [...connectionsA, ...connectionsB]) {
    const a = String(row.user_id_a ?? "");
    const b = String(row.user_id_b ?? "");
    if (!a || !b) continue;
    const key = [a, b].sort().join(":");
    if (seenConnections.has(key)) continue;
    seenConnections.add(key);
    if (connections.has(a)) increment(connections, a);
    if (connections.has(b)) increment(connections, b);
  }

  const seenFollows = new Set<string>();
  for (const row of [...followsOut, ...followsIn]) {
    const followerId = String(row.follower_id ?? "");
    const followingId = String(row.following_id ?? "");
    if (!followerId || !followingId) continue;
    const key = `${followerId}:${followingId}`;
    if (seenFollows.has(key)) continue;
    seenFollows.add(key);
    if (following.has(followerId)) increment(following, followerId);
    if (followers.has(followingId)) increment(followers, followingId);
  }

  for (const row of imageRows) {
    const userId = String(row.uploader_user_id ?? "");
    if (photos.has(userId)) {
      increment(photos, userId);
      keepLatest(lastActivity, userId, row.created_at);
    }
  }

  for (const row of loginRows) {
    const userId = String(row.user_id ?? "");
    if (logins.has(userId)) {
      increment(logins, userId);
      keepLatest(lastActivity, userId, row.logged_in_at);
    }
  }

  for (const row of tipsGivenRows) {
    const userId = String(row.guesser_user_id ?? "");
    if (tipsGiven.has(userId)) {
      increment(tipsGiven, userId);
      keepLatest(lastActivity, userId, row.created_at);
    }
  }

  const imageOwnerById = new Map<number, string>();
  for (const row of imageRows) {
    const imageId = Number(row.id ?? 0);
    const userId = String(row.uploader_user_id ?? "");
    if (Number.isFinite(imageId) && imageId > 0 && userId) imageOwnerById.set(imageId, userId);
  }

  const imageIds = Array.from(imageOwnerById.keys());
  for (let offset = 0; offset < imageIds.length; offset += 500) {
    const chunk = imageIds.slice(offset, offset + 500);
    const rows = await fetchAllRows<GuessImageRow>(() => admin.from("age_guesses").select("image_id").in("image_id", chunk));
    for (const row of rows) {
      const ownerId = imageOwnerById.get(Number(row.image_id ?? 0));
      if (ownerId && tipsReceived.has(ownerId)) increment(tipsReceived, ownerId);
    }
  }

  return { connections, following, followers, photos, logins, tipsReceived, tipsGiven, lastActivity };
}

export async function GET(req: Request) {
  const identity = await getAdminIdentity();
  if (identity.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return serviceRoleGuardError();

  const url = new URL(req.url);
  const limit = Math.min(Number(url.searchParams.get("limit") ?? "50"), 200);
  const page = Math.max(Math.floor(Number(url.searchParams.get("page") ?? "0")), 0);

  const admin = getSupabaseAdmin();

  const { data } = await admin.auth.admin.listUsers({
    page: page + 1,
    perPage: limit,
  });

  const listData = data as AdminListUsersResponse | null;
  const listedAuthUsers = listData?.users ?? [];
  const authUsersById = new Map(listedAuthUsers.map((user) => [user.id, user]));
  if (identity.userId && !authUsersById.has(identity.userId)) {
    const { data: selfData } = await admin.auth.admin.getUserById(identity.userId);
    const selfUser = selfData?.user as AdminListUser | undefined;
    if (selfUser?.id) authUsersById.set(selfUser.id, selfUser);
  }

  const authUsers = Array.from(authUsersById.values());
  const total = Number(listData?.total ?? 0);
  const ids = authUsers.map((u) => u.id);

  const profileMap = new Map<string, AdminUserProfileRow>();

  if (ids.length > 0) {
    const { data: profiles, error: pErr } = await admin
      .from("user_profiles")
      .select(
        "user_id, display_name, date_of_birth, role, super_user, registration_number, account_status, suspended_at, suspension_reason"
      )
      .in("user_id", ids);

    if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });
    for (const p of (profiles ?? []) as AdminUserProfileRow[]) profileMap.set(String(p.user_id), p);
  }

  let overviewCounts = {
    connections: new Map<string, number>(),
    following: new Map<string, number>(),
    followers: new Map<string, number>(),
    photos: new Map<string, number>(),
    logins: new Map<string, number>(),
    tipsReceived: new Map<string, number>(),
    tipsGiven: new Map<string, number>(),
    lastActivity: new Map<string, string | null>(),
  };

  try {
    overviewCounts = await loadUserOverviewCounts(admin, ids);
  } catch (error: unknown) {
    return NextResponse.json({ error: errorMessage(error, "Nepodařilo se načíst počty uživatelů.") }, { status: 500 });
  }

  const users = authUsers.map((u) => {
    const p = profileMap.get(u.id);

    return {
      user_id: u.id,
      registration_number: p?.registration_number ?? null,
      display_name: p?.display_name ?? null,
      date_of_birth: p?.date_of_birth ?? null,
      email: u.email ?? null,
      role: (p?.role ?? "user") as AdminRole,
      super_user: Boolean(p?.super_user ?? false),
      account_status: p?.account_status ?? "active",
      suspended_at: p?.suspended_at ?? null,
      suspension_reason: p?.suspension_reason ?? null,
      connections_count: overviewCounts.connections.get(u.id) ?? 0,
      following_count: overviewCounts.following.get(u.id) ?? 0,
      followers_count: overviewCounts.followers.get(u.id) ?? 0,
      photos_count: overviewCounts.photos.get(u.id) ?? 0,
      login_count: overviewCounts.logins.get(u.id) ?? 0,
      tips_received_count: overviewCounts.tipsReceived.get(u.id) ?? 0,
      tips_given_count: overviewCounts.tipsGiven.get(u.id) ?? 0,
      life_story: getAdminUserLifeStory(u.id),
      created_at: u.created_at ?? null,
      last_sign_in_at: u.last_sign_in_at ?? null,
      last_activity_at: latestTimestamp(u.last_sign_in_at, overviewCounts.lastActivity.get(u.id)),
    };
  });

  return NextResponse.json({ users, total_count: total, page, limit }, { status: 200 });
}

export async function PATCH(req: Request) {
  const identity = await getAdminIdentity();
  if (identity.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return serviceRoleGuardError();

  const body = await req.json().catch(() => null);
  if (!isJsonObject(body)) return Response.json({ error: "bad_request" }, { status: 400 });
  const userId = String(body.userId ?? "");
  if (!userId) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const admin = getSupabaseAdmin();

  if (body.role) {
    const nextRole = String(body.role);
    if (!["user", "admin", "moderator"].includes(nextRole)) {
      return NextResponse.json({ error: "bad role" }, { status: 400 });
    }

    const { error } = await admin.from("user_profiles").update({ role: nextRole }).eq("user_id", userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (body.superUser !== undefined) {
    const { error } = await admin
      .from("user_profiles")
      .update({ super_user: Boolean(body.superUser) })
      .eq("user_id", userId);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (body.accountStatus !== undefined) {
    const nextStatus = String(body.accountStatus);
    if (!["active", "suspended"].includes(nextStatus)) {
      return NextResponse.json({ error: "bad account status" }, { status: 400 });
    }

    if (nextStatus === "suspended" && userId === identity.userId) {
      return NextResponse.json({ error: "Admin nemůže pozastavit sám sebe." }, { status: 400 });
    }

    const suspended = nextStatus === "suspended";
    const { error: rpcError } = await admin.rpc("apply_user_suspension", {
      p_user_id: userId,
      p_suspended: suspended,
      p_admin_user_id: identity.userId,
      p_reason: String(body.suspensionReason ?? "").trim() || null,
    });

    if (rpcError) return NextResponse.json({ error: rpcError.message }, { status: 500 });

    const authUpdate: { ban_duration: string } = suspended ? { ban_duration: "876000h" } : { ban_duration: "none" };
    const { error: authError } = await admin.auth.admin.updateUserById(userId, authUpdate);
    if (authError) return NextResponse.json({ error: authError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}

export async function DELETE(req: Request) {
  const identity = await getAdminIdentity();
  if (identity.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return serviceRoleGuardError();

  const body = await req.json().catch(() => null);
  if (!isJsonObject(body)) return Response.json({ error: "bad_request" }, { status: 400 });
  const userId = String(body.userId ?? "");
  if (!userId) return NextResponse.json({ error: "bad request" }, { status: 400 });
  if (userId === identity.userId) {
    return NextResponse.json({ error: "Admin nemůže smazat sám sebe." }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true }, { status: 200 });
}
