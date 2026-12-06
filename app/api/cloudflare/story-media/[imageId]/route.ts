/**
 * File purpose
 * - Serve a private R2 story image only after checking its story and post visibility in D1.
 * - Related APIs, components, or modules
 *   - app/api/cloudflare/stories/route.ts
 *   - lib/api/postStories.ts
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";

function fail(error: string, status: number) { return Response.json({ error }, { status }); }

export async function GET(request: Request, context: { params: Promise<{ imageId: string }> }) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const imageId = Number((await context.params).imageId);
    if (!Number.isSafeInteger(imageId) || imageId < 1) return fail("Obrázek příběhu není platný.", 400);
    const size = new URL(request.url).searchParams.get("size");
    const row = await env.DB.prepare(`SELECT image.storage_path,image.storage_path_medium,image.storage_path_thumb
      FROM post_story_images image JOIN post_stories story ON story.id=image.story_id JOIN posts post ON post.id=story.post_id
      JOIN user_profiles viewer ON viewer.user_id=? AND viewer.account_status='active'
      WHERE image.id=? AND image.hidden_by_moderation=0 AND image.hidden_by_suspension=0 AND story.hidden_by_moderation=0 AND story.hidden_by_suspension=0 AND COALESCE(post.hidden_by_suspension,0)=0
      AND (post.author_user_id=? OR viewer.super_user=1 OR viewer.role IN ('moderator','admin') OR post.visibility='everyone' OR (post.visibility='contacts' AND EXISTS (SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=? AND c.user_id_b=post.author_user_id) OR (c.user_id_b=? AND c.user_id_a=post.author_user_id))))) LIMIT 1`)
      .bind(session.user.id, imageId, session.user.id, session.user.id, session.user.id).first<{ storage_path: string; storage_path_medium: string | null; storage_path_thumb: string | null }>();
    if (!row) return fail("Obrázek příběhu není dostupný.", 404);
    const path = size === "thumb" ? row.storage_path_thumb : size === "medium" ? row.storage_path_medium : row.storage_path;
    if (!path) return fail("Varianta obrázku není dostupná.", 404);
    const object = await env.PHOTOS.get(`post-images/${path}`);
    if (!object) return fail("Soubor obrázku nebyl nalezen.", 404);
    return new Response(object.body, { headers: { "Content-Type": object.httpMetadata?.contentType ?? "image/jpeg", "Cache-Control": "private, max-age=3600" } });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return fail(error.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_story_media_read_failed", error: error instanceof Error ? error.message : "Unknown error" }));
    return fail("Obrázek příběhu se nepodařilo načíst.", 500);
  }
}
