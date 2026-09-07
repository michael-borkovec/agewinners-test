/** Create an authenticated owner's post and bind only their existing D1 images. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
function fail(message: string, status: number) { return Response.json({ error: message }, { status }); }

export async function POST(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const body = await request.json() as { title?: unknown; text?: unknown; imageIds?: unknown };
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const text = typeof body.text === "string" ? body.text.trim() : "";
    const imageIds = Array.isArray(body.imageIds) ? [...new Set(body.imageIds.filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id) && id > 0))].slice(0, 10) : [];
    if (!title || title.length > 160 || text.length > 4_000 || imageIds.length === 0) return fail("Údaje příspěvku nejsou platné.", 400);
    const placeholders = imageIds.map(() => "?").join(",");
    const owned = await env.DB.prepare(`SELECT id FROM images WHERE uploader_user_id = ? AND id IN (${placeholders}) AND COALESCE(hidden_by_admin,0)=0 AND COALESCE(hidden_by_suspension,0)=0`).bind(session.user.id, ...imageIds).all<{ id: number }>();
    if (owned.results.length !== imageIds.length) return fail("Některá fotografie nepatří přihlášenému uživateli.", 403);
    const post = await env.DB.prepare("INSERT INTO posts (author_user_id, title, text) VALUES (?, ?, ?) RETURNING id").bind(session.user.id, title, text).first<{ id: number }>();
    if (!post) return fail("Příspěvek se nepodařilo vytvořit.", 500);
    await env.DB.batch(imageIds.map((imageId, index) => env.DB.prepare("INSERT INTO post_images (post_id, image_id, sort_order) VALUES (?, ?, ?)").bind(post.id, imageId, index)));
    return Response.json({ postId: post.id }, { status: 201 });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    if (cause instanceof SyntaxError) return fail("Požadavek nemá platný formát.", 400);
    console.error(JSON.stringify({ message: "cloudflare_post_create_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Příspěvek se nepodařilo vytvořit.", 500);
  }
}
