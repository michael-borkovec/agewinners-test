/**
 * File purpose
 * - Read and change post stories using the current authenticated D1 identity.
 * - Keep stories and story images visible only where their parent post is visible.
 * - Related APIs, components, or modules
 *   - lib/api/postStories.ts
 *   - app/api/cloudflare/story-media/[imageId]/route.ts
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";

const reactions = new Set(["like", "clap", "care", "love", "insight", "fun"]);
const fail = (error: string, status: number) => Response.json({ error }, { status });
const ids = (value: string | null) => [...new Set((value ?? "").split(",").map(Number).filter((id) => Number.isInteger(id) && id > 0))].slice(0, 100);
type Row = Record<string, unknown>;
type UploadImage = { storagePath?: unknown; storagePathMedium?: unknown; storagePathThumb?: unknown; altText?: unknown };

function validPath(value: unknown, userId: string) {
  const path = String(value ?? "").replace(/^\/+|\/+$/g, "");
  return path && !path.includes("..") && path.startsWith(`${userId}/stories/`) ? path : null;
}
function imageRecord(row: Row) {
  const id = Number(row.id);
  return {
    id,
    storyId: Number(row.story_id),
    publicUrl: `/api/cloudflare/story-media/${id}`,
    publicUrlMedium: row.storage_path_medium ? `/api/cloudflare/story-media/${id}?size=medium` : null,
    publicUrlThumb: row.storage_path_thumb ? `/api/cloudflare/story-media/${id}?size=thumb` : null,
    sortOrder: Number(row.sort_order ?? 0),
    altText: row.alt_text == null ? null : String(row.alt_text),
  };
}
function allowedPostWhere() {
  return "(post.author_user_id=? OR viewer.super_user=1 OR viewer.role IN ('moderator','admin') OR post.visibility='everyone' OR (post.visibility='contacts' AND EXISTS (SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=? AND c.user_id_b=post.author_user_id) OR (c.user_id_b=? AND c.user_id_a=post.author_user_id)))))";
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const postIds = ids(new URL(request.url).searchParams.get("postIds"));
    if (!postIds.length) return Response.json({ stories: {} });
    const marks = postIds.map(() => "?").join(",");
    const stories = await env.DB.prepare(`SELECT story.id,story.post_id,story.author_user_id,story.body,story.created_at,story.updated_at
      FROM post_stories story JOIN posts post ON post.id=story.post_id JOIN user_profiles viewer ON viewer.user_id=? AND viewer.account_status='active'
      WHERE story.post_id IN (${marks}) AND story.hidden_by_moderation=0 AND story.hidden_by_suspension=0 AND COALESCE(post.hidden_by_suspension,0)=0 AND ${allowedPostWhere()}`)
      .bind(session.user.id, ...postIds, session.user.id, session.user.id, session.user.id).all<Row>();
    const storyIds = stories.results.map((row) => Number(row.id)).filter(Number.isSafeInteger);
    if (!storyIds.length) return Response.json({ stories: {} });
    const storyMarks = storyIds.map(() => "?").join(",");
    const [images, likes, mine] = await Promise.all([
      env.DB.prepare(`SELECT id,story_id,storage_path_medium,storage_path_thumb,sort_order,alt_text FROM post_story_images WHERE story_id IN (${storyMarks}) AND hidden_by_moderation=0 AND hidden_by_suspension=0 ORDER BY sort_order ASC,id ASC`).bind(...storyIds).all<Row>(),
      env.DB.prepare(`SELECT story_id,reaction FROM post_story_likes WHERE story_id IN (${storyMarks})`).bind(...storyIds).all<Row>(),
      env.DB.prepare(`SELECT story_id,reaction FROM post_story_likes WHERE user_id=? AND story_id IN (${storyMarks})`).bind(session.user.id, ...storyIds).all<Row>(),
    ]);
    const imagesByStory: Record<string, ReturnType<typeof imageRecord>[]> = {};
    for (const row of images.results) (imagesByStory[String(row.story_id)] ??= []).push(imageRecord(row));
    const totals: Record<string, number> = {};
    const my: Record<string, string> = {};
    for (const row of likes.results) totals[String(row.story_id)] = (totals[String(row.story_id)] ?? 0) + 1;
    for (const row of mine.results) my[String(row.story_id)] = String(row.reaction);
    const out: Record<string, unknown> = {};
    for (const row of stories.results) out[String(row.post_id)] = { id: Number(row.id), postId: Number(row.post_id), authorUserId: String(row.author_user_id), body: String(row.body ?? ""), createdAt: row.created_at ?? null, updatedAt: row.updated_at ?? null, images: imagesByStory[String(row.id)] ?? [], likesCount: totals[String(row.id)] ?? 0, myReaction: my[String(row.id)] ?? null };
    return Response.json({ stories: out });
  } catch (error) {
    return fail(error instanceof CloudflareAuthUnavailableError ? error.message : "Příběhy se nepodařilo načíst.", error instanceof CloudflareAuthUnavailableError ? 503 : 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const body = await request.json() as { postId?: unknown; body?: unknown; images?: unknown };
    const postId = Number(body.postId);
    const storyBody = typeof body.body === "string" ? body.body.trim() : "";
    const uploadImages = Array.isArray(body.images) ? body.images.slice(0, 6) as UploadImage[] : [];
    if (!Number.isInteger(postId) || postId <= 0 || (!storyBody && uploadImages.length === 0) || storyBody.length > 3000) return fail("Údaje příběhu nejsou platné.", 400);
    const images = uploadImages.map((image, index) => ({
      storagePath: validPath(image.storagePath, session.user.id),
      storagePathMedium: image.storagePathMedium == null ? null : validPath(image.storagePathMedium, session.user.id),
      storagePathThumb: image.storagePathThumb == null ? null : validPath(image.storagePathThumb, session.user.id),
      altText: typeof image.altText === "string" ? image.altText.trim().slice(0, 300) || null : null,
      sortOrder: index,
    }));
    if (images.some((image) => !image.storagePath || (image.storagePathMedium === null) !== (uploadImages[image.sortOrder].storagePathMedium == null) || (image.storagePathThumb === null) !== (uploadImages[image.sortOrder].storagePathThumb == null))) return fail("Obrázek příběhu není platný.", 400);
    const post = await env.DB.prepare("SELECT id FROM posts WHERE id=? AND author_user_id=?").bind(postId, session.user.id).first();
    if (!post) return fail("Příběh lze přidat jen k vlastnímu příspěvku.", 403);
    const story = await env.DB.prepare("INSERT INTO post_stories(post_id,author_user_id,body) VALUES(?,?,?) ON CONFLICT(post_id) DO UPDATE SET body=excluded.body,updated_at=CURRENT_TIMESTAMP RETURNING id").bind(postId, session.user.id, storyBody).first<{ id: number }>();
    if (!story) throw new Error("Story was not returned.");
    if (images.length) await env.DB.batch(images.map((image) => env.DB.prepare("INSERT INTO post_story_images(story_id,uploader_user_id,storage_path,public_url,storage_path_medium,public_url_medium,storage_path_thumb,public_url_thumb,sort_order,alt_text) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(story.id, session.user.id, image.storagePath, "private", image.storagePathMedium, image.storagePathMedium ? "private" : null, image.storagePathThumb, image.storagePathThumb ? "private" : null, image.sortOrder, image.altText)));
    return Response.json({ storyId: story.id }, { status: 201 });
  } catch (error) {
    return fail(error instanceof CloudflareAuthUnavailableError ? error.message : "Příběh se nepodařilo uložit.", error instanceof CloudflareAuthUnavailableError ? 503 : 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const body = await request.json() as { storyId?: unknown; reaction?: unknown };
    const id = Number(body.storyId);
    const reaction = String(body.reaction ?? "");
    if (!Number.isInteger(id) || id <= 0 || !reactions.has(reaction)) return fail("Reakce není platná.", 400);
    const story = await env.DB.prepare(`SELECT story.id FROM post_stories story JOIN posts post ON post.id=story.post_id JOIN user_profiles viewer ON viewer.user_id=? AND viewer.account_status='active' WHERE story.id=? AND story.hidden_by_moderation=0 AND story.hidden_by_suspension=0 AND COALESCE(post.hidden_by_suspension,0)=0 AND ${allowedPostWhere()}`).bind(session.user.id, id, session.user.id, session.user.id, session.user.id).first();
    if (!story) return fail("Příběh není dostupný.", 404);
    const prior = await env.DB.prepare("SELECT reaction FROM post_story_likes WHERE story_id=? AND user_id=?").bind(id, session.user.id).first<{ reaction: string }>();
    if (prior?.reaction === reaction) { await env.DB.prepare("DELETE FROM post_story_likes WHERE story_id=? AND user_id=?").bind(id, session.user.id).run(); return Response.json({ reaction: null }); }
    await env.DB.prepare("INSERT INTO post_story_likes(story_id,user_id,reaction) VALUES(?,?,?) ON CONFLICT(story_id,user_id) DO UPDATE SET reaction=excluded.reaction").bind(id, session.user.id, reaction).run();
    return Response.json({ reaction });
  } catch (error) {
    return fail(error instanceof CloudflareAuthUnavailableError ? error.message : "Reakci se nepodařilo uložit.", error instanceof CloudflareAuthUnavailableError ? 503 : 500);
  }
}
