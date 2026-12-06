/**
 * Accepts public demo password requests and emails the registration notice recipient.
 */
import { env } from "cloudflare:workers";
import { sendDemoPasswordRequest } from "@/lib/cloudflare/email";

export const runtime = "edge";

const contactPattern = /^[^\s@<>,";:]+@[^\s@<>,";:.]+(?:\.[^\s@<>,";:.]+)+$/u;

export async function POST(request: Request) {
  const origin = request.headers.get("Origin");
  if (origin !== new URL(request.url).origin) return new Response(null, { status: 403 });

  const bindings = env as typeof env & {
    DEMO_REQUEST_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  };

  try {
    const limiter = bindings.DEMO_REQUEST_LIMITER;
    if (!limiter) return new Response(null, { status: 503 });
    const limit = await limiter.limit({ key: request.headers.get("CF-Connecting-IP") ?? "local" });
    if (!limit.success) return new Response(null, { status: 429, headers: { "Retry-After": "60" } });

    const body: unknown = await request.json().catch(() => null);
    const email = body && typeof body === "object" && "email" in body && typeof body.email === "string"
      ? body.email.trim()
      : "";
    if (email.length > 254 || !contactPattern.test(email)) return new Response(null, { status: 400 });

    await sendDemoPasswordRequest(email);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Demo password request delivery failed", error instanceof Error ? error.message : "Unknown error");
    return new Response(null, { status: 503 });
  }
}
