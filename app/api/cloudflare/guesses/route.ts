/**
 * Experimental D1 endpoint for submitting one authenticated age guess.
 * Validates a bounded request and delegates visibility and AW invariants to D1.
 */

import { env } from "cloudflare:workers";
import {
  CloudflareAuthUnavailableError,
  getCloudflareSession,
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
