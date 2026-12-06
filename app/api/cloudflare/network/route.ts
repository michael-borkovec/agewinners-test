/**
 * Server-authorized D1 network actions: connections, follows, blocks and request messages.
 * The authenticated user is derived solely from the Better Auth session.
 */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
const fail = (error: string, status: number) => Response.json({ error }, { status });
const limit = (raw: string | null, fallback = 50) => Math.max(1, Math.min(Number.isSafeInteger(Number(raw)) ? Number(raw) : fallback, 100));

type Profile = { user_id: string; display_name: string | null; avatar_url: string | null; bio: string | null; is_ai_test_user: number; allow_connections: number; allow_following: number; account_status: string };
function user(row: Profile & Record<string, unknown>) {
  const suspended = row.account_status !== "active";
  return { user_id: row.user_id, display_name: row.display_name, avatar_url: suspended ? null : row.avatar_url, bio: suspended ? "Tento uživatel byl pozastaven." : row.bio, is_ai_test_user: Boolean(row.is_ai_test_user), account_status: row.account_status, allow_connections: !suspended && Boolean(row.allow_connections), allow_following: !suspended && Boolean(row.allow_following), connection_since: row.connection_since ? String(row.connection_since) : null, following_since: row.following_since ? String(row.following_since) : null, follows_me: Boolean(row.follows_me), blocked_reason: row.blocked_reason ? String(row.blocked_reason) : null, connections_count: Number(row.connections_count ?? 0), following_count: Number(row.following_count ?? 0), followers_count: Number(row.followers_count ?? 0), mutual_connections_count: Number(row.mutual_connections_count ?? 0), common_following_count: Number(row.common_following_count ?? 0) };
}

async function profile(userId: string) { return env.DB.prepare("SELECT user_id,display_name,avatar_url,bio,is_ai_test_user,allow_connections,allow_following,account_status FROM user_profiles WHERE user_id=?").bind(userId).first<Profile>(); }
async function activeTarget(userId: string) { const target = await profile(userId); return target?.account_status === "active" ? target : null; }
async function blocked(a: string, b: string) { return Boolean(await env.DB.prepare("SELECT 1 FROM blocked_users WHERE (blocker_user_id=? AND blocked_user_id=?) OR (blocker_user_id=? AND blocked_user_id=?) LIMIT 1").bind(a,b,b,a).first()); }
async function notify(userId: string, actorId: string, type: string, entityId: string | null = null) { if (userId !== actorId) await env.DB.prepare("INSERT INTO notifications (user_id,actor_user_id,type,entity_id) VALUES (?,?,?,?)").bind(userId,actorId,type,entityId).run(); }
async function requestThread(requestId: string, senderId: string, recipientId: string, message: string) {
  if (!message) return;
  const thread = await env.DB.prepare("INSERT INTO message_threads (thread_kind,connection_request_id,created_by_user_id,last_message_at,last_message_preview) VALUES ('connection_request_dm',?,?,CURRENT_TIMESTAMP,?) RETURNING id").bind(requestId,senderId,message).first<{id:number}>();
  if (!thread) throw new Error("Vlákno žádosti se nepodařilo vytvořit.");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO message_thread_participants (thread_id,user_id) VALUES (?,?)").bind(thread.id,senderId),
    env.DB.prepare("INSERT INTO message_thread_participants (thread_id,user_id) VALUES (?,?)").bind(thread.id,recipientId),
    env.DB.prepare("INSERT INTO messages (thread_id,sender_user_id,body) VALUES (?,?,?)").bind(thread.id,senderId,message),
  ]);
}

