/**
 * Cloudflare/D1 administration endpoint.
 * It exposes only staff-authorized report queues, report details and resolutions.
 */

import { getAdminUserLifeStory } from "@/lib/admin/userLifeStories";
import {fields,validRules} from "@/lib/aw/level-rules";
import { env } from "cloudflare:workers";
import { PHOTO_TAG_OPTIONS } from "@/lib/api/posts";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
type Row = Record<string, unknown>;

const fail = (error: string, status: number) => Response.json({ error }, { status });
const positiveInt = (value: string | null) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};
const safeStatus = (value: string | null) => value === "open" || value === "accepted" || value === "rejected" ? value : null;

async function staff(request: Request) {
  const session = await getCloudflareSession(request);
  if (!session) return null;
  const profile = await env.DB.prepare("SELECT role,super_user,account_status FROM user_profiles WHERE user_id=? LIMIT 1").bind(session.user.id).first<{ role: string; super_user: number; account_status: string }>();
  if (!profile || profile.account_status !== "active") return null;
  const isAdmin = profile.super_user === 1 || profile.role === "admin";
  return isAdmin || profile.role === "moderator" ? { userId: session.user.id, isAdmin } : null;
}

function imagePayload(row: Row) {
  const imageId = Number(row.image_id);
  return {
    report_id: Number(row.report_id), status: String(row.status), reason: String(row.reason), details: typeof row.details === "string" ? row.details : null, created_at: String(row.created_at),
    image_id: imageId, image_public_url: imageId > 0 ? "/api/cloudflare/media/" + imageId : null, image_taken_at: typeof row.image_taken_at === "string" ? row.image_taken_at : null,
    image_category: typeof row.image_category === "string" ? row.image_category : null, image_verified_at: typeof row.image_verified_at === "string" ? row.image_verified_at : null,
    image_verified_by: typeof row.image_verified_by === "string" ? row.image_verified_by : null, image_verified_by_display_name: typeof row.image_verified_by_display_name === "string" ? row.image_verified_by_display_name : null,
    reporter_user_id: String(row.reporter_user_id), reporter_display_name: typeof row.reporter_display_name === "string" ? row.reporter_display_name : null,
    image_owner_user_id: String(row.image_owner_user_id), image_owner_display_name: typeof row.image_owner_display_name === "string" ? row.image_owner_display_name : null,
    admin_note: typeof row.admin_note === "string" ? row.admin_note : null, reviewed_at: typeof row.reviewed_at === "string" ? row.reviewed_at : null,
    reviewed_by: typeof row.reviewed_by === "string" ? row.reviewed_by : null, reviewed_by_display_name: typeof row.reviewed_by_display_name === "string" ? row.reviewed_by_display_name : null,
  };
}

const imageQuery = "SELECT r.id report_id,r.status,r.reason,r.details,r.created_at,r.admin_note,r.reviewed_at,r.reviewed_by,r.reporter_user_id,i.id image_id,i.taken_at image_taken_at,i.photo_category image_category,i.verified_at image_verified_at,i.verified_by image_verified_by,reporter.display_name reporter_display_name,owner.user_id image_owner_user_id,owner.display_name image_owner_display_name,verifier.display_name image_verified_by_display_name,reviewer.display_name reviewed_by_display_name FROM image_reports r JOIN images i ON i.id=r.image_id LEFT JOIN user_profiles reporter ON reporter.user_id=r.reporter_user_id LEFT JOIN user_profiles owner ON owner.user_id=i.uploader_user_id LEFT JOIN user_profiles verifier ON verifier.user_id=i.verified_by LEFT JOIN user_profiles reviewer ON reviewer.user_id=r.reviewed_by";

async function imageReports(url: URL) {
  const status = safeStatus(url.searchParams.get("status"));
  const reportId = positiveInt(url.searchParams.get("reportId"));
  if (!status || (url.searchParams.has("reportId") && !reportId)) return fail("Neplatné parametry reportu.", 400);
  if (reportId) {
    const row = await env.DB.prepare(imageQuery + " WHERE r.id=? LIMIT 1").bind(reportId).first<Row>();
    if (!row) return fail("Report nebyl nalezen.", 404);
    const payload = imagePayload(row);
    return Response.json({ ...payload, note: payload.details, resolved_at: payload.reviewed_at, resolution_note: payload.admin_note });
  }
  const rawLimit = Number(url.searchParams.get("limit") ?? 50);
  const pageLimit = Number.isInteger(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);
  const rows = await env.DB.prepare(imageQuery + " WHERE r.status=? ORDER BY r.created_at DESC LIMIT ? OFFSET ?").bind(status, pageLimit, offset).all<Row>();
  return Response.json(rows.results.map(imagePayload));
}

