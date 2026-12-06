/**
 * Local D1 profile visit tracking and the current account's traffic summary.
 * A visitor identity always comes from the Better Auth session.
 */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
const fail = (error:string,status:number) => Response.json({error},{status});
const isoDate = (date:Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
const dayLabel = (date:string) => { const parsed=new Date(`${date}T12:00:00`); return Number.isNaN(parsed.getTime()) ? date : new Intl.DateTimeFormat("cs-CZ",{day:"2-digit",month:"2-digit"}).format(parsed); };
async function active(userId:string) { return env.DB.prepare("SELECT 1 FROM user_profiles WHERE user_id=? AND account_status='active' LIMIT 1").bind(userId).first(); }

export async function GET(request:Request) {
  try {
    const session=await getCloudflareReadSession(request); if(!session)return fail("Přihlášení je vyžadováno.",401); const me=session.user.id; if(!await active(me))return fail("Účet není aktivní.",403);
    const days=Math.max(1,Math.min(90,Math.round(Number(new URL(request.url).searchParams.get("days"))||30))); const start=new Date(); start.setDate(start.getDate()-days+1); const rows=await env.DB.prepare("SELECT v.id,v.viewer_user_id,v.viewed_at,p.display_name,p.avatar_url,p.account_status FROM profile_visits v LEFT JOIN user_profiles p ON p.user_id=v.viewer_user_id WHERE v.viewed_user_id=? AND v.viewed_at>=? ORDER BY v.viewed_at DESC").bind(me,`${isoDate(start)}T00:00:00`).all<Record<string,unknown>>();
    const dates=new Map<string,number>(), visitors=new Set<string>(); for(const row of rows.results){const date=String(row.viewed_at??"").slice(0,10);if(date)dates.set(date,(dates.get(date)??0)+1);const visitor=String(row.viewer_user_id??"");if(visitor)visitors.add(visitor);}
    const trend=[] as {date:string;label:string;count:number}[]; for(let index=0;index<days;index+=1){const date=new Date(start);date.setDate(start.getDate()+index);const value=isoDate(date);trend.push({date:value,label:dayLabel(value),count:dates.get(value)??0});}
    return Response.json({ totalVisits:rows.results.length,uniqueVisitors:visitors.size,trend,recentVisits:rows.results.slice(0,20).map(row=>({id:Number(row.id),viewedAt:String(row.viewed_at??""),viewerUserId:String(row.viewer_user_id??""),viewerDisplayName:row.account_status==="active"?(row.display_name??null):null,viewerAvatarUrl:row.account_status==="active"?(row.avatar_url??null):null})) });
  } catch(cause) { if(cause instanceof CloudflareAuthUnavailableError)return fail(cause.message,503); console.error(JSON.stringify({message:"cloudflare_profile_visits_read_failed",error:cause instanceof Error?cause.message:"Unknown"})); return fail("Návštěvnost profilu se nepodařilo načíst.",500); }
}

export async function POST(request:Request) {
  try {
    const session=await getCloudflareSession(request); if(!session)return fail("Přihlášení je vyžadováno.",401); const me=session.user.id; if(!await active(me))return fail("Účet není aktivní.",403); const body=await request.json() as {viewedUserId?:unknown}; const target=typeof body.viewedUserId==="string"?body.viewedUserId.trim():""; if(!target||target===me)return Response.json({ok:true}); if(!await active(target))return fail("Profil není dostupný.",404); await env.DB.prepare("INSERT INTO profile_visits (viewed_user_id,viewer_user_id) VALUES (?,?)").bind(target,me).run(); return Response.json({ok:true});
  } catch(cause) { if(cause instanceof SyntaxError)return fail("Požadavek nemá platný formát.",400); if(cause instanceof CloudflareAuthUnavailableError)return fail(cause.message,503); console.error(JSON.stringify({message:"cloudflare_profile_visits_write_failed",error:cause instanceof Error?cause.message:"Unknown"})); return fail("Návštěvu profilu se nepodařilo uložit.",500); }
}
