/** List and create only the authenticated owner's albums in D1. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";
export const runtime = "edge";
const fail = (error: string, status: number) => Response.json({ error }, { status });
export async function GET(request: Request) {
  try { const s = await getCloudflareSession(request); if (!s) return fail("Přihlášení je vyžadováno.", 401);
    const rows = await env.DB.prepare("SELECT id, owner_user_id, title, description, visibility, created_at, updated_at FROM albums WHERE owner_user_id=? ORDER BY created_at DESC, id DESC").bind(s.user.id).all();
    return Response.json({ albums: rows.results });
  } catch (e) { return fail(e instanceof CloudflareAuthUnavailableError ? e.message : "Alba se nepodařilo načíst.", e instanceof CloudflareAuthUnavailableError ? 503 : 500); }
}
export async function POST(request: Request) {
  try { const s = await getCloudflareSession(request); if (!s) return fail("Přihlášení je vyžadováno.", 401);
    const b = await request.json() as { title?: unknown; description?: unknown; visibility?: unknown }; const title = typeof b.title === "string" ? b.title.trim() : ""; const description = typeof b.description === "string" ? b.description.trim().slice(0, 2000) : null; const visibility = b.visibility === "contacts" || b.visibility === "private" ? b.visibility : "everyone";
    if (!title || title.length > 160) return fail("Název alba není platný.", 400);
    const album = await env.DB.prepare("INSERT INTO albums (owner_user_id,title,description,visibility) VALUES (?,?,?,?) RETURNING id,owner_user_id,title,description,visibility,created_at,updated_at").bind(s.user.id,title,description,visibility).first();
    return Response.json({ album }, { status: 201 });
  } catch (e) { return fail(e instanceof CloudflareAuthUnavailableError ? e.message : "Album se nepodařilo vytvořit.", e instanceof CloudflareAuthUnavailableError ? 503 : 500); }
}

export async function PATCH(request: Request) {
  try { const s = await getCloudflareSession(request); if (!s) return fail("Přihlášení je vyžadováno.", 401);
    const b = await request.json() as { albumId?: unknown; postId?: unknown; action?: unknown; sortOrder?: unknown }; const albumId = Number(b.albumId); const postId = Number(b.postId);
    if (!Number.isSafeInteger(albumId) || !Number.isSafeInteger(postId) || albumId < 1 || postId < 1 || (b.action !== "add" && b.action !== "remove")) return fail("Přiřazení alba není platné.", 400);
    const owned = await env.DB.prepare("SELECT 1 FROM albums a JOIN posts p ON p.id=? WHERE a.id=? AND a.owner_user_id=? AND p.author_user_id=? LIMIT 1").bind(postId,albumId,s.user.id,s.user.id).first();
    if (!owned) return fail("Album nebo příspěvek nebyl nalezen.", 404);
    if (b.action === "remove") await env.DB.prepare("DELETE FROM post_albums WHERE post_id=? AND album_id=?").bind(postId,albumId).run();
    else { const sortOrder = Number.isSafeInteger(Number(b.sortOrder)) ? Number(b.sortOrder) : 0; await env.DB.batch([env.DB.prepare("DELETE FROM post_albums WHERE post_id=?").bind(postId), env.DB.prepare("INSERT INTO post_albums (post_id,album_id,sort_order) VALUES (?,?,?)").bind(postId,albumId,sortOrder)]); }
    return Response.json({ ok: true });
  } catch (e) { return fail(e instanceof CloudflareAuthUnavailableError ? e.message : "Přiřazení se nepodařilo uložit.", e instanceof CloudflareAuthUnavailableError ? 503 : 500); }
}