async function messageReports(url: URL) {
  const status = safeStatus(url.searchParams.get("status"));
  const reportId = positiveInt(url.searchParams.get("reportId"));
  if (!status || (url.searchParams.has("reportId") && !reportId)) return fail("Neplatné parametry reportu.", 400);
  const rawLimit = Number(url.searchParams.get("limit") ?? 50);
  const pageLimit = Number.isInteger(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;
  if (!reportId) {
    const rows = await env.DB.prepare("SELECT r.*,t.thread_kind,t.last_message_preview,t.last_message_at,reporter.display_name reporter_display_name,reviewer.display_name reviewed_by_display_name,COALESCE(GROUP_CONCAT(participant.display_name,' / '),'') participant_names FROM message_thread_reports r JOIN message_threads t ON t.id=r.thread_id LEFT JOIN user_profiles reporter ON reporter.user_id=r.reporter_user_id LEFT JOIN user_profiles reviewer ON reviewer.user_id=r.reviewed_by LEFT JOIN message_thread_participants mtp ON mtp.thread_id=t.id LEFT JOIN user_profiles participant ON participant.user_id=mtp.user_id WHERE r.status=? GROUP BY r.id ORDER BY r.created_at DESC LIMIT ? OFFSET ?").bind(status, pageLimit, Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0)).all<Row>();
    return Response.json(rows.results.map((row) => ({
      report_id: Number(row.id), thread_id: Number(row.thread_id), thread_kind: String(row.thread_kind ?? ""), status: String(row.status), reason: String(row.reason),
      details: typeof row.details === "string" ? row.details : null, admin_note: typeof row.admin_note === "string" ? row.admin_note : null, created_at: String(row.created_at), reviewed_at: typeof row.reviewed_at === "string" ? row.reviewed_at : null,
      reporter_user_id: String(row.reporter_user_id), reporter_display_name: typeof row.reporter_display_name === "string" ? row.reporter_display_name : null, reviewed_by: typeof row.reviewed_by === "string" ? row.reviewed_by : null, reviewed_by_display_name: typeof row.reviewed_by_display_name === "string" ? row.reviewed_by_display_name : null,
      participant_names: typeof row.participant_names === "string" && row.participant_names ? row.participant_names.split(" / ") : [], last_message_preview: typeof row.last_message_preview === "string" ? row.last_message_preview : null, last_message_at: typeof row.last_message_at === "string" ? row.last_message_at : null,
    })));
  }
  const report = await env.DB.prepare("SELECT r.*,t.thread_kind,t.last_message_preview,t.last_message_at FROM message_thread_reports r JOIN message_threads t ON t.id=r.thread_id WHERE r.id=? LIMIT 1").bind(reportId).first<Row>();
  if (!report) return fail("Report nebyl nalezen.", 404);
  const threadId = Number(report.thread_id);
  const [participants, messages] = await Promise.all([
    env.DB.prepare("SELECT user_id FROM message_thread_participants WHERE thread_id=?").bind(threadId).all<{ user_id: string }>(),
    env.DB.prepare("SELECT id,sender_user_id,body,created_at,reply_to_message_id FROM messages WHERE thread_id=? ORDER BY created_at ASC LIMIT 150").bind(threadId).all<Row>(),
  ]);
  const ids = [...new Set([String(report.reporter_user_id), String(report.reviewed_by ?? ""), ...participants.results.map((row) => row.user_id), ...messages.results.map((row) => String(row.sender_user_id))].filter(Boolean))];
  const profiles = ids.length ? await env.DB.prepare("SELECT user_id,display_name,avatar_url FROM user_profiles WHERE user_id IN (" + ids.map(() => "?").join(",") + ")").bind(...ids).all<{ user_id: string; display_name: string | null; avatar_url: string | null }>() : { results: [] as Array<{ user_id: string; display_name: string | null; avatar_url: string | null }> };
  const profileById = new Map(profiles.results.map((row) => [row.user_id, row]));
  const byId = new Map(messages.results.map((row) => [Number(row.id), row]));
  return Response.json({
    report_id: Number(report.id), thread_id: threadId, thread_kind: String(report.thread_kind ?? ""), status: String(report.status), reason: String(report.reason), details: typeof report.details === "string" ? report.details : null, admin_note: typeof report.admin_note === "string" ? report.admin_note : null, created_at: String(report.created_at), reviewed_at: typeof report.reviewed_at === "string" ? report.reviewed_at : null,
    reviewed_by: typeof report.reviewed_by === "string" ? report.reviewed_by : null, reviewed_by_display_name: profileById.get(String(report.reviewed_by ?? ""))?.display_name ?? null, reporter_user_id: String(report.reporter_user_id), reporter_display_name: profileById.get(String(report.reporter_user_id))?.display_name ?? null,
    participant_names: participants.results.map((row) => ({ user_id: row.user_id, display_name: profileById.get(row.user_id)?.display_name ?? row.user_id, avatar_url: profileById.get(row.user_id)?.avatar_url ?? null })), last_message_preview: typeof report.last_message_preview === "string" ? report.last_message_preview : null, last_message_at: typeof report.last_message_at === "string" ? report.last_message_at : null,
    messages: messages.results.map((row) => { const reply = row.reply_to_message_id ? byId.get(Number(row.reply_to_message_id)) : null; return { id: Number(row.id), sender_user_id: String(row.sender_user_id), sender_display_name: profileById.get(String(row.sender_user_id))?.display_name ?? null, body: String(row.body), created_at: String(row.created_at), reply_to_message_id: row.reply_to_message_id ? Number(row.reply_to_message_id) : null, reply_to_body: reply ? String(reply.body) : null }; }),
  });
}

