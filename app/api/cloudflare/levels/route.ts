/** Session-scoped results, private history and opt-in sharing. */
import { env } from "cloudflare:workers";
import {
  getCloudflareSession,
  getCloudflareReadSession,
} from "@/lib/cloudflare/runtime-auth";
import { syncLevels, levelHistory } from "@/lib/cloudflare/levels";
import { bankEnabled } from "@/lib/cloudflare/bank-id";
export const runtime = "edge";
export async function GET(request: Request) {
  const s = await getCloudflareReadSession(request);
  if (!s) return new Response(null, { status: 401 });
  const id = s.user.id;
  if (
    !(await env.DB.prepare(
      "SELECT 1 FROM user_profiles WHERE user_id=? AND account_status='active'",
    )
      .bind(id)
      .first())
  )
    return new Response(null, { status: 403 });
  await syncLevels(env.DB, id);
  const data = await env.DB.prepare("SELECT * FROM aw_chances WHERE user_id=?")
    .bind(id)
    .first();
  return Response.json(
    { data, history: await levelHistory(env.DB, id), bank: bankEnabled() },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(request: Request) {
  const s = await getCloudflareSession(request);
  if (!s || request.headers.get("origin") !== new URL(request.url).origin)
    return new Response(null, { status: 403 });
  const body = (await request.json().catch(() => null)) as {
    publish?: boolean;
  } | null;
  if (typeof body?.publish !== "boolean")
    return new Response(null, { status: 400 });
  const r = await env.DB.prepare(
    "UPDATE aw_members SET publish_history=? WHERE user_id=? AND EXISTS(SELECT 1 FROM user_profiles p WHERE p.user_id=aw_members.user_id AND account_status='active')",
  )
    .bind(+body.publish, s.user.id)
    .run();
  return Response.json(
    { ok: r.meta.changes === 1 },
    { status: r.meta.changes === 1 ? 200 : 409 },
  );
}
