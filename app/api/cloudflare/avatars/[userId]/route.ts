/**
 * Serve a profile avatar from private R2 after validating the active viewer and profile.
 * Related APIs: Cloudflare profile, network, messages and comment responses.
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function GET(request: Request, context: { params: Promise<{ userId: string }> }) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);

    const userId = (await context.params).userId;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
      return fail("Profil není platný.", 400);
    }

    const row = await env.DB.prepare(`SELECT target.avatar_storage_path
      FROM user_profiles viewer
      JOIN user_profiles target ON target.user_id = ?
      WHERE viewer.user_id = ? AND viewer.account_status = 'active' AND target.account_status = 'active'
      LIMIT 1`).bind(userId, session.user.id).first<{ avatar_storage_path: string | null }>();
    if (!row?.avatar_storage_path) return fail("Avatar nebyl nalezen.", 404);

    const object = await env.PHOTOS.get(`avatars/${row.avatar_storage_path}`);
    if (!object) return fail("Soubor avataru nebyl nalezen.", 404);
    return new Response(object.body, {
      headers: {
        "Content-Type": object.httpMetadata?.contentType ?? "image/jpeg",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_avatar_read_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Avatar se nepodařilo načíst.", 500);
  }
}