async function dashboardUsers(url: URL) {
  const rawLimit = Number(url.searchParams.get("limit") ?? 50);
  const pageLimit = Number.isInteger(rawLimit) ? Math.min(200, Math.max(1, rawLimit)) : 50;
  const page = Math.max(0, Number(url.searchParams.get("page") ?? 0) || 0);
  const [rows, total] = await Promise.all([
    env.DB.prepare(`SELECT a.id user_id,a.email,a.created_at,p.registration_number,p.display_name,p.date_of_birth,
      COALESCE(p.role,'user') role,COALESCE(p.super_user,0) super_user,COALESCE(p.account_status,'active') account_status,p.suspended_at,p.suspension_reason,
      (SELECT COUNT(*) FROM connections c WHERE c.status='accepted' AND (c.user_id_a=a.id OR c.user_id_b=a.id)) connections_count,
      (SELECT COUNT(*) FROM follows f WHERE f.follower_id=a.id) following_count,(SELECT COUNT(*) FROM follows f WHERE f.following_id=a.id) followers_count,
      (SELECT COUNT(*) FROM images i WHERE i.uploader_user_id=a.id) photos_count,(SELECT COUNT(*) FROM user_login_events l WHERE l.user_id=a.id) login_count,
      (SELECT COUNT(*) FROM age_guesses g JOIN images i ON i.id=g.image_id WHERE i.uploader_user_id=a.id) tips_received_count,
      (SELECT COUNT(*) FROM age_guesses g WHERE g.guesser_user_id=a.id) tips_given_count,
      (SELECT MAX(created_at) FROM images i WHERE i.uploader_user_id=a.id) last_activity_at
      FROM auth_users a LEFT JOIN user_profiles p ON p.user_id=a.id ORDER BY COALESCE(p.registration_number,999999999),a.created_at LIMIT ? OFFSET ?`).bind(pageLimit, page * pageLimit).all<Row>(),
    env.DB.prepare("SELECT COUNT(*) count FROM auth_users").first<{ count: number }>(),
  ]);
  return Response.json({ users: rows.results.map((row) => ({ ...row, super_user: Number(row.super_user) === 1, account_status: row.account_status === "suspended" ? "suspended" : "active", last_sign_in_at: null, life_story: getAdminUserLifeStory(String(row.user_id)) })), total_count: Number(total?.count ?? 0), page, limit: pageLimit });
}

