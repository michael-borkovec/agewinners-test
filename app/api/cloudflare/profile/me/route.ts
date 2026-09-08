/**
 * Experimental D1 endpoint for the current user's own core profile.
 * Enforces server-derived identity and active-account status before returning data.
 */

import { env } from "cloudflare:workers";
import {
  CloudflareAuthUnavailableError,
  getCloudflareSession,
} from "@/lib/cloudflare/runtime-auth";
import { findCloudflareOwnProfile } from "@/lib/cloudflare/profile-repository";

export const runtime = "edge";

export async function GET(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) {
      return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    }

    const profile = await findCloudflareOwnProfile(env.DB, session.user.id);
    if (!profile) {
      return Response.json({ error: "Profil nebyl nalezen." }, { status: 404 });
    }
    if (profile.accountStatus !== "active") {
      return Response.json({ error: "Účet není aktivní." }, { status: 403 });
    }

    return Response.json({
      user: {
        id: session.user.id,
        email: session.user.email,
        emailVerified: session.user.emailVerified,
      },
      profile,
    });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) {
      return Response.json({ error: error.message }, { status: 503 });
    }

    console.error(
      JSON.stringify({
        message: "cloudflare_profile_me_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return Response.json({ error: "Profil se nepodařilo načíst." }, { status: 500 });
  }
}

const profileColumns = new Set([
  "display_name", "bio", "avatar_url", "gender", "city", "country",
  "default_post_visibility", "default_album_visibility", "default_image_visibility",
  "default_age_reveal_mode", "default_age_reveal_delay_days", "allow_age_visible",
  "allow_connection_requests", "allow_following", "anonymous_guesses_default",
]);

export async function PATCH(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    const body = await request.json() as Record<string, unknown>;
    const update = Object.entries(body).filter(([key, value]) => profileColumns.has(key) && ["string", "number", "boolean"].includes(typeof value));
    if (update.length === 0) return Response.json({ error: "Není co uložit." }, { status: 400 });
    const assignments = update.map(([key]) => `${key} = ?`).join(", ");
    const values = update.map(([, value]) => typeof value === "boolean" ? (value ? 1 : 0) : value);
    await env.DB.prepare(`UPDATE user_profiles SET ${assignments}, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND account_status = 'active'`).bind(...values, session.user.id).run();
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return Response.json({ error: error.message }, { status: 503 });
    if (error instanceof SyntaxError) return Response.json({ error: "Požadavek nemá platný formát." }, { status: 400 });
    return Response.json({ error: "Profil se nepodařilo uložit." }, { status: 500 });
  }
}
