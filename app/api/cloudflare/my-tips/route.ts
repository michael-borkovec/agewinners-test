/**
 * Return only the authenticated user's guessed posts from D1.
 * Result and author identity reveal are enforced before data leave the server.
 */
import { unreadForPage } from "@/lib/cloudflare/my-tip-results";
import { env } from "cloudflare:workers";
import {
  CloudflareAuthUnavailableError,
  getCloudflareReadSession,
} from "@/lib/cloudflare/runtime-auth";
export const runtime = "edge";
const fail = (error: string, status: number) =>
  Response.json({ error }, { status });
const visibility = (value: unknown) =>
  value === "contacts" || value === "private" ? value : "everyone";
const dateMs = (value: unknown) => {
  const ms = Date.parse(String(value ?? ""));
  return Number.isFinite(ms) ? ms : 0;
};
export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const me = session.user.id,
      url = new URL(request.url);
    const limit = Math.max(
      1,
      Math.min(Number(url.searchParams.get("limit")) || 10, 50),
    );
    const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
    const focusImageId = Number(url.searchParams.get("imageId"));
    const viewer = await env.DB.prepare(
      "SELECT super_user,role,account_status FROM user_profiles WHERE user_id=?",
    )
      .bind(me)
      .first<{ super_user: number; role: string; account_status: string }>();
    if (!viewer || viewer.account_status !== "active")
      return fail("Účet není aktivní.", 403);
    const privileged =
      viewer.super_user === 1 ||
      viewer.role === "moderator" ||
      viewer.role === "admin";
    const revealDays = 3;
    const target = Number(url.searchParams.get("postId")) || null;
    const focusedPost =
      Number.isInteger(focusImageId) && focusImageId > 0
        ? await env.DB.prepare(
            "SELECT pi.post_id FROM age_guesses g JOIN post_images pi ON pi.image_id=g.image_id WHERE g.guesser_user_id=? AND g.image_id=? AND (? IS NULL OR pi.post_id=?) LIMIT 1",
          )
            .bind(me, focusImageId, target, target)
            .first<{ post_id: number }>()
        : null;
    if (Number.isInteger(focusImageId) && focusImageId > 0 && !focusedPost)
      return Response.json({
        groups: [],
        nextOffset: offset,
        hasMore: false,
        revealDelayDays: revealDays,
      });
    // Page first. The most recent timestamp orders posts, while the highest
    // visible guess ID controls the immutable deadline (aw_post_clock).
    const scoped = focusedPost != null;
    const source = scoped
      ? "post_images pi CROSS JOIN age_guesses g ON g.image_id=pi.image_id WHERE pi.post_id=?4 AND g.guesser_user_id=?1"
      : "age_guesses g CROSS JOIN post_images pi ON pi.image_id=g.image_id WHERE g.guesser_user_id=?1";
    const candidates = await env.DB.prepare(
      `WITH post_dates AS (
        SELECT pi.post_id,MAX(g.created_at) last_guess_at FROM ${source} GROUP BY pi.post_id
      ), page AS MATERIALIZED (
        SELECT p.id,p.author_user_id,p.visibility,p.title,p.text,p.body,p.created_at,pd.last_guess_at,
          profile.display_name,profile.avatar_url,profile.account_status
        FROM post_dates pd CROSS JOIN posts p ON p.id=pd.post_id
        JOIN user_profiles profile ON profile.user_id=p.author_user_id
        WHERE COALESCE(p.hidden_by_suspension,0)=0 AND profile.account_status='active'
        AND NOT EXISTS(SELECT 1 FROM blocked_users b WHERE (b.blocker_user_id=?1 AND b.blocked_user_id=p.author_user_id)
          OR (b.blocked_user_id=?1 AND b.blocker_user_id=p.author_user_id))
        ORDER BY pd.last_guess_at DESC,p.id DESC LIMIT ?2 OFFSET ?3
      )
      SELECT page.*,d.opens,d.identity_at FROM page LEFT JOIN aw_deadlines d ON d.guess_id=(
        SELECT CASE WHEN COUNT(g.id)=COUNT(*) THEN MAX(g.id) END
        FROM post_images pi JOIN images i ON i.id=pi.image_id
        LEFT JOIN age_guesses g ON g.image_id=pi.image_id AND g.guesser_user_id=?1
        WHERE pi.post_id=page.id AND i.hidden_by_admin=0 AND i.hidden_by_suspension=0
      ) ORDER BY page.last_guess_at DESC,page.id DESC`,
    )
      .bind(me, limit + 1, offset, ...(scoped ? [focusedPost.post_id] : []))
      .all<Record<string, unknown>>();
    const page = candidates.results.slice(0, limit);
    const pageIds = JSON.stringify(page.map((p) => p.id));
    const pageAlbums = await env.DB.prepare(
      "SELECT pa.post_id,a.id,a.title,a.visibility,a.owner_user_id FROM post_albums pa JOIN albums a ON a.id=pa.album_id WHERE pa.post_id IN (SELECT value FROM json_each(?)) ORDER BY pa.post_id,pa.sort_order,pa.created_at",
    )
      .bind(pageIds)
      .all<{
        post_id: number;
        id: number;
        title: string | null;
        visibility: string;
        owner_user_id: string;
      }>();
    const pagePhotos = await env.DB.prepare(
      `SELECT pi.post_id,i.id image_id,i.visibility,i.uploader_user_id,i.storage_path_medium,i.storage_path_thumb,
        l.guessed_age,l.created_at,i.photo_category,i.comment,i.real_age_years,i.aw_age_image,i.avg_guessed_age
       FROM json_each(?2) ids CROSS JOIN post_images pi ON pi.post_id=ids.value
       CROSS JOIN images i ON i.id=pi.image_id CROSS JOIN age_guesses l ON l.id=(
         SELECT g.id FROM age_guesses g WHERE g.guesser_user_id=?1 AND g.image_id=pi.image_id
         ORDER BY g.created_at DESC,g.id DESC LIMIT 1)
       WHERE COALESCE(i.hidden_by_suspension,0)=0 AND COALESCE(i.hidden_by_admin,0)=0
       ORDER BY pi.post_id,l.created_at DESC,i.id`,
    )
      .bind(me, pageIds)
      .all<Record<string, unknown>>();
    // Never share relationship data across requests.
    const owners = new Set<string>();
    for (const row of page)
      if (row.visibility === "contacts") owners.add(String(row.author_user_id));
    for (const row of pageAlbums.results)
      if (row.visibility === "contacts") owners.add(row.owner_user_id);
    for (const row of pagePhotos.results)
      if (row.visibility === "contacts")
        owners.add(String(row.uploader_user_id));
    const contacts = new Set(
      !privileged && owners.size
        ? (
            await env.DB.prepare(
              "SELECT value id FROM json_each(?2) WHERE EXISTS(SELECT 1 FROM connections WHERE status='accepted' AND ((user_id_a=?1 AND user_id_b=value) OR (user_id_b=?1 AND user_id_a=value)))",
            )
              .bind(me, JSON.stringify([...owners]))
              .all<{ id: string }>()
          ).results.map((c) => c.id)
        : [],
    );
    const groups = [] as Record<string, unknown>[];
    for (const post of page) {
      const postId = Number(post.id),
        authorId = String(post.author_user_id);
      const postAllowed =
        privileged ||
        authorId === me ||
        post.visibility === "everyone" ||
        (post.visibility === "contacts" && contacts.has(authorId));
      if (!postAllowed) continue;
      const albums = pageAlbums.results.filter((a) => a.post_id === postId);
      let albumsAllowed = true;
      for (const album of albums) {
        if (!(
          privileged ||
          album.owner_user_id === me ||
          album.visibility === "everyone" ||
          (album.visibility === "contacts" && contacts.has(album.owner_user_id))
        )) {
          albumsAllowed = false;
          break;
        }
      }
      if (!albumsAllowed) continue;
      const photos = pagePhotos.results.filter((i) => i.post_id === postId);
      if (!photos.length) continue;
      if (
        !privileged &&
        photos.some(
          (i) => i.uploader_user_id !== me && i.visibility !== "everyone",
        )
      ) {
        let ok = true;
        for (const i of photos)
          if (
            i.uploader_user_id !== me &&
            i.visibility !== "everyone" &&
            !(
              i.visibility === "contacts" &&
              contacts.has(String(i.uploader_user_id))
            )
          ) {
            ok = false;
            break;
          }
        if (!ok) continue;
      }
      const opens = post.opens == null ? null : Number(post.opens) * 1000;
      const contentRevealed =
        privileged || (opens !== null && Date.now() >= opens);
      const identityRevealed =
        contentRevealed ||
        (post.identity_at != null &&
          Date.now() >= Number(post.identity_at) * 1000);
      const firstAlbum = albums[0] ?? null;
      groups.push({
        postId,
        postTitle: contentRevealed ? (post.title ?? null) : null,
        postText: contentRevealed ? (post.text ?? post.body ?? null) : null,
        postCreatedAt: post.created_at ?? null,
        postVisibility: visibility(post.visibility),
        effectiveVisibility: firstAlbum
          ? visibility(firstAlbum.visibility)
          : visibility(post.visibility),
        authorUserId: identityRevealed ? authorId : null,
        authorName: identityRevealed ? (post.display_name ?? authorId) : null,
        authorAvatarUrl: identityRevealed ? (post.avatar_url ?? null) : null,
        albumId: firstAlbum?.id ?? null,
        albumTitle: contentRevealed ? (firstAlbum?.title ?? null) : null,
        albumVisibility: firstAlbum ? visibility(firstAlbum.visibility) : null,
        story: null,
        photos: photos.map((row) => ({
          opens,
          identityRevealed,
          contentRevealed,
          imageId: Number(row.image_id),
          postId,
          imagePublicUrl: `/api/cloudflare/media/${Number(row.image_id)}`,
          imageMediumUrl: row.storage_path_medium
            ? `/api/cloudflare/media/${Number(row.image_id)}?size=medium`
            : null,
          imageThumbUrl: row.storage_path_thumb
            ? `/api/cloudflare/media/${Number(row.image_id)}?size=thumb`
            : null,
          photoCategory: row.photo_category ?? null,
          imageComment: contentRevealed ? (row.comment ?? null) : null,
          createdAt: row.created_at ?? null,
          guessedAge: row.guessed_age == null ? null : Number(row.guessed_age),
          realAgeYears: contentRevealed
            ? row.real_age_years == null
              ? null
              : Number(row.real_age_years)
            : null,
          awAgeYears: contentRevealed
            ? row.aw_age_image == null
              ? row.avg_guessed_age == null
                ? null
                : Number(row.avg_guessed_age)
              : Number(row.aw_age_image)
            : null,
        })),
      });
    }
    // Only posts already authorized above can contribute pending images.
    const incomplete = groups.filter(
      (g) => (g.photos as { opens: number | null }[])[0].opens == null,
    );
    if (incomplete.length && !privileged) {
      const ids = incomplete.map((g) => Number(g.postId));
      const pending = await env.DB.prepare(
        `SELECT pi.post_id,i.id FROM post_images pi
        JOIN images i ON i.id=pi.image_id JOIN user_profiles u ON u.user_id=i.uploader_user_id
        WHERE pi.post_id IN (${ids.map((_, n) => "?" + (n + 2)).join(",")})
        AND i.hidden_by_admin=0 AND i.hidden_by_suspension=0 AND u.account_status='active'
        AND i.real_age_years BETWEEN 16 AND 116 AND i.uploader_user_id<>?1
        AND NOT EXISTS(SELECT 1 FROM age_guesses g WHERE g.image_id=i.id AND g.guesser_user_id=?1)
        AND NOT EXISTS(SELECT 1 FROM blocked_users b WHERE (b.blocker_user_id=?1 AND b.blocked_user_id=i.uploader_user_id) OR (b.blocked_user_id=?1 AND b.blocker_user_id=i.uploader_user_id))
        AND (i.visibility='everyone' OR (i.visibility='contacts' AND EXISTS(
          SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=?1 AND c.user_id_b=i.uploader_user_id) OR (c.user_id_b=?1 AND c.user_id_a=i.uploader_user_id)))))
        ORDER BY pi.post_id,i.id`,
      )
        .bind(me, ...ids)
        .all<{ post_id: number; id: number }>();
      for (const group of incomplete)
        group.pendingIds = pending.results
          .filter((i) => i.post_id === group.postId)
          .map((i) => i.id);
    }
    const unread = await unreadForPage(
      env.DB,
      me,
      groups.map((g) => Number(g.postId)),
    );
    for (const g of groups) g.unreadVersion = unread.get(Number(g.postId));
    return Response.json(
      {
        groups,
        nextOffset: offset + page.length,
        hasMore: candidates.results.length > limit,
        revealDelayDays: revealDays,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError)
      return fail(cause.message, 503);
    console.error(
      JSON.stringify({
        message: "cloudflare_my_tips_failed",
        error: cause instanceof Error ? cause.message : "Unknown",
      }),
    );
    return fail("Moje tipy se nepodařilo načíst.", 500);
  }
}