async function dashboardImages(url: URL) {
  const rawLimit = Number(url.searchParams.get("limit") ?? 50);
  const pageLimit = Number.isInteger(rawLimit) ? Math.min(200, Math.max(1, rawLimit)) : 50;
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);
  const visibility = url.searchParams.get("visibilityFilter") ?? "active";
  const status = url.searchParams.get("statusFilter") ?? "all";
  const owner = (url.searchParams.get("owner") ?? "").trim();
  const order = url.searchParams.get("orderBy") ?? "uploaded_desc";
  const photoType = url.searchParams.get("photoType") || null;
  if (photoType && !PHOTO_TAG_OPTIONS.some(({ value }) => value === photoType)) {
    return Response.json({ error: "Neplatný typ fotografie." }, { status: 400 });
  }
  const clauses = ["1=1"];
  const values: unknown[] = [];
  if (visibility === "hidden" || status === "hidden") clauses.push("COALESCE(i.hidden_by_admin,0)=1");
  else if (visibility === "active") clauses.push("COALESCE(i.hidden_by_admin,0)=0");
  if (status === "verified") clauses.push("i.verified_at IS NOT NULL");
  if (status === "new_reported") clauses.push("EXISTS (SELECT 1 FROM image_reports r WHERE r.image_id=i.id AND r.status='open')");
  if (status === "no_action") clauses.push("COALESCE(i.hidden_by_admin,0)=0 AND i.verified_at IS NULL AND NOT EXISTS (SELECT 1 FROM image_reports r WHERE r.image_id=i.id AND r.status='open')");
  if (owner) clauses.push("lower(COALESCE(p.display_name,'')) LIKE '%' || lower(?) || '%'");
  if (owner) values.push(owner);
  if (photoType) {
    clauses.push("(i.photo_category = ? OR EXISTS (SELECT 1 FROM image_tags t WHERE t.image_id = i.id AND t.tag = ?))");
    values.push(photoType, photoType);
  }
  const sort = order === "uploaded_asc" ? "i.created_at ASC" : order === "user_asc" ? "p.display_name ASC,i.created_at DESC" : order === "user_desc" ? "p.display_name DESC,i.created_at DESC" : "i.created_at DESC";
  const sql = `SELECT i.*,p.display_name owner_display_name,verifier.display_name verified_by_display_name,
    (SELECT r.id FROM image_reports r WHERE r.image_id=i.id AND r.status='open' ORDER BY r.created_at DESC LIMIT 1) report_id,
    (SELECT r.created_at FROM image_reports r WHERE r.image_id=i.id AND r.status='open' ORDER BY r.created_at DESC LIMIT 1) reported_at,
    (SELECT r.reporter_user_id FROM image_reports r WHERE r.image_id=i.id AND r.status='open' ORDER BY r.created_at DESC LIMIT 1) reporter_user_id,
    (SELECT r.reason FROM image_reports r WHERE r.image_id=i.id AND r.status='open' ORDER BY r.created_at DESC LIMIT 1) report_reason,
    (SELECT r.details FROM image_reports r WHERE r.image_id=i.id AND r.status='open' ORDER BY r.created_at DESC LIMIT 1) report_details
    FROM images i LEFT JOIN user_profiles p ON p.user_id=i.uploader_user_id LEFT JOIN user_profiles verifier ON verifier.user_id=i.verified_by WHERE ${clauses.join(" AND ")} ORDER BY ${sort} LIMIT ? OFFSET ?`;
  const rows = await env.DB.prepare(sql).bind(...values, pageLimit, offset).all<Row>();
  const reporterIds = rows.results.map((row) => String(row.reporter_user_id ?? "")).filter(Boolean);
  const reporterMap = reporterIds.length ? new Map((await env.DB.prepare("SELECT user_id,display_name FROM user_profiles WHERE user_id IN (" + reporterIds.map(() => "?").join(",") + ")").bind(...reporterIds).all<{ user_id: string; display_name: string | null }>()).results.map((row) => [row.user_id, row.display_name])) : new Map<string, string | null>();
  return Response.json({ images: rows.results.map((row) => ({ image_id: Number(row.id), uploader_user_id: String(row.uploader_user_id), owner_display_name: row.owner_display_name ?? null, public_url: "/api/cloudflare/media/" + Number(row.id), public_url_medium: "/api/cloudflare/media/" + Number(row.id) + "?size=medium", public_url_thumb: "/api/cloudflare/media/" + Number(row.id) + "?size=thumb", taken_at: row.taken_at ?? null, created_at: String(row.created_at), verified_at: row.verified_at ?? null, verified_by: row.verified_by ?? null, verified_by_display_name: row.verified_by_display_name ?? null, hidden_by_admin: Number(row.hidden_by_admin) === 1, hidden_by_admin_at: row.hidden_by_admin_at ?? null, hidden_by_admin_by: row.hidden_by_admin_by ?? null, real_age_years: row.real_age_years ?? null, aw_age_image: row.aw_age_image ?? null, avg_guessed_age: row.avg_guessed_age ?? null, guesses_count: row.guesses_count ?? null, include_in_global_aw: Number(row.include_in_global_aw) === 1, comment: row.comment ?? null, photo_category: row.photo_category ?? null, tags: [], report_id: row.report_id ?? null, reported_at: row.reported_at ?? null, reporter_user_id: row.reporter_user_id ?? null, reporter_display_name: reporterMap.get(String(row.reporter_user_id ?? "")) ?? null, report_reason: row.report_reason ?? null, report_details: row.report_details ?? null })), total_count: null });
}

