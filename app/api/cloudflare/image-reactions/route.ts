/**
 * Server-authorized photo reactions backed by local D1.
 * The authenticated account is the only identity accepted for a mutation.
 */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
const fail = (error: string, status: number) => Response.json({ error }, { status });
const reactionKeys = new Set(["like", "clap", "care", "love", "insight", "fun"]);
const ids = (raw: string | null) => Array.from(new Set(String(raw ?? "").split(",").map((value) => Number(value)).filter((value) => Number.isInteger(value) && value > 0))).slice(0, 100);
const marks = (values: unknown[]) => values.map(() => "?").join(",");

async function activeUser(userId: string) {
  return env.DB.prepare("SELECT 1 FROM user_profiles WHERE user_id=? AND account_status='active' LIMIT 1").bind(userId).first();
}

async function connected(a: string, b: string) {
  return Boolean(await env.DB.prepare("SELECT 1 FROM connections WHERE status='accepted' AND ((user_id_a=? AND user_id_b=?) OR (user_id_a=? AND user_id_b=?)) LIMIT 1").bind(a,b,b,a).first());
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request); if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const me = session.user.id; if (!await activeUser(me)) return fail("Účet není aktivní.", 403);
    const url = new URL(request.url); const action = url.searchParams.get("action") ?? "summary";
    if (action === "details") {
      const imageId = Number(url.searchParams.get("imageId")); if (!Number.isInteger(imageId) || imageId <= 0) return Response.json({ details: [] });
      const rows = await env.DB.prepare("SELECT l.image_id,l.user_id,l.reaction,l.created_at,p.display_name,p.avatar_url,p.bio,pp.bio_contacts,pp.bio_contacts_hidden FROM image_likes l LEFT JOIN user_profiles p ON p.user_id=l.user_id LEFT JOIN user_profile_personal pp ON pp.user_id=l.user_id WHERE l.image_id=? ORDER BY l.created_at DESC").bind(imageId).all<Record<string, unknown>>();
      const details = [] as Record<string, unknown>[];
      for (const row of rows.results) { const userId=String(row.user_id); const useContacts=Boolean(row.bio_contacts) && !Boolean(row.bio_contacts_hidden) && await connected(me,userId); details.push({ imageId:Number(row.image_id), userId, displayName:row.display_name??null, avatarUrl:row.avatar_url??null, bio:useContacts?row.bio_contacts??null:row.bio??null, reaction:reactionKeys.has(String(row.reaction))?row.reaction:"like", createdAt:row.created_at??null }); }
      return Response.json({ details });
    }
    const imageIds = ids(url.searchParams.get("imageIds")); if (!imageIds.length) return Response.json(action === "my" ? { reactions: {} } : { summaries: {} });
    if (action === "my") { const rows=await env.DB.prepare(`SELECT image_id,reaction FROM image_likes WHERE user_id=? AND image_id IN (${marks(imageIds)})`).bind(me,...imageIds).all<Record<string,unknown>>(); const reactions:Record<string,string>={}; for(const row of rows.results) reactions[String(row.image_id)]=reactionKeys.has(String(row.reaction))?String(row.reaction):"like"; return Response.json({ reactions }); }
    const rows = await env.DB.prepare(`SELECT l.image_id,l.reaction,l.created_at,p.display_name FROM image_likes l LEFT JOIN user_profiles p ON p.user_id=l.user_id WHERE l.image_id IN (${marks(imageIds)}) ORDER BY l.created_at DESC`).bind(...imageIds).all<Record<string, unknown>>();
    const summaries: Record<string, { total: number; byReaction: Record<string, number>; recentUserNames: string[] }> = {};
    for (const row of rows.results) { const imageId=String(row.image_id); const reaction=reactionKeys.has(String(row.reaction))?String(row.reaction):"like"; const item=summaries[imageId] ?? { total:0,byReaction:{},recentUserNames:[] }; item.total+=1; item.byReaction[reaction]=(item.byReaction[reaction]??0)+1; const name=String(row.display_name??"").trim(); if(name&&!item.recentUserNames.includes(name)&&item.recentUserNames.length<2)item.recentUserNames.push(name); summaries[imageId]=item; }
    return Response.json({ summaries });
  } catch (cause) { if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message,503); console.error(JSON.stringify({ message:"cloudflare_image_reactions_read_failed", error:cause instanceof Error?cause.message:"Unknown" })); return fail("Reakce se nepodařilo načíst.",500); }
}

export async function POST(request: Request) {
  try {
    const session = await getCloudflareSession(request); if (!session) return fail("Přihlášení je vyžadováno.",401); const me=session.user.id; if (!await activeUser(me)) return fail("Účet není aktivní.",403);
    const body=await request.json() as { imageId?: unknown; reaction?: unknown }; const imageId=Number(body.imageId); const reaction=String(body.reaction??"");
    if (!Number.isInteger(imageId)||imageId<=0||!reactionKeys.has(reaction)) return fail("Reakce není platná.",400);
    const image=await env.DB.prepare("SELECT id FROM images WHERE id=? AND COALESCE(hidden_by_suspension,0)=0 AND COALESCE(hidden_by_admin,0)=0 LIMIT 1").bind(imageId).first(); if(!image)return fail("Fotografie není dostupná.",404);
    const existing=await env.DB.prepare("SELECT reaction FROM image_likes WHERE image_id=? AND user_id=?").bind(imageId,me).first<{reaction:string}>();
    if(existing?.reaction===reaction){await env.DB.prepare("DELETE FROM image_likes WHERE image_id=? AND user_id=?").bind(imageId,me).run();return Response.json({reaction:null});}
    if(existing){await env.DB.batch([env.DB.prepare("DELETE FROM image_likes WHERE image_id=? AND user_id=?").bind(imageId,me),env.DB.prepare("INSERT INTO image_likes (image_id,user_id,reaction) VALUES (?,?,?)").bind(imageId,me,reaction)]);}else await env.DB.prepare("INSERT INTO image_likes (image_id,user_id,reaction) VALUES (?,?,?)").bind(imageId,me,reaction).run();
    return Response.json({ reaction });
  } catch (cause) { if (cause instanceof SyntaxError) return fail("Požadavek nemá platný formát.",400); if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message,503); console.error(JSON.stringify({ message:"cloudflare_image_reactions_write_failed", error:cause instanceof Error?cause.message:"Unknown" })); return fail("Reakci se nepodařilo uložit.",500); }
}
