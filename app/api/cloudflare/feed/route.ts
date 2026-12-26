/**
 * Experimental authenticated D1 feed endpoint.
 * Parses bounded filters and returns only server-authorized candidate identifiers.
 */

import { env } from "cloudflare:workers";
import {
  CloudflareAuthUnavailableError,
  getCloudflareReadSession,
} from "@/lib/cloudflare/runtime-auth";
import {
  type CloudflareFeedHiddenMode,
  getCloudflareFeedBatch,
} from "@/lib/cloudflare/feed-repository";

export const runtime = "edge";

const ALLOWED_HIDDEN_MODES = new Set<CloudflareFeedHiddenMode>([
  "exclude",
  "include",
  "only",
]);

function parseRequestUrl(request: Request) {
  const url = new URL(request.url);
  const requestedLimit = Number(url.searchParams.get("limit") ?? 10);
  const limit = Number.isFinite(requestedLimit)
    ? Math.max(1, Math.min(50, Math.trunc(requestedLimit)))
    : 10;
  const requestedMode = url.searchParams.get("hiddenMode") as CloudflareFeedHiddenMode | null;
  const hiddenMode = requestedMode && ALLOWED_HIDDEN_MODES.has(requestedMode)
    ? requestedMode
    : "exclude";
  const tags = [...new Set(url.searchParams.getAll("tag").map((tag) => tag.trim()).filter(Boolean))]
    .filter((tag) => tag.length <= 64)
    .slice(0, 20);

  return { limit, hiddenMode, tags };
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) {
      return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    }

    const filters = parseRequestUrl(request);
    const candidates = await getCloudflareFeedBatch(env.DB, {
      trustedUserId: session.user.id,
      ...filters,
    });

    return Response.json({ candidates:candidates.map(({imageId,postId})=>({imageId,postId})) });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) {
      return Response.json({ error: error.message }, { status: 503 });
    }

    console.error(
      JSON.stringify({
        message: "cloudflare_feed_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return Response.json({ error: "Feed se nepodařilo načíst." }, { status: 500 });
  }
}
