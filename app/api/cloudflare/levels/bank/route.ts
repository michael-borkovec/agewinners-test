/** Start and finish authenticated age verification, with no codes in redirect URLs. */
import { getCloudflareSession } from "@/lib/cloudflare/runtime-auth";
import { bankFlow } from "@/lib/cloudflare/bank-id";
export const runtime = "edge";
async function handle(request: Request) {
  const url = new URL(request.url),
    start = request.method === "POST";
  if (start && request.headers.get("origin") !== url.origin)
    return new Response(null, { status: 403 });
  const s = await getCloudflareSession(request);
  if (!s) return new Response(null, { status: 401 });
  let target: URL;
  try {
    target = await bankFlow(s.user.id, url, start);
  } catch {
    target = new URL("/stats?section=power-score&bank=failed", url);
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: target.href,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
export const GET = handle;
export const POST = handle;
