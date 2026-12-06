/**
 * File purpose
 * - Return complete, privacy-safe cards for the authenticated Cloudflare feed.
 * - Related APIs, components, or modules
 *   - lib/cloudflare/feed-repository.ts
 *   - lib/cloudflare/post-card-repository.ts
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession } from "@/lib/cloudflare/runtime-auth";
import { getCloudflareFeedBatch } from "@/lib/cloudflare/feed-repository";
import { hydrateCloudflareFeedCards } from "@/lib/cloudflare/post-card-repository";

export const runtime = "edge";

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    const url = new URL(request.url);
    const requested = Number(url.searchParams.get("limit") ?? 8);
    const limit = Number.isFinite(requested) ? Math.max(1, Math.min(50, Math.trunc(requested))) : 8;
    const hiddenMode = url.searchParams.get("hiddenMode");
    const candidates = await getCloudflareFeedBatch(env.DB, {
      trustedUserId: session.user.id,
      limit,
      tags: url.searchParams.getAll("tag").slice(0, 20),
      hiddenMode: hiddenMode === "include" || hiddenMode === "only" ? hiddenMode : "exclude",
    });
    return Response.json({ cards: await hydrateCloudflareFeedCards(env.DB, session.user.id, candidates) });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return Response.json({ error: error.message }, { status: 503 });
    console.error(JSON.stringify({ message: "cloudflare_feed_cards_failed", error: error instanceof Error ? error.message : "Unknown error" }));
    return Response.json({ error: "Feed se nepodařilo načíst." }, { status: 500 });
  }
}
