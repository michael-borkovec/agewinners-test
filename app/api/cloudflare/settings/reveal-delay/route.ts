/** Return the D1-configured content reveal delay without touching Supabase. */
import { env } from "cloudflare:workers";
export const runtime = "edge";
const fallback = 10;
export async function GET() {
  try {
    const row = await env.DB.prepare("SELECT int_value FROM app_runtime_settings WHERE setting_key='post_reveal_delay_days'").first<{ int_value: number | null }>();
    const days = Number(row?.int_value);
    return Response.json({ days: Number.isFinite(days) && days >= 1 ? Math.trunc(days) : fallback });
  } catch (cause) {
    console.error(JSON.stringify({ message: "cloudflare_reveal_delay_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return Response.json({ days: fallback });
  }
}
