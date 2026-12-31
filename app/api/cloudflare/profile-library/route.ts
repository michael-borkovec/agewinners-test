/**
 * Private D1 library views for the signed-in user's own photos, albums, posts and tips.
 * The user identity is derived only from the Better Auth session.
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const url = new URL(request.url);
    const action = url.searchParams.get("action");
    const userId = session.user.id;
    const active = await env.DB.prepare("SELECT 1 FROM user_profiles WHERE user_id=? AND account_status='active' LIMIT 1").bind(userId).first();
    if (!active) return fail("Účet není aktivní.", 403);

    if (action === "photos") {
      const rows = await env.DB.prepare(`SELECT i.id,i.taken_at,i.guesses_count,i.aw_age_image,COUNT(DISTINCT pi.post_id) posted_count,MAX(p.created_at) last_posted_at FROM images i LEFT JOIN post_images pi ON pi.image_id=i.id LEFT JOIN posts p ON p.id=pi.post_id WHERE i.uploader_user_id=? AND COALESCE(i.hidden_by_admin,0)=0 GROUP BY i.id ORDER BY i.id DESC LIMIT 500`).bind(userId).all<Record<string, unknown>>();
      return Response.json({ rows: rows.results.map((row) => ({ ...row, public_url: `/api/cloudflare/media/${Number(row.id)}` })) });
    }

    if (action === "albums") {
      const rows = await env.DB.prepare(`SELECT a.id,a.title,a.description,a.aw_age,a.created_at,COUNT(DISTINCT pi.image_id) photos_count,COALESCE(SUM(i.guesses_count),0) tips_total,AVG(i.aw_age_image) aw_age_computed,MAX(p.created_at) last_posted_at,COUNT(DISTINCT pa.post_id) posted_count,(SELECT image.id FROM post_albums first_pa JOIN post_images first_pi ON first_pi.post_id=first_pa.post_id JOIN images image ON image.id=first_pi.image_id WHERE first_pa.album_id=a.id AND COALESCE(image.hidden_by_admin,0)=0 ORDER BY first_pa.sort_order,first_pi.sort_order,image.id LIMIT 1) cover_image_id FROM albums a LEFT JOIN post_albums pa ON pa.album_id=a.id LEFT JOIN posts p ON p.id=pa.post_id LEFT JOIN post_images pi ON pi.post_id=p.id LEFT JOIN images i ON i.id=pi.image_id AND COALESCE(i.hidden_by_admin,0)=0 WHERE a.owner_user_id=? GROUP BY a.id ORDER BY a.created_at DESC LIMIT 500`).bind(userId).all<Record<string, unknown>>();
      return Response.json({ rows: rows.results.map((row) => ({ ...row, cover_url: row.cover_image_id ? `/api/cloudflare/media/${Number(row.cover_image_id)}` : null })) });
    }

    if (action === "posts") {
      const rows = await env.DB.prepare(`SELECT p.id,p.title,p.text,p.created_at,COUNT(pi.image_id) photos_count,(SELECT image.id FROM post_images first_pi JOIN images image ON image.id=first_pi.image_id WHERE first_pi.post_id=p.id AND COALESCE(image.hidden_by_admin,0)=0 ORDER BY first_pi.sort_order,image.id LIMIT 1) cover_image_id FROM posts p LEFT JOIN post_images pi ON pi.post_id=p.id WHERE p.author_user_id=? AND COALESCE(p.hidden_by_suspension,0)=0 GROUP BY p.id ORDER BY p.created_at DESC LIMIT 500`).bind(userId).all<Record<string, unknown>>();
      return Response.json({ rows: rows.results.map((row) => ({ ...row, cover_url: row.cover_image_id ? `/api/cloudflare/media/${Number(row.cover_image_id)}` : null })) });
    }

    if (action === "guesses") {
      // The tip list is not a disclosure check. Leave capture dates and results to the authorized detail.
      const rows = await env.DB.prepare(`SELECT g.id,g.image_id,g.guessed_age,g.created_at,CASE WHEN i.storage_path LIKE 'inspiration/%' THEN 1 ELSE 0 END article_tip FROM age_guesses g JOIN images i ON i.id=g.image_id WHERE g.guesser_user_id=? ORDER BY g.created_at DESC,g.id DESC LIMIT 500`).bind(userId).all<Record<string, unknown>>();
      return Response.json({ rows: rows.results.map((row) => ({
        ...row,
        image_public_url: row.article_tip ? null : `/api/cloudflare/media/${Number(row.image_id)}`,
      })) });
    }

    // This view is deliberately limited to the signed-in owner's paths.  It is
    // used only by the local, one-time R2 migration script; it never exposes a
    // URL belonging to another user.
    if (action === "media-manifest") {
      const rows = await env.DB.prepare(`SELECT storage_path,public_url,storage_path_medium,public_url_medium,storage_path_thumb,public_url_thumb
        FROM images WHERE uploader_user_id=? AND COALESCE(hidden_by_admin,0)=0`).bind(userId).all<Record<string, unknown>>();
      const media = rows.results.flatMap((row) => [
        [row.storage_path, row.public_url],
        [row.storage_path_medium, row.public_url_medium],
        [row.storage_path_thumb, row.public_url_thumb],
      ]).flatMap(([path, sourceUrl]) => typeof path === "string" && typeof sourceUrl === "string" && path.startsWith(`${userId}/`)
        ? [{ bucket: "post-images", path, sourceUrl }]
        : []);
      const avatar = await env.DB.prepare("SELECT avatar_url FROM user_profiles WHERE user_id=?").bind(userId).first<{ avatar_url: string | null }>();
      const avatarUrl = avatar?.avatar_url ?? null;
      const avatarPrefix = "/media/post-images/";
      if (avatarUrl && avatarUrl.includes(avatarPrefix)) {
        const path = avatarUrl.slice(avatarUrl.indexOf(avatarPrefix) + avatarPrefix.length);
        if (path.startsWith(`${userId}/`)) media.push({ bucket: "post-images", path, sourceUrl: avatarUrl });
      }
      const unique = [...new Map(media.map((item) => [`${item.bucket}/${item.path}`, item])).values()];
      return Response.json({ media: unique });
    }

    const resourceId = Number(url.searchParams.get("id"));
    if ([ "album-detail", "album-photos", "post-detail", "post-photos", "photo-stats" ].includes(action ?? "") && (!Number.isInteger(resourceId) || resourceId <= 0)) {
      return fail("ID položky není platné.", 400);
    }

    if (action === "album-detail") {
      const album = await env.DB.prepare(`SELECT a.id,a.title,a.description,a.aw_age,a.created_at,
        COUNT(DISTINCT pi.image_id) photos_count,COALESCE(SUM(i.guesses_count),0) tips_total,AVG(i.aw_age_image) aw_age_computed,
        (SELECT image.id FROM post_albums pa JOIN post_images pi2 ON pi2.post_id=pa.post_id JOIN images image ON image.id=pi2.image_id
         WHERE pa.album_id=a.id AND COALESCE(image.hidden_by_admin,0)=0 ORDER BY pa.sort_order,pi2.sort_order,image.id LIMIT 1) cover_image_id
        FROM albums a LEFT JOIN post_albums pa ON pa.album_id=a.id LEFT JOIN post_images pi ON pi.post_id=pa.post_id
        LEFT JOIN images i ON i.id=pi.image_id AND COALESCE(i.hidden_by_admin,0)=0
        WHERE a.id=? AND a.owner_user_id=? GROUP BY a.id LIMIT 1`).bind(resourceId, userId).first<Record<string, unknown>>();
      if (!album) return fail("Album nebylo nalezeno.", 404);
      return Response.json({ ...album, cover_url: album.cover_image_id ? `/api/cloudflare/media/${Number(album.cover_image_id)}` : null });
    }

    if (action === "album-photos") {
      const album = await env.DB.prepare("SELECT id,title,description,aw_age,created_at FROM albums WHERE id=? AND owner_user_id=? LIMIT 1").bind(resourceId, userId).first<Record<string, unknown>>();
      if (!album) return fail("Album nebylo nalezeno.", 404);
      const rows = await env.DB.prepare(`SELECT i.id,i.taken_at,i.guesses_count,i.aw_age_image,
        COUNT(DISTINCT all_pi.post_id) posted_count,MAX(all_posts.created_at) last_posted_at
        FROM post_albums pa JOIN post_images selected_pi ON selected_pi.post_id=pa.post_id JOIN images i ON i.id=selected_pi.image_id
        LEFT JOIN post_images all_pi ON all_pi.image_id=i.id LEFT JOIN posts all_posts ON all_posts.id=all_pi.post_id
        WHERE pa.album_id=? AND i.uploader_user_id=? AND COALESCE(i.hidden_by_admin,0)=0
        GROUP BY i.id ORDER BY pa.sort_order,selected_pi.sort_order,i.id`).bind(resourceId, userId).all<Record<string, unknown>>();
      return Response.json({ album, photos: rows.results.map((row) => ({ ...row, public_url: `/api/cloudflare/media/${Number(row.id)}` })) });
    }

    if (action === "post-detail") {
      const post = await env.DB.prepare(`SELECT p.id,p.title,p.text,p.created_at,COUNT(pi.image_id) photos_count,
        (SELECT image.id FROM post_images pi2 JOIN images image ON image.id=pi2.image_id
         WHERE pi2.post_id=p.id AND COALESCE(image.hidden_by_admin,0)=0 ORDER BY pi2.sort_order,image.id LIMIT 1) cover_image_id
        FROM posts p LEFT JOIN post_images pi ON pi.post_id=p.id WHERE p.id=? AND p.author_user_id=?
        AND COALESCE(p.hidden_by_suspension,0)=0 GROUP BY p.id LIMIT 1`).bind(resourceId, userId).first<Record<string, unknown>>();
      if (!post) return fail("Post nebyl nalezen.", 404);
      return Response.json({ ...post, cover_url: post.cover_image_id ? `/api/cloudflare/media/${Number(post.cover_image_id)}` : null });
    }

    if (action === "post-photos") {
      const post = await env.DB.prepare("SELECT id,created_at,text,author_user_id,title FROM posts WHERE id=? AND author_user_id=? AND COALESCE(hidden_by_suspension,0)=0 LIMIT 1").bind(resourceId, userId).first<Record<string, unknown>>();
      if (!post) return fail("Post nebyl nalezen.", 404);
      const rows = await env.DB.prepare(`SELECT i.id,i.taken_at,i.guesses_count,i.aw_age_image,
        COUNT(DISTINCT all_pi.post_id) posted_count,MAX(all_posts.created_at) last_posted_at
        FROM post_images selected_pi JOIN images i ON i.id=selected_pi.image_id
        LEFT JOIN post_images all_pi ON all_pi.image_id=i.id LEFT JOIN posts all_posts ON all_posts.id=all_pi.post_id
        WHERE selected_pi.post_id=? AND i.uploader_user_id=? AND COALESCE(i.hidden_by_admin,0)=0
        GROUP BY i.id ORDER BY selected_pi.sort_order,i.id`).bind(resourceId, userId).all<Record<string, unknown>>();
      return Response.json({ post, photos: rows.results.map((row) => ({ ...row, public_url: `/api/cloudflare/media/${Number(row.id)}` })) });
    }

    if (action === "photo-stats") {
      const image = await env.DB.prepare(`SELECT id,real_age_years,avg_guessed_age,aw_age_image,guesses_count
        FROM images WHERE id=? AND uploader_user_id=? AND COALESCE(hidden_by_admin,0)=0 LIMIT 1`).bind(resourceId, userId).first<Record<string, unknown>>();
      if (!image) return fail("Fotka nebyla nalezena.", 404);
      const guesses = await env.DB.prepare(`SELECT g.id,g.guessed_age,g.created_at,g.is_anonymous,g.guesser_user_id,g.weight_at_guess,
        CASE WHEN g.is_anonymous=1 THEN NULL ELSE p.display_name END guesser_name
        FROM age_guesses g LEFT JOIN user_profiles p ON p.user_id=g.guesser_user_id
        WHERE g.image_id=? ORDER BY g.created_at DESC,g.id DESC LIMIT 1000`).bind(resourceId).all<Record<string, unknown>>();
      return Response.json({
        image: { ...image, public_url: `/api/cloudflare/media/${resourceId}` },
        guesses: guesses.results.map((row) => ({ ...row, is_anonymous: Number(row.is_anonymous) === 1, guesser_name: row.guesser_name ?? "Uživatel" })),
      });
    }

    return fail("Pohled knihovny není platný.", 400);
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return fail(error.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_profile_library_failed", error: error instanceof Error ? error.message : "Unknown error" }));
    return fail("Knihovnu profilu se nepodařilo načíst.", 500);
  }
}
