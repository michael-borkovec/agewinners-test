/** Serve a private R2 image only after the Worker rechecks its current D1 visibility. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
function fail(message: string, status: number) { return Response.json({ error: message }, { status }); }

export async function GET(request: Request, context: { params: Promise<{ imageId: string }> }) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const imageId = Number((await context.params).imageId);
    if (!Number.isSafeInteger(imageId) || imageId < 1) return fail("Fotka není platná.", 400);
    const size = new URL(request.url).searchParams.get("size");
    const row = await env.DB.prepare(`SELECT image.uploader_user_id, image.storage_path, image.storage_path_medium, image.storage_path_thumb,
      CASE WHEN viewer.super_user = 1 OR viewer.role IN ('moderator','admin') THEN 1 ELSE 0 END AS privileged
      FROM images image JOIN user_profiles viewer ON viewer.user_id = ? AND viewer.account_status = 'active'
      WHERE image.id = ? AND COALESCE(image.hidden_by_suspension,0)=0 AND COALESCE(image.hidden_by_admin,0)=0`).bind(session.user.id, imageId).first<{ uploader_user_id: string; storage_path: string; storage_path_medium: string | null; storage_path_thumb: string | null; privileged: number }>();
    if (!row) return fail("Fotka nebyla nalezena.", 404);
    let allowed = row.uploader_user_id === session.user.id || row.privileged === 1;
    if (!allowed) {
      const access = await env.DB.prepare(`SELECT 1 FROM post_images pi JOIN posts post ON post.id=pi.post_id JOIN images image ON image.id=pi.image_id
        WHERE pi.image_id=? AND post.author_user_id<>? AND COALESCE(post.hidden_by_suspension,0)=0
        AND (image.visibility='everyone' OR (image.visibility='contacts' AND EXISTS (SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=? AND c.user_id_b=image.uploader_user_id) OR (c.user_id_b=? AND c.user_id_a=image.uploader_user_id)))))
        AND (post.visibility='everyone' OR (post.visibility='contacts' AND EXISTS (SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=? AND c.user_id_b=post.author_user_id) OR (c.user_id_b=? AND c.user_id_a=post.author_user_id)))))
        AND NOT EXISTS (SELECT 1 FROM post_albums pa JOIN albums a ON a.id=pa.album_id WHERE pa.post_id=post.id AND NOT (a.visibility='everyone' OR (a.visibility='contacts' AND EXISTS (SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=? AND c.user_id_b=a.owner_user_id) OR (c.user_id_b=? AND c.user_id_a=a.owner_user_id)))))) LIMIT 1`).bind(imageId, session.user.id, session.user.id, session.user.id, session.user.id, session.user.id, session.user.id, session.user.id).first();
      allowed = Boolean(access);
    }
    if (!allowed) return fail("Fotka není dostupná.", 403);
    const path = size === "thumb" ? row.storage_path_thumb : size === "medium" ? row.storage_path_medium : row.storage_path;
    if (!path) return fail("Varianta fotografie nebyla nalezena.", 404);
    const object = await env.PHOTOS.get(`post-images/${path}`);
    if (!object) return fail("Soubor fotografie nebyl nalezen.", 404);
    return new Response(object.body, { headers: { "Content-Type": object.httpMetadata?.contentType ?? "image/jpeg", "Cache-Control": "private, max-age=3600" } });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_media_read_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Fotku se nepodařilo načíst.", 500);
  }
}
