/**
 * Experimental D1 endpoint for submitting one authenticated age guess.
 * Validates a bounded request and delegates visibility and AW invariants to D1.
 */

import { syncLevels } from "@/lib/cloudflare/levels";
import { env } from "cloudflare:workers";
import {
  CloudflareAuthUnavailableError,
  getCloudflareReadSession, getCloudflareSession,
} from "@/lib/cloudflare/runtime-auth";
import {
  CloudflareGuessError,
  createCloudflareAgeGuess,
} from "@/lib/cloudflare/guess-repository";

export const runtime = "edge";

const MAX_BODY_BYTES = 2_048;

type GuessRequest = {
  imageId?: unknown;
  guessedAge?: unknown;
  isAnonymous?: unknown;
};

function positiveImageIds(value: string | null) {
  return [...new Set((value ?? "").split(",").map((item) => Number(item)).filter((item) => Number.isInteger(item) && item > 0))].slice(0, 100);
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    const url = new URL(request.url);
    const action = url.searchParams.get("action");

    if (action === "mine") {
      const imageIds = positiveImageIds(url.searchParams.get("imageIds"));
      if (imageIds.length === 0) return Response.json({ guesses: {} });
      const placeholders = imageIds.map(() => "?").join(",");
      const rows = await env.DB.prepare(`SELECT image_id, guessed_age FROM (SELECT image_id, guessed_age, ROW_NUMBER() OVER (PARTITION BY image_id ORDER BY created_at DESC, id DESC) AS position FROM age_guesses WHERE guesser_user_id = ? AND image_id IN (${placeholders})) WHERE position = 1`).bind(session.user.id, ...imageIds).all<{ image_id: number; guessed_age: number }>();
      return Response.json({ guesses: Object.fromEntries(rows.results.map((row) => [row.image_id, row.guessed_age])) });
    }

    if (action === "details") {
      const imageId = Number(url.searchParams.get("imageId"));
      if (!Number.isInteger(imageId) || imageId <= 0) return Response.json({ error: "Fotka není platná." }, { status: 400 });
      const image = await env.DB.prepare("SELECT uploader_user_id FROM images WHERE id = ?").bind(imageId).first<{ uploader_user_id: string }>();
      if (!image || image.uploader_user_id !== session.user.id) return Response.json({ error: "Detaily tipů nejsou dostupné." }, { status: 404 });
      const rows = await env.DB.prepare(`SELECT guess.image_id AS imageId, CASE WHEN guess.is_anonymous = 1 THEN NULL ELSE guess.guesser_user_id END AS userId, guess.is_anonymous AS isAnonymous, CASE WHEN guess.is_anonymous = 1 THEN NULL ELSE profile.display_name END AS displayName, CASE WHEN guess.is_anonymous = 1 THEN NULL ELSE profile.avatar_url END AS avatarUrl, CASE WHEN guess.is_anonymous = 1 THEN NULL ELSE personal.bio_contacts END AS bio, guess.guessed_age AS guessedAge, guess.created_at AS createdAt FROM age_guesses guess LEFT JOIN user_profiles profile ON profile.user_id = guess.guesser_user_id LEFT JOIN user_profile_personal personal ON personal.user_id = guess.guesser_user_id WHERE guess.image_id = ? ORDER BY guess.created_at DESC, guess.id DESC LIMIT 1000`).bind(imageId).all<Record<string, unknown>>();
      return Response.json({ guesses: rows.results.map((row) => ({ ...row, isAnonymous: Number(row.isAnonymous) === 1 })) });
    }

    return Response.json({ error: "Neplatný požadavek." }, { status: 400 });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return Response.json({ error: error.message }, { status: 503 });
    console.error(JSON.stringify({ message: "cloudflare_age_guess_read_failed", error: error instanceof Error ? error.message : "Unknown error" }));
    return Response.json({ error: "Tipy se nepodařilo načíst." }, { status: 500 });
  }
}

async function readGuessRequest(request: Request): Promise<GuessRequest> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    throw new CloudflareGuessError("invalid_input", "Požadavek je příliš velký.");
  }

  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new CloudflareGuessError("invalid_input", "Požadavek nemá platný formát.");
  }
  return body as GuessRequest;
}

export async function POST(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) {
      return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    }

    const body = await readGuessRequest(request);
    if (typeof body.imageId !== "number" || typeof body.guessedAge !== "number") {
      throw new CloudflareGuessError(
        "invalid_input",
        "Tipovaný věk nebo fotografie nejsou platné.",
      );
    }
    if (body.isAnonymous !== undefined && typeof body.isAnonymous !== "boolean") {
      throw new CloudflareGuessError("invalid_input", "Volba anonymního tipu není platná.");
    }

    const guess = await createCloudflareAgeGuess(env.DB, {
      trustedUserId: session.user.id,
      imageId: body.imageId,
      guessedAge: body.guessedAge,
      ...(typeof body.isAnonymous === "boolean"
        ? { isAnonymous: body.isAnonymous }
        : {}),
    });

    await syncLevels(env.DB,session.user.id).catch(()=>console.error("aw_level_sync_deferred"));
    return Response.json({ guess }, { status: 201 });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) {
      return Response.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof CloudflareGuessError) {
      const status =
        error.code === "not_accessible"
          ? 404
          : error.code === "duplicate" || error.code === "invalid_state"
            ? 409
            : 400;
      return Response.json({ error: error.message, code: error.code }, { status });
    }
    if (error instanceof SyntaxError) {
      return Response.json({ error: "Požadavek nemá platný formát." }, { status: 400 });
    }

    console.error(
      JSON.stringify({
        message: "cloudflare_age_guess_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return Response.json({ error: "Tip se nepodařilo uložit." }, { status: 500 });
  }
}
