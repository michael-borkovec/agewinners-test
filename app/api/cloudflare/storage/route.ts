/**
 * File purpose
 * - Store authenticated users' private media variants in the Cloudflare R2 binding.
 * - Related APIs, components, or modules
 *   - lib/api/r2Storage.ts
 *   - app/api/cloudflare/images/route.ts
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";

const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const buckets = new Set(["post-images", "avatars"]);

function error(message: string, status: number) { return Response.json({ error: message }, { status }); }
function safePath(value: unknown, userId: string) {
  const path = String(value ?? "").replace(/^\/+|\/+$/g, "");
  return path && !path.includes("..") && (path === userId || path.startsWith(`${userId}/`)) ? path : null;
}

export async function POST(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return error("Přihlášení je vyžadováno.", 401);
    const form = await request.formData();
    const bucket = String(form.get("bucket") ?? "");
    const path = safePath(form.get("path"), session.user.id);
    const file = form.get("file");
    if (!buckets.has(bucket) || !path || !(file instanceof File)) return error("Nahrávaný soubor není platný.", 400);
    if (file.size > MAX_UPLOAD_BYTES) return error("Soubor je příliš velký.", 413);
    // The bounded ArrayBuffer avoids a multipart stream incompatibility in the local R2 emulator.
    await env.PHOTOS.put(`${bucket}/${path}`, await file.arrayBuffer(), { httpMetadata: { contentType: file.type || "application/octet-stream" } });
    return Response.json({ storagePath: path, r2Key: `${bucket}/${path}` });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return error(cause.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_storage_upload_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return error("Soubor se nepodařilo nahrát.", 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return error("Přihlášení je vyžadováno.", 401);
    const body = await request.json().catch(() => null) as { bucket?: unknown; paths?: unknown } | null;
    const bucket = String(body?.bucket ?? "");
    const paths = Array.isArray(body?.paths) ? body.paths.map((path) => safePath(path, session.user.id)) : [];
    if (!buckets.has(bucket) || paths.length === 0 || paths.some((path) => !path)) return error("Mazání souboru není platné.", 400);
    await env.PHOTOS.delete(paths.map((path) => `${bucket}/${path}`));
    return Response.json({ ok: true });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return error(cause.message, 503);
    return error("Soubor se nepodařilo odstranit.", 500);
  }
}
