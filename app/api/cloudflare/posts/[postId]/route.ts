/**
 * File purpose
 * - Update or remove an authenticated owner’s post in the local Cloudflare D1 backend.
 * - Related APIs, components, or modules
 *   - app/api/cloudflare/posts/mine/route.ts
 *   - components/PostCard.tsx
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
const MAX_BODY_BYTES = 8_192;

function postId(params: { postId?: string }) {
  const value = Number(params.postId);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

function responseError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function PATCH(request: Request, context: { params: Promise<{ postId: string }> }) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return responseError("Přihlášení je vyžadováno.", 401);
    const id = postId(await context.params);
    if (!id) return responseError("Příspěvek není platný.", 400);
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return responseError("Požadavek je příliš velký.", 413);
    const body = await request.json() as { title?: unknown; text?: unknown };
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!title || title.length > 160 || text.length > 4_000) return responseError("Název nebo text příspěvku nejsou platné.", 400);
    const result = await env.DB.prepare(
      "UPDATE posts SET title = ?, text = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND author_user_id = ?",
    ).bind(title, text, id, session.user.id).run();
    if ((result.meta.changes ?? 0) !== 1) return responseError("Příspěvek nebyl nalezen.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return responseError(error.message, 503);
    if (error instanceof SyntaxError) return responseError("Požadavek nemá platný formát.", 400);
    console.error(JSON.stringify({ message: "cloudflare_post_update_failed", error: error instanceof Error ? error.message : "Unknown error" }));
    return responseError("Příspěvek se nepodařilo upravit.", 500);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ postId: string }> }) {
  try {
    const session = await getCloudflareSession(_request);
    if (!session) return responseError("Přihlášení je vyžadováno.", 401);
    const id = postId(await context.params);
    if (!id) return responseError("Příspěvek není platný.", 400);
    const owned = await env.DB.prepare("SELECT id FROM posts WHERE id = ? AND author_user_id = ? LIMIT 1").bind(id, session.user.id).first<{ id: number }>();
    if (!owned) return responseError("Příspěvek nebyl nalezen.", 404);
    const imageIds = await env.DB.prepare("SELECT image_id FROM post_images WHERE post_id = ?").bind(id).all<{ image_id: number }>();
    const statements = [
      env.DB.prepare("DELETE FROM post_albums WHERE post_id = ?").bind(id),
      env.DB.prepare("DELETE FROM post_images WHERE post_id = ?").bind(id),
      env.DB.prepare("DELETE FROM posts WHERE id = ? AND author_user_id = ?").bind(id, session.user.id),
      ...imageIds.results.map((image) => env.DB.prepare("UPDATE images SET hidden_by_admin = 1, hidden_by_admin_at = CURRENT_TIMESTAMP, hidden_by_admin_by = ? WHERE id = ? AND uploader_user_id = ?").bind(session.user.id, image.image_id, session.user.id)),
    ];
    await env.DB.batch(statements);
    return Response.json({ ok: true, hiddenImages: imageIds.results.length });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return responseError(error.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_post_delete_failed", error: error instanceof Error ? error.message : "Unknown error" }));
    return responseError("Příspěvek se nepodařilo odstranit.", 500);
  }
}
