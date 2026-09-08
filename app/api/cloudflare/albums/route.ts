/** List and create only the authenticated owner's albums in D1. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";
export const runtime = "edge";
const fail = (error: string, status: number) => Response.json({ error }, { status });
export async function GET(request: Request) {
  try { const s = await getCloudflareSession(request); if (!s) return fail("Přihlášení je vyžadováno.", 401);
    if (new URL(request.url).searchParams.get("includePosts") === "1") {
      const rows = await env.DB.prepare(`SELECT a.id album_id,a.title album_title,a.description album_description,a.visibility album_visibility,a.created_at album_created_at,a.updated_at album_updated_at,pa.post_id,pa.sort_order,post.title post_title,post.text post_text,post.created_at post_created_at,image.id image_id,image.public_url,image.public_url_medium,image.public_url_thumb,image.taken_at,image.photo_category,image.include_in_global_aw,image.comment,image.real_age_years,image.aw_age_image,image.avg_guessed_age,image.guesses_count FROM albums a LEFT JOIN post_albums pa ON pa.album_id=a.id LEFT JOIN posts post ON post.id=pa.post_id LEFT JOIN post_images pi ON pi.post_id=post.id LEFT JOIN images image ON image.id=pi.image_id WHERE a.owner_user_id=? ORDER BY a.created_at DESC,a.id DESC,pa.sort_order ASC,pi.sort_order ASC`).bind(s.user.id).all<Record<string, unknown>>();
      const albums = new Map<number, Record<string, unknown>>(); const posts = new Map<string, Record<string, unknown>>();
      for (const r of rows.results) { const id=Number(r.album_id); if (!albums.has(id)) albums.set(id,{id,title:r.album_title,description:r.album_description,visibility:r.album_visibility,created_at:r.album_created_at,updated_at:r.album_updated_at,post_albums:[]}); const postId=Number(r.post_id); if (!postId) continue; const key=`${id}:${postId}`; if (!posts.has(key)) { const p={post_id:postId,album_id:id,sort_order:r.sort_order,posts:{id:postId,title:r.post_title,text:r.post_text,created_at:r.post_created_at,images:[] as unknown[]}}; posts.set(key,p); (albums.get(id)?.post_albums as unknown[]).push(p); } if (r.image_id) ((posts.get(key)?.posts as Record<string,unknown>).images as unknown[]).push({id:r.image_id,public_url:r.public_url,public_url_medium:r.public_url_medium,public_url_thumb:r.public_url_thumb,publicUrl:r.public_url,publicUrlMedium:r.public_url_medium,publicUrlThumb:r.public_url_thumb,taken_at:r.taken_at,photo_category:r.photo_category,include_in_global_aw:Boolean(r.include_in_global_aw),comment:r.comment,real_age_years:r.real_age_years,aw_age_image:r.aw_age_image,avg_guessed_age:r.avg_guessed_age,guesses_count:r.guesses_count}); }
      return Response.json({ albums:[...albums.values()] });
    }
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
export async function DELETE(request: Request) {
  try { const s=await getCloudflareSession(request); if(!s) return fail("Přihlášení je vyžadováno.",401); const b=await request.json() as { albumId?:unknown }; const id=Number(b.albumId); if(!Number.isSafeInteger(id)||id<1)return fail("Album není platné.",400);
    const result=await env.DB.prepare("DELETE FROM albums WHERE id=? AND owner_user_id=?").bind(id,s.user.id).run(); if((result.meta.changes??0)!==1)return fail("Album nebylo nalezeno.",404); return Response.json({ok:true});
  } catch(e){return fail(e instanceof CloudflareAuthUnavailableError?e.message:"Album se nepodařilo odstranit.",e instanceof CloudflareAuthUnavailableError?503:500);}
}