async function getCounts(me: string) {
  const row = await env.DB.prepare(`SELECT
    (SELECT COUNT(*) FROM connections WHERE status='accepted' AND (user_id_a=? OR user_id_b=?)) connections,
    (SELECT COUNT(*) FROM follows WHERE follower_id=?) following,
    (SELECT COUNT(*) FROM follows WHERE following_id=?) followers,
    (SELECT COUNT(*) FROM connection_requests WHERE target_id=? AND status='pending') incomingRequests,
    (SELECT COUNT(*) FROM connection_requests WHERE requester_id=? AND status='pending') outgoingRequests,
    (SELECT COUNT(*) FROM blocked_users WHERE blocker_user_id=?) blocked`).bind(me,me,me,me,me,me,me).first<Record<string,number>>();
  return { connections:Number(row?.connections??0), following:Number(row?.following??0), followers:Number(row?.followers??0), incomingRequests:Number(row?.incomingRequests??0), outgoingRequests:Number(row?.outgoingRequests??0), blocked:Number(row?.blocked??0) };
}

async function getList(me: string, kind: string) {
  const queries: Record<string, { sql: string; values: unknown[] }> = {
    connections: { sql: `SELECT p.*,c.created_at connection_since FROM connections c JOIN user_profiles p ON p.user_id=CASE WHEN c.user_id_a=? THEN c.user_id_b ELSE c.user_id_a END WHERE c.status='accepted' AND (c.user_id_a=? OR c.user_id_b=?) ORDER BY c.created_at DESC`, values:[me,me,me] },
    following: { sql: "SELECT p.*,f.created_at following_since FROM follows f JOIN user_profiles p ON p.user_id=f.following_id WHERE f.follower_id=? ORDER BY f.created_at DESC", values:[me] },
    followers: { sql: "SELECT p.*,f.created_at following_since,1 follows_me FROM follows f JOIN user_profiles p ON p.user_id=f.follower_id WHERE f.following_id=? ORDER BY f.created_at DESC", values:[me] },
    blocked: { sql: "SELECT p.*,b.reason blocked_reason FROM blocked_users b JOIN user_profiles p ON p.user_id=b.blocked_user_id WHERE b.blocker_user_id=? ORDER BY b.created_at DESC", values:[me] },
  };
  const query = queries[kind]; if (!query) throw new Response("Seznam sítě není platný.",{status:400});
  const rows = await env.DB.prepare(query.sql).bind(...query.values).all<Profile & Record<string,unknown>>();
  return rows.results.map(user);
}

