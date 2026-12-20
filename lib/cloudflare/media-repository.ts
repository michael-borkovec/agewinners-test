/** Serve R2 images using the same active-viewer and media-visibility checks. */
function fail(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function serveCloudflarePhoto(
  database: D1Database, photos: R2Bucket, viewerId: string, imageId: number,
  size: string | null, allowPrivileged = true,
) {
  const row = await database.prepare(`SELECT image.uploader_user_id, image.storage_path, image.storage_path_medium, image.storage_path_thumb,
    CASE WHEN viewer.super_user = 1 OR viewer.role IN ('moderator','admin') THEN 1 ELSE 0 END AS privileged
    FROM images image JOIN user_profiles viewer ON viewer.user_id = ? AND viewer.account_status = 'active'
    WHERE image.id = ? AND COALESCE(image.hidden_by_suspension,0)=0 AND COALESCE(image.hidden_by_admin,0)=0`).bind(viewerId, imageId).first<{ uploader_user_id: string; storage_path: string; storage_path_medium: string | null; storage_path_thumb: string | null; privileged: number }>();
  if (!row) return fail("Fotka nebyla nalezena.", 404);
  let allowed = row.uploader_user_id === viewerId || (allowPrivileged && row.privileged === 1);
  if (!allowed) {
    const access = await database.prepare(`SELECT 1 FROM post_images pi JOIN posts post ON post.id=pi.post_id JOIN images image ON image.id=pi.image_id
      WHERE pi.image_id=? AND post.author_user_id<>? AND COALESCE(post.hidden_by_suspension,0)=0
      AND (image.visibility='everyone' OR (image.visibility='contacts' AND EXISTS (SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=? AND c.user_id_b=image.uploader_user_id) OR (c.user_id_b=? AND c.user_id_a=image.uploader_user_id)))))
      AND (post.visibility='everyone' OR (post.visibility='contacts' AND EXISTS (SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=? AND c.user_id_b=post.author_user_id) OR (c.user_id_b=? AND c.user_id_a=post.author_user_id)))))
      AND NOT EXISTS (SELECT 1 FROM post_albums pa JOIN albums a ON a.id=pa.album_id WHERE pa.post_id=post.id AND NOT (a.visibility='everyone' OR (a.visibility='contacts' AND EXISTS (SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=? AND c.user_id_b=a.owner_user_id) OR (c.user_id_b=? AND c.user_id_a=a.owner_user_id)))))) LIMIT 1`).bind(imageId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId, viewerId).first();
    allowed = Boolean(access);
  }
  if (!allowed) return fail("Fotka není dostupná.", 403);
  if(row.storage_path.startsWith("inspiration/")){
    const bytes=await database.prepare("SELECT photo FROM inspiration_media WHERE image_id=?").bind(imageId).first<ArrayBuffer | number[]>("photo")
    return bytes?new Response(Array.isArray(bytes) ? Uint8Array.from(bytes) : bytes,{headers:{"Content-Type":"image/jpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}}):fail("Fotka není dostupná.",404)
  }
  const candidates = size === "thumb"
    ? [row.storage_path_thumb, row.storage_path_medium, row.storage_path]
    : size === "medium"
      ? [row.storage_path_medium, row.storage_path]
      : [row.storage_path];

  for (const path of new Set(candidates)) {
    if (!path) continue;
    const object = await photos.get(`post-images/${path}`);
    if (object) return new Response(object.body, {
      headers: {
        "Content-Type": object.httpMetadata?.contentType ?? "image/jpeg",
        "Cache-Control": allowPrivileged ? "private, max-age=3600" : "private, no-store",
      },
    });
  }
  return fail("Soubor fotografie nebyl nalezen.", 404);
}
