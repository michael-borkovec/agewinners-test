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