async function userStats(url: URL) {
  const userId = (url.searchParams.get("userId") ?? "").trim();
  if (!userId) return fail("Uživatel není platný.", 400);
  const [user, history, photos, posts, tips, logins] = await Promise.all([
    env.DB.prepare("SELECT user_id,display_name,avatar_url,registration_number,account_status,aw_guesses_count,aw_accuracy_sum,allow_age_visible FROM user_profiles WHERE user_id=? LIMIT 1").bind(userId).first<Row>(),
    env.DB.prepare("SELECT snapshot_date,aw_age,aw_score_norm_pct,avg_accuracy_pct,power_score FROM aw_history_v2 WHERE user_id=? ORDER BY snapshot_date DESC LIMIT 180").bind(userId).all<Row>(),
    env.DB.prepare("SELECT COUNT(*) count FROM images WHERE uploader_user_id=?").bind(userId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) count FROM posts WHERE author_user_id=?").bind(userId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) count FROM age_guesses WHERE guesser_user_id=?").bind(userId).first<{ count: number }>(),
    env.DB.prepare("SELECT COUNT(*) count FROM user_login_events WHERE user_id=?").bind(userId).first<{ count: number }>(),
  ]);
  if (!user) return fail("Uživatel nebyl nalezen.", 404);
  return Response.json({ user, counts: { photos: Number(photos?.count ?? 0), posts: Number(posts?.count ?? 0), tips: Number(tips?.count ?? 0), logins: Number(logins?.count ?? 0) }, latest: history.results[0] ?? null, history: [...history.results].reverse() });
}

async function userPosts(url: URL) {
  const userId = (url.searchParams.get("userId") ?? "").trim();
  if (!userId) return fail("Uživatel není platný.", 400);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 30));
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  const [user, posts] = await Promise.all([
    env.DB.prepare("SELECT user_id,display_name,avatar_url FROM user_profiles WHERE user_id=? LIMIT 1").bind(userId).first<Row>(),
    env.DB.prepare("SELECT id,created_at,title,text,visibility FROM posts WHERE author_user_id=? AND COALESCE(hidden_by_suspension,0)=0 ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(userId, limit, offset).all<Row>(),
  ]);
  if (!user) return fail("Uživatel nebyl nalezen.", 404);
  const ids = posts.results.map((row) => Number(row.id));
  const relations = ids.length ? await env.DB.prepare("SELECT pi.post_id,i.id,i.photo_category,i.taken_at,i.real_age_years,i.aw_age_image,i.avg_guessed_age,i.guesses_count FROM post_images pi JOIN images i ON i.id=pi.image_id WHERE pi.post_id IN (" + ids.map(() => "?").join(",") + ") AND COALESCE(i.hidden_by_admin,0)=0 ORDER BY pi.sort_order,i.id").bind(...ids).all<Row>() : { results: [] as Row[] };
  const byPost = new Map<number, Row[]>();
  for (const row of relations.results) { const id = Number(row.post_id); byPost.set(id, [...(byPost.get(id) ?? []), { ...row, publicUrl: `/api/cloudflare/media/${Number(row.id)}`, publicUrlMedium: `/api/cloudflare/media/${Number(row.id)}?size=medium`, publicUrlThumb: `/api/cloudflare/media/${Number(row.id)}?size=thumb`, tags: row.photo_category ? [row.photo_category] : [] }]); }
  return Response.json({ user, posts: posts.results.map((row) => ({ id: Number(row.id), createdAt: row.created_at, authorUserId: userId, author: user.display_name ?? userId, authorAvatarUrl: user.avatar_url ?? null, title: row.title ?? "", text: row.text ?? "", visibility: row.visibility ?? "everyone", images: byPost.get(Number(row.id)) ?? [], isMine: false })), limit, offset });
}

