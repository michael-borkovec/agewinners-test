/** Create an authenticated owner's image record and its immutable upload metadata in D1. */
import { PHOTO_CAPTION_MAX_LENGTH } from "@/lib/image/photo-caption";
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
const MIN_AGE = 16;
const MAX_AGE = 116;

function fail(message: string, status: number) { return Response.json({ error: message }, { status }); }
function dateAge(dob: string, taken: string) {
  const birth = new Date(`${dob}T00:00:00Z`); const photo = new Date(`${taken}T00:00:00Z`);
  if (Number.isNaN(birth.getTime()) || Number.isNaN(photo.getTime())) return null;
  let age = photo.getUTCFullYear() - birth.getUTCFullYear();
  if (photo.getUTCMonth() < birth.getUTCMonth() || (photo.getUTCMonth() === birth.getUTCMonth() && photo.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

function asPositiveInt(value: string | null) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function asTags(value: unknown) {
  return Array.isArray(value)
    ? value.filter((tag): tag is string => typeof tag === "string" && /^[a-z0-9_-]{1,40}$/.test(tag)).slice(0, 12)
    : [];
}

function asDirections(value: unknown) {
  return Array.isArray(value)
    ? value.filter((direction): direction is string => typeof direction === "string" && /^[a-z0-9_-]{1,40}$/.test(direction)).slice(0, 12)
    : [];
}

async function findOwnedImage(userId: string, imageId: number) {
  return env.DB.prepare("SELECT * FROM images WHERE id = ? AND uploader_user_id = ?").bind(imageId, userId).first<Record<string, unknown>>();
}

async function imagePayload(imageId: number, image: Record<string, unknown>) {
  const [tags, directions] = await Promise.all([
    env.DB.prepare("SELECT tag FROM image_tags WHERE image_id = ? ORDER BY tag").bind(imageId).all<{ tag: string }>(),
    env.DB.prepare("SELECT direction_key FROM image_aw_directions WHERE image_id = ? ORDER BY direction_key").bind(imageId).all<{ direction_key: string }>(),
  ]);
  return {
    ...image,
    // D1 returns 0/1. Editors expect a boolean, just like the create response.
    include_in_global_aw: image.include_in_global_aw == null
      ? null
      : Boolean(image.include_in_global_aw),
    tags: tags.results.map((row) => row.tag),
    aw_directions: directions.results.map((row) => row.direction_key),
  };
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const imageId = asPositiveInt(new URL(request.url).searchParams.get("imageId"));
    if (!imageId) return fail("Fotka není platná.", 400);
    const image = await findOwnedImage(session.user.id, imageId);
    if (!image) return fail("Fotka nebyla nalezena.", 404);
    return Response.json({ image: await imagePayload(imageId, image) });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    return fail("Fotku se nepodařilo načíst.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const body = await request.json() as Record<string, unknown>;
    const takenAt = typeof body.takenAt === "string" ? body.takenAt : "";
    const paths = [body.storagePath, body.storagePathMedium, body.storagePathThumb].map((value) => typeof value === "string" ? value : "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(takenAt) || paths.some((path) => !path.startsWith(`${session.user.id}/`) || path.includes(".."))) return fail("Údaje fotografie nejsou platné.", 400);
    const profile = await env.DB.prepare("SELECT date_of_birth FROM user_profiles WHERE user_id = ? AND account_status = 'active'").bind(session.user.id).first<{ date_of_birth: string | null }>();
    const age = profile?.date_of_birth ? dateAge(profile.date_of_birth, takenAt) : null;
    if (age === null || age < MIN_AGE || age > MAX_AGE) return fail("Fotografii lze přidat jen pro věk 16 až 116 let.", 400);
    const tags = asTags(body.tags);
    const directions = asDirections(body.awDirections);
    const category = typeof body.photoCategory === "string" && /^[a-z0-9_-]{1,40}$/.test(body.photoCategory) ? body.photoCategory : "bezna";
    const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, PHOTO_CAPTION_MAX_LENGTH) : null;
    const inserted = await env.DB.prepare(`INSERT INTO images (uploader_user_id, storage_path, storage_path_medium, storage_path_thumb, public_url, public_url_medium, public_url_thumb, taken_at, real_age_years, photo_category, include_in_global_aw, comment) VALUES (?, ?, ?, ?, '', '', '', ?, ?, ?, ?, ?) RETURNING id`).bind(session.user.id, paths[0], paths[1], paths[2], takenAt, age, category, body.includeInGlobalAw === true ? 1 : 0, comment).first<{ id: number }>();
    if (!inserted) return fail("Fotku se nepodařilo uložit.", 500);
    const base = `/api/cloudflare/media/${inserted.id}`;
    await env.DB.batch([
      env.DB.prepare("UPDATE images SET public_url = ?, public_url_medium = ?, public_url_thumb = ? WHERE id = ?").bind(base, `${base}?size=medium`, `${base}?size=thumb`, inserted.id),
      ...tags.map((tag) => env.DB.prepare("INSERT OR IGNORE INTO image_tags (image_id, tag) VALUES (?, ?)").bind(inserted.id, tag)),
      ...directions.map((direction) => env.DB.prepare("INSERT OR IGNORE INTO image_aw_directions (image_id, direction_key) VALUES (?, ?)").bind(inserted.id, direction)),
    ]);
    return Response.json({ image: { id: inserted.id, publicUrl: base, publicUrlMedium: `${base}?size=medium`, publicUrlThumb: `${base}?size=thumb`, taken_at: takenAt, photo_category: category, include_in_global_aw: body.includeInGlobalAw === true, comment, real_age_years: age } }, { status: 201 });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    if (cause instanceof SyntaxError) return fail("Požadavek nemá platný formát.", 400);
    console.error(JSON.stringify({ message: "cloudflare_image_create_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Fotku se nepodařilo uložit.", 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const body = await request.json() as Record<string, unknown>;
    const imageId = typeof body.imageId === "number" && Number.isInteger(body.imageId) && body.imageId > 0 ? body.imageId : null;
    if (!imageId) return fail("Fotka není platná.", 400);
    const current = await findOwnedImage(session.user.id, imageId);
    if (!current) return fail("Fotka nebyla nalezena.", 404);

    if (body.action === "file") {
      const paths = [body.storagePath, body.storagePathMedium, body.storagePathThumb].map((value) => typeof value === "string" ? value : "");
      if (paths.some((path) => !path.startsWith(`${session.user.id}/`) || path.includes(".."))) return fail("Údaje fotografie nejsou platné.", 400);
      const base = `/api/cloudflare/media/${imageId}`;
      await env.DB.prepare("UPDATE images SET storage_path = ?, storage_path_medium = ?, storage_path_thumb = ?, public_url = ?, public_url_medium = ?, public_url_thumb = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND uploader_user_id = ?")
        .bind(paths[0], paths[1], paths[2], base, `${base}?size=medium`, `${base}?size=thumb`, imageId, session.user.id).run();
    } else if (body.action === "metadata") {
      const takenAt = typeof body.takenAt === "string" ? body.takenAt : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(takenAt)) return fail("Datum pořízení není platné.", 400);
      const profile = await env.DB.prepare("SELECT date_of_birth FROM user_profiles WHERE user_id = ? AND account_status = 'active'").bind(session.user.id).first<{ date_of_birth: string | null }>();
      const age = profile?.date_of_birth ? dateAge(profile.date_of_birth, takenAt) : null;
      if (age === null || age < MIN_AGE || age > MAX_AGE) return fail("Fotografii lze upravit jen pro věk 16 až 116 let.", 400);
      const tags = asTags(body.tags);
      const directions = asDirections(body.awDirections);
      const category = typeof body.photoCategory === "string" && /^[a-z0-9_-]{1,40}$/.test(body.photoCategory) ? body.photoCategory : "bezna";
      const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, PHOTO_CAPTION_MAX_LENGTH) : null;
      await env.DB.batch([
        env.DB.prepare("UPDATE images SET taken_at = ?, real_age_years = ?, photo_category = ?, include_in_global_aw = ?, comment = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND uploader_user_id = ?")
          .bind(takenAt, age, category, body.includeInGlobalAw === true ? 1 : 0, comment, imageId, session.user.id),
        env.DB.prepare("DELETE FROM image_tags WHERE image_id = ?").bind(imageId),
        env.DB.prepare("DELETE FROM image_aw_directions WHERE image_id = ?").bind(imageId),
        ...tags.map((tag) => env.DB.prepare("INSERT INTO image_tags (image_id, tag) VALUES (?, ?)").bind(imageId, tag)),
        ...directions.map((direction) => env.DB.prepare("INSERT INTO image_aw_directions (image_id, direction_key) VALUES (?, ?)").bind(imageId, direction)),
      ]);
    } else {
      return fail("Typ úpravy není platný.", 400);
    }
    const updated = await findOwnedImage(session.user.id, imageId);
    if (!updated) return fail("Fotka nebyla nalezena.", 404);
    return Response.json({ image: await imagePayload(imageId, updated) });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    if (cause instanceof SyntaxError) return fail("Požadavek nemá platný formát.", 400);
    console.error(JSON.stringify({ message: "cloudflare_image_update_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Fotku se nepodařilo uložit.", 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const body = await request.json() as { imageId?: unknown };
    const imageId = typeof body.imageId === "number" && Number.isInteger(body.imageId) && body.imageId > 0 ? body.imageId : null;
    if (!imageId) return fail("Fotka není platná.", 400);
    const image = await findOwnedImage(session.user.id, imageId);
    if (!image) return fail("Fotka nebyla nalezena.", 404);
    const postLinks = await env.DB.prepare("SELECT post_id FROM post_images WHERE image_id = ?").bind(imageId).all<{ post_id: number }>();
    await env.DB.batch([
      env.DB.prepare("UPDATE images SET hidden_by_admin = 1, hidden_by_admin_at = CURRENT_TIMESTAMP, hidden_by_admin_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND uploader_user_id = ?")
        .bind(session.user.id, imageId, session.user.id),
      env.DB.prepare("DELETE FROM post_images WHERE image_id = ?").bind(imageId),
      ...postLinks.results.map(({ post_id }) => env.DB.prepare("DELETE FROM posts WHERE id = ? AND author_user_id = ? AND NOT EXISTS (SELECT 1 FROM post_images WHERE post_id = ?)").bind(post_id, session.user.id, post_id)),
    ]);
    return Response.json({ ok: true });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    if (cause instanceof SyntaxError) return fail("Požadavek nemá platný formát.", 400);
    console.error(JSON.stringify({ message: "cloudflare_image_delete_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Fotku se nepodařilo skrýt.", 500);
  }
}