async function getInsights(me: string, targetId: string) {
  const target = await activeTarget(targetId); if (!target) throw new Response("Uživatel není dostupný.", { status: 404 });
  const counts = await env.DB.prepare(`SELECT
    (SELECT COUNT(*) FROM connections WHERE status='accepted' AND (user_id_a=? OR user_id_b=?)) connections_count,
    (SELECT COUNT(*) FROM follows WHERE follower_id=?) following_count,
    (SELECT COUNT(*) FROM follows WHERE following_id=?) followers_count,
    (SELECT COUNT(*) FROM connections c WHERE c.status='accepted' AND (c.user_id_a=? OR c.user_id_b=?) AND (CASE WHEN c.user_id_a=? THEN c.user_id_b ELSE c.user_id_a END) IN (SELECT CASE WHEN user_id_a=? THEN user_id_b ELSE user_id_a END FROM connections WHERE status='accepted' AND (user_id_a=? OR user_id_b=?))) mutual_connections_count,
    (SELECT COUNT(*) FROM follows WHERE follower_id=? AND following_id IN (SELECT following_id FROM follows WHERE follower_id=?)) common_following_count`).bind(targetId,targetId,targetId,targetId,targetId,targetId,targetId,me,me,me,targetId,me).first<Record<string,number>>();
  const sharedConnections = await env.DB.prepare(`SELECT p.* FROM user_profiles p WHERE p.account_status='active' AND p.user_id IN (SELECT CASE WHEN user_id_a=? THEN user_id_b ELSE user_id_a END FROM connections WHERE status='accepted' AND (user_id_a=? OR user_id_b=?)) AND p.user_id IN (SELECT CASE WHEN user_id_a=? THEN user_id_b ELSE user_id_a END FROM connections WHERE status='accepted' AND (user_id_a=? OR user_id_b=?)) ORDER BY p.display_name COLLATE NOCASE LIMIT 8`).bind(me,me,me,targetId,targetId,targetId).all<Profile & Record<string,unknown>>();
  const commonFollowing = await env.DB.prepare("SELECT p.* FROM user_profiles p JOIN follows f ON f.following_id=p.user_id WHERE p.account_status='active' AND f.follower_id=? AND p.user_id IN (SELECT following_id FROM follows WHERE follower_id=?) ORDER BY p.display_name COLLATE NOCASE LIMIT 8").bind(targetId,me).all<Profile & Record<string,unknown>>();
  const blockedRow = await env.DB.prepare("SELECT reason FROM blocked_users WHERE blocker_user_id=? AND blocked_user_id=? LIMIT 1").bind(me,targetId).first<{reason:string|null}>();
  return { connections_count:Number(counts?.connections_count??0), following_count:Number(counts?.following_count??0), followers_count:Number(counts?.followers_count??0), mutual_connections_count:Number(counts?.mutual_connections_count??0), common_following_count:Number(counts?.common_following_count??0), mutual_connections:sharedConnections.results.map(user), common_following:commonFollowing.results.map(user), is_blocked_by_me:Boolean(blockedRow), blocked_reason:blockedRow?.reason??null };
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request); if (!session) return fail("Přihlášení je vyžadováno.",401);
    const url = new URL(request.url); const action=url.searchParams.get("action") ?? "counts"; const me=session.user.id;
    if (action === "counts") return Response.json({ counts:await getCounts(me) });
    if (["connections","following","followers","blocked"].includes(action)) return Response.json({ users:await getList(me,action) });
    if (action === "insights") { const targetId=url.searchParams.get("userId")??""; if (!targetId || targetId===me) return fail("Uživatel není platný.",400); return Response.json({ insights:await getInsights(me,targetId) }); }
    if (action === "requests") {
      const rows = await env.DB.prepare(`SELECT r.id,r.requester_id,r.target_id,r.status,r.created_at,r.responded_at,t.last_message_preview request_message,
        rp.user_id requester_id_profile,rp.display_name requester_display_name,rp.avatar_url requester_avatar,rp.bio requester_bio,rp.account_status requester_status,
        tp.user_id target_id_profile,tp.display_name target_display_name,tp.avatar_url target_avatar,tp.bio target_bio,tp.account_status target_status
        FROM connection_requests r LEFT JOIN message_threads t ON t.connection_request_id=r.id AND t.thread_kind='connection_request_dm'
        LEFT JOIN user_profiles rp ON rp.user_id=r.requester_id LEFT JOIN user_profiles tp ON tp.user_id=r.target_id
        WHERE r.status='pending' AND (r.requester_id=? OR r.target_id=?) ORDER BY r.created_at DESC`).bind(me,me).all<Record<string,unknown>>();
      const incoming=[] as unknown[]; const outgoing=[] as unknown[];
      for(const row of rows.results){ const base={id:String(row.id),requester_id:String(row.requester_id),target_id:String(row.target_id),status:"pending",created_at:String(row.created_at),responded_at:null,request_message:row.request_message?String(row.request_message):null}; if(row.target_id===me) incoming.push({...base,requester:row.requester_id_profile?user({user_id:String(row.requester_id_profile),display_name:row.requester_display_name as string|null,avatar_url:row.requester_avatar as string|null,bio:row.requester_bio as string|null,is_ai_test_user:0,allow_connections:1,allow_following:1,account_status:String(row.requester_status??"active")}):undefined}); else outgoing.push({...base,target:row.target_id_profile?user({user_id:String(row.target_id_profile),display_name:row.target_display_name as string|null,avatar_url:row.target_avatar as string|null,bio:row.target_bio as string|null,is_ai_test_user:0,allow_connections:1,allow_following:1,account_status:String(row.target_status??"active")}):undefined}); }
      return Response.json({ incoming,outgoing });
    }
    if (action === "search" || action === "suggestions") {
      const text=(url.searchParams.get("q")??"").trim().toLowerCase().slice(0,100); const rows=await env.DB.prepare(`SELECT p.*,EXISTS(SELECT 1 FROM connections c WHERE c.status='accepted' AND ((c.user_id_a=? AND c.user_id_b=p.user_id) OR (c.user_id_b=? AND c.user_id_a=p.user_id))) connected,EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=? AND f.following_id=p.user_id) following,(SELECT id FROM connection_requests r WHERE r.status='pending' AND r.requester_id=? AND r.target_id=p.user_id LIMIT 1) outgoing_id,(SELECT id FROM connection_requests r WHERE r.status='pending' AND r.requester_id=p.user_id AND r.target_id=? LIMIT 1) incoming_id FROM user_profiles p WHERE p.user_id<>? AND p.account_status='active' AND NOT EXISTS(SELECT 1 FROM blocked_users b WHERE (b.blocker_user_id=? AND b.blocked_user_id=p.user_id) OR (b.blocker_user_id=p.user_id AND b.blocked_user_id=?)) AND (?='' OR lower(COALESCE(p.display_name,'')) LIKE '%'||?||'%' OR lower(COALESCE(p.bio,'')) LIKE '%'||?||'%') ORDER BY p.display_name COLLATE NOCASE LIMIT ?`).bind(me,me,me,me,me,me,me,me,text,text,text,limit(url.searchParams.get("limit"),action==="suggestions"?12:24)).all<Profile & Record<string,unknown>>();
      const users=rows.results.map(row=>({...user(row),connection_state:Number(row.connected)===1?"connected":row.outgoing_id?"outgoing_request":row.incoming_id?"incoming_request":"none",request_id:row.outgoing_id?String(row.outgoing_id):row.incoming_id?String(row.incoming_id):null,is_following:Number(row.following)===1})).filter(row=>action!=="suggestions" || (row.connection_state==="none"&&!row.is_following));
      return Response.json({ users });
    }
    return fail("Akce sítě není platná.",400);
  } catch(cause) { if(cause instanceof Response)return cause; if(cause instanceof CloudflareAuthUnavailableError)return fail(cause.message,503); console.error(JSON.stringify({message:"cloudflare_network_read_failed",error:cause instanceof Error?cause.message:"Unknown error"})); return fail("Síť se nepodařilo načíst.",500); }
}