export async function GET(request: Request) {
  try {
    const identity = await staff(request);
    if (!identity) return fail("Přístup správce je vyžadován.", 403);
    const url = new URL(request.url);
    const action = url.searchParams.get("action");
    if(action==="levels"){
      if(!identity.isAdmin)return fail("Pouze pro administrátory.",403);
      return Response.json(await env.DB.prepare("SELECT * FROM aw_rules WHERE id=1").first(),{headers:{"Cache-Control":"no-store"}});
    }
    if (action === "image-reports") return imageReports(url);
    if (action === "message-reports") return messageReports(url);
    if (action === "users") {
      if (!identity.isAdmin) return fail("Přístup administrátora je vyžadován.", 403);
      return dashboardUsers(url);
    }
    if (action === "images") return dashboardImages(url);
    if (action === "user-stats") { if (!identity.isAdmin) return fail("Přístup administrátora je vyžadován.", 403); return userStats(url); }
    if (action === "user-posts") { if (!identity.isAdmin) return fail("Přístup administrátora je vyžadován.", 403); return userPosts(url); }
    if (action === "settings") {
      if (!identity.isAdmin) return fail("Přístup administrátora je vyžadován.", 403);
      const setting = await env.DB.prepare("SELECT int_value,updated_at FROM app_runtime_settings WHERE setting_key='post_reveal_delay_days' LIMIT 1").first<{ int_value: number | null; updated_at: string | null }>();
      const days = Number(setting?.int_value);
      return Response.json({ days: Number.isInteger(days) && days >= 1 ? days : 3, updated_at: setting?.updated_at ?? null });
    }
    if (action !== "alerts") return fail("Administrátorská akce není platná.", 400);
    const [admin, moderator, images, messages] = await Promise.all([
      identity.isAdmin ? env.DB.prepare("SELECT COUNT(*) count FROM messages m JOIN message_threads t ON t.id=m.thread_id JOIN message_thread_participants p ON p.thread_id=t.id WHERE t.thread_kind='admin_support' AND p.user_id=? AND m.sender_user_id<>? AND m.id>COALESCE(p.last_read_message_id,0)").bind(identity.userId, identity.userId).first<{ count: number }>() : Promise.resolve({ count: 0 }),
      env.DB.prepare("SELECT COUNT(*) count FROM messages m JOIN message_threads t ON t.id=m.thread_id JOIN message_thread_participants p ON p.thread_id=t.id WHERE t.thread_kind='moderator_outreach' AND p.user_id=? AND m.sender_user_id<>? AND m.id>COALESCE(p.last_read_message_id,0)").bind(identity.userId, identity.userId).first<{ count: number }>(),
      env.DB.prepare("SELECT COUNT(*) count FROM image_reports WHERE status='open'").first<{ count: number }>(),
      env.DB.prepare("SELECT COUNT(*) count FROM message_thread_reports WHERE status='open'").first<{ count: number }>(),
    ]);
    const counts = { adminSupportUnread: Number(admin?.count ?? 0), moderatorOutreachUnread: Number(moderator?.count ?? 0), imageReportsOpen: Number(images?.count ?? 0), messageReportsOpen: Number(messages?.count ?? 0) };
    const summaries = [
      ...(counts.adminSupportUnread ? [{ kind: "admin_support", total_count: counts.adminSupportUnread, user_count: 0, latest_at: null, href: "/admin/admin-messages", latest_actor: null }] : []),
      ...(counts.moderatorOutreachUnread ? [{ kind: "moderator_outreach", total_count: counts.moderatorOutreachUnread, user_count: 0, latest_at: null, href: "/admin/moderator-messages", latest_actor: null }] : []),
      ...(counts.imageReportsOpen ? [{ kind: "image_report", total_count: counts.imageReportsOpen, user_count: 0, latest_at: null, href: "/admin/reports", latest_actor: null }] : []),
      ...(counts.messageReportsOpen ? [{ kind: "message_report", total_count: counts.messageReportsOpen, user_count: 0, latest_at: null, href: "/admin/message-reports", latest_actor: null }] : []),
    ];
    return Response.json({ summaries, counts });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return fail(error.message, 503);
    return fail("Administrátorská data se nepodařilo načíst.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const identity = await staff(request);
    if (!identity) return fail("Přístup správce je vyžadován.", 403);
    const body = await request.json() as Record<string, unknown>;
    const reportId = Number(body.reportId);
    const action = body.action === "confirm" ? "accepted" : body.action === "reject" ? "rejected" : null;
    const kind = body.kind === "image" || body.kind === "message" ? body.kind : null;
    const note = typeof body.adminNote === "string" ? body.adminNote.trim().slice(0, 2000) || null : null;
    const resource = body.resource;
    if(resource==="levels"){
      if(!identity.isAdmin||request.headers.get("origin")!==new URL(request.url).origin)return fail("Přístup odepřen.",403);
      const rules=body.rules as Record<string,number>;
      if(!rules||!validRules(rules))return fail("Neplatné nastavení.",400);
      const keys=Object.keys(fields);
      await env.DB.prepare("UPDATE aw_rules SET "+keys.map(k=>k+"=?").join(",")+" WHERE id=1").bind(...keys.map(k=>rules[k])).run();
      return Response.json({ok:true});
    }
    if (resource === "password") return fail("Správce zatím nemůže měnit heslo v Cloudflare režimu. Použijte budoucí e-mailový reset hesla.", 501);
    if (resource === "settings") {
      if (!identity.isAdmin) return fail("Přístup administrátora je vyžadován.", 403);
      const days = Number(body.days);
      if (!Number.isInteger(days) || days < 1 || days > 365) return fail("Počet dní musí být mezi 1 a 365.", 400);
      await env.DB.prepare("INSERT INTO app_runtime_settings (setting_key,int_value,updated_at,updated_by) VALUES ('post_reveal_delay_days',?,CURRENT_TIMESTAMP,?) ON CONFLICT(setting_key) DO UPDATE SET int_value=excluded.int_value,updated_at=CURRENT_TIMESTAMP,updated_by=excluded.updated_by").bind(days, identity.userId).run();
      return Response.json({ ok: true, days });
    }
    if (resource === "users") {
      if (!identity.isAdmin) return fail("Přístup administrátora je vyžadován.", 403);
      const userId = typeof body.userId === "string" ? body.userId : "";
      if (!userId || userId === identity.userId && (body.accountStatus === "suspended" || body.method === "DELETE")) return fail("Administrátor nemůže zablokovat nebo smazat sám sebe.", 400);
      if (body.method === "DELETE") {
        await env.DB.prepare("DELETE FROM auth_users WHERE id=?").bind(userId).run();
        return Response.json({ ok: true });
      }
      const role = body.role;
      const status = body.accountStatus;
      if (role !== undefined && role !== "user" && role !== "admin" && role !== "moderator") return fail("Role není platná.", 400);
      if (status !== undefined && status !== "active" && status !== "suspended") return fail("Stav účtu není platný.", 400);
      const patch = await env.DB.prepare("UPDATE user_profiles SET role=COALESCE(?,role),super_user=COALESCE(?,super_user),account_status=COALESCE(?,account_status),suspended_at=CASE WHEN ?='suspended' THEN CURRENT_TIMESTAMP WHEN ?='active' THEN NULL ELSE suspended_at END,suspension_reason=CASE WHEN ?='suspended' THEN ? WHEN ?='active' THEN NULL ELSE suspension_reason END WHERE user_id=?").bind(role ?? null, typeof body.superUser === "boolean" ? Number(body.superUser) : null, status ?? null, status ?? null, status ?? null, status ?? null, typeof body.suspensionReason === "string" ? body.suspensionReason.trim().slice(0, 1000) || null : null, status ?? null, userId).run();
      if (!patch.meta.changes) return fail("Uživatel nebyl nalezen.", 404);
      return Response.json({ ok: true });
    }
    if (resource === "images") {
      const imageId = Number(body.imageId);
      if (!Number.isInteger(imageId) || imageId <= 0) return fail("Fotka není platná.", 400);
      if (body.method === "DELETE") {
        const image = await env.DB.prepare("SELECT storage_path,storage_path_medium,storage_path_thumb FROM images WHERE id=? LIMIT 1").bind(imageId).first<{ storage_path: string; storage_path_medium: string | null; storage_path_thumb: string | null }>();
        if (!image) return fail("Fotka nebyla nalezena.", 404);
        await env.DB.prepare("DELETE FROM images WHERE id=?").bind(imageId).run();
        await Promise.all([image.storage_path, image.storage_path_medium, image.storage_path_thumb].filter(Boolean).map((path) => env.PHOTOS.delete("post-images/" + path)));
        return Response.json({ ok: true });
      }
      if (body.verified !== undefined) {
        await env.DB.prepare("UPDATE images SET verified_at=?,verified_by=? WHERE id=?").bind(body.verified ? new Date().toISOString() : null, body.verified ? identity.userId : null, imageId).run();
        return Response.json({ ok: true });
      }
      if (body.hidden !== undefined) {
        const hidden = Boolean(body.hidden);
        await env.DB.prepare("UPDATE images SET hidden_by_admin=?,hidden_by_admin_at=?,hidden_by_admin_by=? WHERE id=?").bind(Number(hidden), hidden ? new Date().toISOString() : null, hidden ? identity.userId : null, imageId).run();
        return Response.json({ ok: true });
      }
      const takenAt = typeof body.takenAt === "string" ? body.takenAt.slice(0, 10) : null;
      const comment = body.comment === undefined ? null : typeof body.comment === "string" ? body.comment.trim().slice(0, 2000) || null : null;
      await env.DB.prepare("UPDATE images SET taken_at=COALESCE(?,taken_at),include_in_global_aw=COALESCE(?,include_in_global_aw),comment=COALESCE(?,comment) WHERE id=?").bind(takenAt, typeof body.includeInGlobalAw === "boolean" ? Number(body.includeInGlobalAw) : null, comment, imageId).run();
      return Response.json({ ok: true });
    }
    if (!kind || !action || !Number.isInteger(reportId) || reportId <= 0) return fail("Neplatná administrátorská akce.", 400);
    const now = new Date().toISOString();
    if (kind === "image") {
      const report = await env.DB.prepare("SELECT image_id,status FROM image_reports WHERE id=? LIMIT 1").bind(reportId).first<{ image_id: number; status: string }>();
      if (!report) return fail("Report nebyl nalezen.", 404);
      if (report.status !== "open") return fail("Report už byl vyřešen.", 409);
      await env.DB.batch([env.DB.prepare("UPDATE image_reports SET status=?,reviewed_at=?,reviewed_by=?,admin_note=? WHERE id=?").bind(action, now, identity.userId, note, reportId), ...(action === "accepted" ? [env.DB.prepare("UPDATE images SET hidden_by_admin=1,hidden_by_admin_at=?,hidden_by_admin_by=? WHERE id=?").bind(now, identity.userId, report.image_id)] : [])]);
    } else {
      const report = await env.DB.prepare("SELECT status FROM message_thread_reports WHERE id=? LIMIT 1").bind(reportId).first<{ status: string }>();
      if (!report) return fail("Report nebyl nalezen.", 404);
      if (report.status !== "open") return fail("Report už byl vyřešen.", 409);
      await env.DB.prepare("UPDATE message_thread_reports SET status=?,reviewed_at=?,reviewed_by=?,admin_note=? WHERE id=?").bind(action, now, identity.userId, note, reportId).run();
    }
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return fail(error.message, 503);
    return fail("Administrátorská akce se nepodařila uložit.", 500);
  }
}
