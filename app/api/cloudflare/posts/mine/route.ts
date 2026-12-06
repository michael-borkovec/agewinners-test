/** Own-posts D1 endpoint; identity is derived from the Better Auth session cookie. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession } from "@/lib/cloudflare/runtime-auth";
import { listCloudflareOwnPosts } from "@/lib/cloudflare/post-card-repository";
export const runtime = "edge";
export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get("limit") ?? 12);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    return Response.json({ posts: await listCloudflareOwnPosts(env.DB, session.user.id, limit, offset) });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return Response.json({ error: error.message }, { status: 503 });
    console.error(JSON.stringify({ message: "cloudflare_own_posts_failed", error: error instanceof Error ? error.message : "Unknown error" }));
    return Response.json({ error: "Příspěvky se nepodařilo načíst." }, { status: 500 });
  }
}