export async function POST(request: Request) {
  try {
    const session=await getCloudflareSession(request); if(!session)return fail("Přihlášení je vyžadováno.",401); const me=session.user.id;
    const body=await request.json() as {action?:unknown;targetUserId?:unknown;requestId?:unknown;message?:unknown}; const action=typeof body.action==="string"?body.action:""; const targetId=typeof body.targetUserId==="string"?body.targetUserId:""; const message=typeof body.message==="string"?body.message.trim().slice(0,3000):"";
    if(action==="request") { if(!targetId||targetId===me)return fail("Cíl žádosti není platný.",400); const target=await activeTarget(targetId); if(!target||!target.allow_connections)return fail("Tento uživatel nepřijímá žádosti o spojení.",403); if(await blocked(me,targetId))return fail("Spojení s tímto uživatelem není možné.",403); const existing=await env.DB.prepare("SELECT 1 FROM connections WHERE status='accepted' AND ((user_id_a=? AND user_id_b=?) OR (user_id_a=? AND user_id_b=?)) UNION ALL SELECT 1 FROM connection_requests WHERE status='pending' AND ((requester_id=? AND target_id=?) OR (requester_id=? AND target_id=?)) LIMIT 1").bind(me,targetId,targetId,me,me,targetId,targetId,me).first(); if(existing)return fail("Žádost nebo spojení už existuje.",409); const id=crypto.randomUUID(); await env.DB.prepare("INSERT INTO connection_requests (id,requester_id,target_id,status) VALUES (?,?,?,'pending')").bind(id,me,targetId).run(); await requestThread(id,me,targetId,message); await notify(targetId,me,"connection_request_received",id); return Response.json({ok:true,requestId:id},{status:201}); }
    if(action==="follow"||action==="unfollow") { if(!targetId||targetId===me)return fail("Cíl sledování není platný.",400); if(action==="follow"){const target=await activeTarget(targetId);if(!target||!target.allow_following||await blocked(me,targetId))return fail("Tento uživatel nemůže být sledován.",403);const exists=await env.DB.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=?").bind(me,targetId).first();if(!exists){await env.DB.prepare("INSERT INTO follows (follower_id,following_id) VALUES (?,?)").bind(me,targetId).run();await notify(targetId,me,"follow_started");}} else {await env.DB.prepare("DELETE FROM follows WHERE follower_id=? AND following_id=?").bind(me,targetId).run();await notify(targetId,me,"follow_stopped");} return Response.json({ok:true}); }
    if(action==="removeConnection") { if(!targetId||targetId===me)return fail("Cíl spojení není platný.",400); await env.DB.prepare("DELETE FROM connections WHERE status='accepted' AND ((user_id_a=? AND user_id_b=?) OR (user_id_a=? AND user_id_b=?))").bind(me,targetId,targetId,me).run(); await notify(targetId,me,"connection_removed"); return Response.json({ok:true}); }
    if(action==="unblock") { if(!targetId)return fail("Cíl blokace není platný.",400); await env.DB.prepare("DELETE FROM blocked_users WHERE blocker_user_id=? AND blocked_user_id=?").bind(me,targetId).run(); return Response.json({ok:true}); }
    const requestId=typeof body.requestId==="string"?body.requestId:""; if(!requestId)return fail("Žádost není platná.",400); const row=await env.DB.prepare("SELECT id,requester_id,target_id,status FROM connection_requests WHERE id=?").bind(requestId).first<{id:string;requester_id:string;target_id:string;status:string}>(); if(!row)return fail("Žádost neexistuje.",404);
    if(action==="cancel") {if(row.requester_id!==me)return fail("Žádost může zrušit jen odesílatel.",403);if(row.status==="pending")await env.DB.prepare("UPDATE connection_requests SET status='cancelled',responded_at=CURRENT_TIMESTAMP WHERE id=?").bind(requestId).run();return Response.json({ok:true});}
    if(action==="accept"||action==="decline") {if(row.target_id!==me)return fail(action==="accept"?"Žádost může přijmout jen příjemce.":"Žádost může zamítnout jen příjemce.",403);if(row.status!=="pending")return Response.json({ok:true});if(action==="decline"){await env.DB.prepare("UPDATE connection_requests SET status='declined',responded_at=CURRENT_TIMESTAMP WHERE id=?").bind(requestId).run();if(message)await requestThread(requestId,me,row.requester_id,message);await notify(row.requester_id,me,"connection_request_declined",requestId);return Response.json({ok:true});}const [a,b]=[row.requester_id,row.target_id].sort();await env.DB.batch([env.DB.prepare("UPDATE connection_requests SET status='accepted',responded_at=CURRENT_TIMESTAMP WHERE id=?").bind(requestId),env.DB.prepare("INSERT INTO connections (id,user_id_a,user_id_b,requested_by,status) SELECT ?,?,?,?,'accepted' WHERE NOT EXISTS (SELECT 1 FROM connections WHERE status='accepted' AND user_id_a=? AND user_id_b=?)").bind(crypto.randomUUID(),a,b,row.requester_id,a,b),env.DB.prepare("UPDATE message_threads SET thread_kind='connected_dm',connection_user_id_a=?,connection_user_id_b=?,updated_at=CURRENT_TIMESTAMP WHERE connection_request_id=? AND thread_kind='connection_request_dm'").bind(a,b,requestId)]);await notify(row.requester_id,me,"connection_request_accepted",requestId);return Response.json({ok:true});}
    return fail("Akce sítě není platná.",400);
  } catch(cause){if(cause instanceof SyntaxError)return fail("Požadavek nemá platný formát.",400);if(cause instanceof CloudflareAuthUnavailableError)return fail(cause.message,503);console.error(JSON.stringify({message:"cloudflare_network_write_failed",error:cause instanceof Error?cause.message:"Unknown error"}));return fail("Akci sítě se nepodařilo uložit.",500);}
}
