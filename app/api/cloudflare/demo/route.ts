/** List and select non-staff AI personas for the authenticated DEMO visitor. */
import scenes from "@/lib/cloudflare/demo-guide/scenes.json";
import portraits from "@/lib/cloudflare/demo-guide/portraits.json";
import { env } from "cloudflare:workers";
import { getCloudflareDemoPersona, getCloudflareDemoSession } from "@/lib/cloudflare/runtime-auth";
import { serveCloudflarePhoto } from "@/lib/cloudflare/media-repository";

export const runtime = "edge";

const eligiblePersona = "is_ai_test_user=1 AND account_status='active' AND COALESCE(role,'user') NOT IN ('admin','moderator')";
const legacyAvatar = /^\/api\/cloudflare\/media\/(\d+)\?size=thumb$/;

export async function GET(request: Request) {
  const session = await getCloudflareDemoSession(request);
  if (!session) return new Response(null,{status:401});
  const headers = {"Cache-Control":"private, no-store"};
  const params = new URL(request.url).searchParams;
  if (params.has("guide")) return Response.json({scenes, portraits}, {headers});
  const avatarId = params.get("avatar");
  if (avatarId !== null) {
    const profile = await env.DB.prepare(`SELECT avatar_storage_path, avatar_url FROM user_profiles
      WHERE user_id=? AND ${eligiblePersona}`).bind(avatarId).first<{avatar_storage_path: string | null; avatar_url: string | null}>();
    if (!profile?.avatar_storage_path) {
      const imageId = Number(profile?.avatar_url?.match(legacyAvatar)?.[1]);
      if (!Number.isSafeInteger(imageId) || imageId < 1) return new Response(null,{status:404,headers});
      return serveCloudflarePhoto(env.DB, env.PHOTOS, session.user.id, imageId, "thumb", false);
    }
    const avatar = await env.PHOTOS.get(`avatars/${profile.avatar_storage_path}`);
    if (!avatar) return new Response(null,{status:404,headers});
    return new Response(avatar.body,{headers:{
      "Cache-Control":"private, max-age=300",
      "Content-Type":avatar.httpMetadata?.contentType ?? "image/jpeg",
      "X-Content-Type-Options":"nosniff",
    }});
  }
  if (params.has("selection")) {
    return Response.json({persona:await getCloudflareDemoPersona(request)},{headers});
  }
  const requestedPersona = params.get("profile");
  if (requestedPersona !== null) {
    const persona = await getCloudflareDemoPersona(request,requestedPersona);
    return persona ? Response.json({persona},{headers}) : new Response(null,{status:404,headers});
  }
  const list = await env.DB.prepare(`SELECT user_id AS id,display_name AS name,
    (COALESCE(avatar_storage_path,'') <> '' OR avatar_url GLOB '/api/cloudflare/media/[0-9]*?size=thumb') AS hasAvatar FROM user_profiles
    WHERE ${eligiblePersona} ORDER BY display_name,user_id`).all();
  return Response.json({profiles:list.results, guideSession:String(session.session.createdAt)},{headers});
}

