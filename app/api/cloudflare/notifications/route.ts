/**
 * Read and acknowledge only the authenticated user's D1 notifications.
 * Notification creation remains a server-side responsibility of domain routes.
 */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
const fail = (error: string, status: number) => Response.json({ error }, { status });

function boundedLimit(value: string | null) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? Math.max(1, Math.min(parsed, 100)) : 50;
}

function asIds(value: unknown) {
  if (!Array.isArray(value)) return null;
  const unique = [...new Set(value.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
  return unique.length <= 100 ? unique : null;
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const url = new URL(request.url);
    if (url.searchParams.get("countOnly") === "1") {
      const row = await env.DB.prepare("SELECT COUNT(*) count FROM notifications WHERE user_id=? AND is_read=0").bind(session.user.id).first<{ count: number }>();
      return Response.json({ count: Number(row?.count ?? 0) });
    }
    const rows = await env.DB.prepare(`SELECT n.id,n.user_id,n.actor_user_id,n.type,n.entity_id,n.entity_bigint_id,n.is_read,n.read_at,n.created_at,
      actor.user_id actor_id,actor.display_name actor_display_name,actor.avatar_url actor_avatar_url,
      request.status entity_status,thread.last_message_preview request_message,image.uploader_user_id image_owner_user_id
      FROM notifications n
      LEFT JOIN user_profiles actor ON actor.user_id=n.actor_user_id
      LEFT JOIN connection_requests request ON request.id=n.entity_id AND n.type='connection_request_received'
      LEFT JOIN message_threads thread ON thread.connection_request_id=n.entity_id AND thread.thread_kind='connection_request_dm'
      LEFT JOIN images image ON image.id=n.entity_bigint_id AND n.type IN ('photo_commented','comment_replied')
      WHERE n.user_id=? ORDER BY n.created_at DESC,n.id DESC LIMIT ?`).bind(session.user.id, boundedLimit(url.searchParams.get("limit"))).all<Record<string, unknown>>();
    const notifications = rows.results.map((row) => ({
      id: Number(row.id), user_id: String(row.user_id), actor_user_id: row.actor_user_id ? String(row.actor_user_id) : null,
      type: String(row.type), entity_id: row.entity_id ? String(row.entity_id) : null,
      entity_bigint_id: row.entity_bigint_id == null ? null : Number(row.entity_bigint_id), is_read: Number(row.is_read) === 1,
      read_at: row.read_at ? String(row.read_at) : null, created_at: String(row.created_at),
      entity_status: row.entity_status ? String(row.entity_status) : null, request_message: row.request_message ? String(row.request_message) : null,
      actor: row.actor_id ? { user_id: String(row.actor_id), display_name: row.actor_display_name ? String(row.actor_display_name) : null, avatar_url: row.actor_avatar_url ? String(row.actor_avatar_url) : null } : null,
      image_owner_user_id: row.image_owner_user_id ? String(row.image_owner_user_id) : null,
    }));
    return Response.json({ notifications });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_notifications_read_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Upozornění se nepodařilo načíst.", 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const body = await request.json() as { notificationIds?: unknown };
    const ids = body.notificationIds == null ? [] : asIds(body.notificationIds);
    if (ids === null) return fail("Seznam upozornění není platný.", 400);
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      await env.DB.prepare(`UPDATE notifications SET is_read=1,read_at=CURRENT_TIMESTAMP WHERE user_id=? AND is_read=0 AND id IN (${placeholders})`).bind(session.user.id, ...ids).run();
    } else {
      await env.DB.prepare("UPDATE notifications SET is_read=1,read_at=CURRENT_TIMESTAMP WHERE user_id=? AND is_read=0").bind(session.user.id).run();
    }
    return Response.json({ ok: true });
  } catch (cause) {
    if (cause instanceof SyntaxError) return fail("Požadavek nemá platný formát.", 400);
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_notifications_ack_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Upozornění se nepodařilo označit jako přečtená.", 500);
  }
}
