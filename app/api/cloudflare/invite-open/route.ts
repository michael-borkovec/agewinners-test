/** Aggregate visible registration landings without storing recipient identifiers. */
import { env } from "cloudflare:workers";
import { slugOf, sourceOf } from "@/lib/social/sources";
export const runtime = "edge";
export async function POST(request: Request) {
  if (
    request.headers.get("origin") !== new URL(request.url).origin ||
    !request.headers.get("content-type")?.startsWith("application/json")
  )
    return new Response(null, { status: 403 });
  const body = (await request.json().catch(() => null)) as {
    slug?: unknown;
    source?: unknown;
  } | null;
  const slug = slugOf(body?.slug);
  if (slug)
    await env.DB.prepare(
      `INSERT INTO referral_opens(user_id,source,opens)
 SELECT c.user_id,?,1 FROM referral_codes c JOIN user_profiles p ON p.user_id=c.user_id
 WHERE c.slug=? AND p.account_status='active'
 ON CONFLICT(user_id,source) DO UPDATE SET opens=opens+1`,
    )
      .bind(sourceOf(body?.source), slug)
      .run();
  return new Response(null, { status: 204 });
}
