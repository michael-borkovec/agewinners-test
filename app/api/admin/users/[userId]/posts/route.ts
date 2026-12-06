/**
 * File: app/api/admin/users/[userId]/posts/route.ts
 *
 * Purpose:
 * - Admin-only read API for viewing one user's posts.
 * - Uses service role only after session role verification.
 * - Returns UiPost-shaped data for the read-only admin post overview.
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

type AdminRole = "user" | "admin" | "moderator";
type AnyRow = Record<string, unknown>;
type ContentVisibility = "everyone" | "contacts" | "private";

function toInt(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function uniq<T>(items: T[]) {
  return Array.from(new Set(items));
}

function asVisibility(value: unknown): ContentVisibility {
  if (value === "contacts") return "contacts";
  if (value === "private") return "private";
  return "everyone";
}

function normalizeImageTag(input: unknown): string {
  return String(input ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9_ -]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 40);
}

function normalizeImageTags(inputs: unknown[]): string[] {
  return uniq(inputs.map(normalizeImageTag).filter((tag) => Boolean(tag) && tag !== "bezna")).slice(0, 12);
}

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

async function loadStories(admin: ReturnType<typeof getSupabaseAdmin>, postIds: number[]) {
  const out: Record<number, AnyRow> = {};
  if (postIds.length === 0) return out;

  const { data: storyRows, error } = await admin
    .from("post_stories")
    .select("id, post_id, author_user_id, body, created_at, updated_at")
    .in("post_id", postIds)
    .eq("hidden_by_moderation", false)
    .eq("hidden_by_suspension", false);

  if (error) {
    if (String(error.message ?? "").includes("post_stories")) return out;
    throw error;
  }

  const stories = (storyRows ?? []) as AnyRow[];
  const storyIds = stories.map((row) => toInt(row.id)).filter((id) => id > 0);

  const imagesByStoryId = new Map<number, AnyRow[]>();
  if (storyIds.length > 0) {
    const { data: imageRows, error: imageError } = await admin
      .from("post_story_images")
      .select("id, story_id, public_url, public_url_medium, public_url_thumb, sort_order, alt_text")
      .in("story_id", storyIds)
      .eq("hidden_by_moderation", false)
      .eq("hidden_by_suspension", false)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true });

    if (!imageError) {
      for (const row of (imageRows ?? []) as AnyRow[]) {
        const storyId = toInt(row.story_id);
        if (!storyId) continue;
        const list = imagesByStoryId.get(storyId) ?? [];
        list.push({
          id: toInt(row.id),
          storyId,
          publicUrl: row.public_url ?? "",
          publicUrlMedium: row.public_url_medium ?? null,
          publicUrlThumb: row.public_url_thumb ?? null,
          sortOrder: toInt(row.sort_order),
          altText: row.alt_text ?? null,
        });
        imagesByStoryId.set(storyId, list);
      }
    }
  }

  const likesByStoryId = new Map<number, number>();
  if (storyIds.length > 0) {
    const { data: likeRows } = await admin.from("post_story_likes").select("story_id").in("story_id", storyIds);
    for (const row of (likeRows ?? []) as AnyRow[]) {
      const storyId = toInt(row.story_id);
      if (!storyId) continue;
      likesByStoryId.set(storyId, (likesByStoryId.get(storyId) ?? 0) + 1);
    }
  }

  for (const row of stories) {
    const storyId = toInt(row.id);
    const postId = toInt(row.post_id);
    if (!storyId || !postId) continue;
    out[postId] = {
      id: storyId,
      postId,
      authorUserId: String(row.author_user_id ?? ""),
      body: String(row.body ?? ""),
      createdAt: row.created_at ?? null,
      updatedAt: row.updated_at ?? null,
      images: imagesByStoryId.get(storyId) ?? [],
      likesCount: likesByStoryId.get(storyId) ?? 0,
      myReaction: null,
    };
  }

  return out;
}

export async function GET(req: Request, context: { params: Promise<{ userId: string }> }) {
  const identity = await getAdminIdentity();
  if (identity.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return serviceRoleGuardError();

  const { userId } = await context.params;
  const targetUserId = String(userId ?? "").trim();
  if (!targetUserId) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? "50"), 1), 100);
  const offset = Math.max(Number(url.searchParams.get("offset") ?? "0"), 0);
  const admin = getSupabaseAdmin();

  const { data: profileRow, error: profileError } = await admin
    .from("user_profiles")
    .select("user_id, display_name, avatar_url, account_status")
    .eq("user_id", targetUserId)
    .maybeSingle();

  if (profileError) return NextResponse.json({ error: profileError.message }, { status: 500 });

  const profile = (profileRow ?? null) as AnyRow | null;
  const { data: postRows, error: postError } = await admin
    .from("posts")
    .select("id, created_at, author_user_id, title, text, visibility, hidden_by_suspension")
    .eq("author_user_id", targetUserId)
    .eq("hidden_by_suspension", false)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (postError) return NextResponse.json({ error: postError.message }, { status: 500 });

  const rawPosts = (postRows ?? []) as AnyRow[];
  const postIds = rawPosts.map((post) => toInt(post.id)).filter((id) => id > 0);

  if (postIds.length === 0) {
    return NextResponse.json({
      user: {
        user_id: targetUserId,
        display_name: profile?.display_name ?? null,
        avatar_url: profile?.avatar_url ?? null,
      },
      posts: [],
      limit,
      offset,
    });
  }

  const { data: postImageRows, error: postImageError } = await admin
    .from("post_images")
    .select("post_id, image_id, created_at")
    .in("post_id", postIds)
    .order("created_at", { ascending: true });

  if (postImageError) return NextResponse.json({ error: postImageError.message }, { status: 500 });

  const postImages = (postImageRows ?? []) as AnyRow[];
  const imageIds = uniq(postImages.map((row) => toInt(row.image_id)).filter((id) => id > 0));

  const imageById = new Map<number, AnyRow>();
  if (imageIds.length > 0) {
    const { data: imageRows, error: imageError } = await admin
      .from("images")
      .select(
        "id, public_url, public_url_medium, public_url_thumb, storage_path_medium, storage_path_thumb, photo_category, taken_at, include_in_global_aw, comment, real_age_years, aw_age_image, avg_guessed_age, guesses_count, uploader_user_id, hidden_by_suspension, hidden_by_admin"
      )
      .in("id", imageIds)
      .eq("hidden_by_suspension", false);

    if (imageError) return NextResponse.json({ error: imageError.message }, { status: 500 });
    for (const row of (imageRows ?? []) as AnyRow[]) imageById.set(toInt(row.id), row);
  }

  const tagsByImageId = new Map<number, string[]>();
  if (imageIds.length > 0) {
    const { data: tagRows } = await admin.from("image_tags").select("image_id, tag").in("image_id", imageIds);
    for (const row of (tagRows ?? []) as AnyRow[]) {
      const imageId = toInt(row.image_id);
      const tag = normalizeImageTag(row.tag);
      if (!imageId || !tag) continue;
      tagsByImageId.set(imageId, [...(tagsByImageId.get(imageId) ?? []), tag]);
    }
  }

  const awDirectionsByImageId = new Map<number, string[]>();
  if (imageIds.length > 0) {
    const { data: directionRows } = await admin.from("image_aw_directions").select("image_id, direction_key").in("image_id", imageIds);
    for (const row of (directionRows ?? []) as AnyRow[]) {
      const imageId = toInt(row.image_id);
      const direction = String(row.direction_key ?? "").trim();
      if (!imageId || !direction) continue;
      awDirectionsByImageId.set(imageId, [...(awDirectionsByImageId.get(imageId) ?? []), direction]);
    }
  }

  const commentCountByImageId = new Map<number, number>();
  if (imageIds.length > 0) {
    const { data: commentRows } = await admin
      .from("comments")
      .select("image_id")
      .in("image_id", imageIds)
      .eq("target_type", "image")
      .eq("is_deleted", false)
      .eq("is_hidden_by_moderation", false)
      .eq("hidden_by_suspension", false);

    for (const row of (commentRows ?? []) as AnyRow[]) {
      const imageId = toInt(row.image_id);
      if (!imageId) continue;
      commentCountByImageId.set(imageId, (commentCountByImageId.get(imageId) ?? 0) + 1);
    }
  }

  const albumIdByPostId = new Map<number, number>();
  if (postIds.length > 0) {
    const { data: postAlbumRows } = await admin
      .from("post_albums")
      .select("post_id, album_id, sort_order, created_at")
      .in("post_id", postIds)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    for (const row of (postAlbumRows ?? []) as AnyRow[]) {
      const postId = toInt(row.post_id);
      const albumId = toInt(row.album_id);
      if (postId && albumId && !albumIdByPostId.has(postId)) albumIdByPostId.set(postId, albumId);
    }
  }

  const albumIds = uniq(Array.from(albumIdByPostId.values()).filter((id) => id > 0));
  const albumById = new Map<number, AnyRow>();
  if (albumIds.length > 0) {
    const { data: albumRows } = await admin.from("albums").select("id, title, description, visibility").in("id", albumIds);
    for (const row of (albumRows ?? []) as AnyRow[]) albumById.set(toInt(row.id), row);
  }

  const storyByPostId = await loadStories(admin, postIds).catch(() => ({} as Record<number, AnyRow>));

  const imagesByPostId = new Map<number, AnyRow[]>();
  for (const rel of postImages) {
    const postId = toInt(rel.post_id);
    const imageId = toInt(rel.image_id);
    const image = imageById.get(imageId);
    if (!postId || !image) continue;
    imagesByPostId.set(postId, [...(imagesByPostId.get(postId) ?? []), image]);
  }

  const posts = rawPosts.map((post) => {
    const postId = toInt(post.id);
    const postVisibility = asVisibility(post.visibility);
    const albumId = albumIdByPostId.get(postId) ?? null;
    const album = albumId ? albumById.get(albumId) ?? null : null;
    const albumVisibility = album ? asVisibility(album.visibility) : null;

    const images = (imagesByPostId.get(postId) ?? []).map((image) => {
      const imageId = toInt(image.id);
      return {
        ...image,
        publicUrl: image.public_url ?? null,
        publicUrlMedium: image.public_url_medium ?? null,
        publicUrlThumb: image.public_url_thumb ?? null,
        comments_count: commentCountByImageId.get(imageId) ?? 0,
        tags: tagsByImageId.get(imageId) ?? normalizeImageTags([image.photo_category]),
        aw_directions: awDirectionsByImageId.get(imageId) ?? [],
        challengeTags: [],
      };
    });

    return {
      id: postId,
      createdAt: post.created_at ?? null,
      authorUserId: targetUserId,
      author: profile?.display_name ?? targetUserId,
      authorAvatarUrl: profile?.avatar_url ?? null,
      title: post.title ?? "",
      text: post.text ?? "",
      visibility: postVisibility,
      images,
      isMine: false,
      albumId,
      albumTitle: album?.title ?? null,
      albumDescription: album?.description ?? null,
      albumVisibility,
      effectiveVisibility: albumVisibility ?? postVisibility,
      story: storyByPostId[postId] ?? null,
    };
  });

  return NextResponse.json({
    user: {
      user_id: targetUserId,
      display_name: profile?.display_name ?? null,
      avatar_url: profile?.avatar_url ?? null,
    },
    posts,
    limit,
    offset,
  });
}
