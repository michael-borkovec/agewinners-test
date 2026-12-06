/** Serve a private R2 image only after the Worker rechecks its current D1 visibility. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession } from "@/lib/cloudflare/runtime-auth";

import { serveCloudflarePhoto } from "@/lib/cloudflare/media-repository";
export const runtime = "edge";
function fail(message: string, status: number) { return Response.json({ error: message }, { status }); }

export async function GET(request: Request, context: { params: Promise<{ imageId: string }> }) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const imageId = Number((await context.params).imageId);
    if (!Number.isSafeInteger(imageId) || imageId < 1) return fail("Fotka není platná.", 400);
    const size = new URL(request.url).searchParams.get("size");
    return await serveCloudflarePhoto(env.DB, env.PHOTOS, session.user.id, imageId, size);
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_media_read_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Fotku se nepodařilo načíst.", 500);
  }
}
