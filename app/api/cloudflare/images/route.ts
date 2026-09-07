/** Create an authenticated owner's image record and its immutable upload metadata in D1. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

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
    const tags = Array.isArray(body.tags) ? body.tags.filter((tag): tag is string => typeof tag === "string" && /^[a-z0-9_-]{1,40}$/.test(tag)).slice(0, 12) : [];
    const directions = Array.isArray(body.awDirections) ? body.awDirections.filter((value): value is string => typeof value === "string" && /^[a-z0-9_-]{1,40}$/.test(value)).slice(0, 12) : [];
    const category = typeof body.photoCategory === "string" && /^[a-z0-9_-]{1,40}$/.test(body.photoCategory) ? body.photoCategory : "bezna";
    const comment = typeof body.comment === "string" ? body.comment.trim().slice(0, 50) : null;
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
