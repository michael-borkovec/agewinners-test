/**
 * File purpose
 * - Read and change AW challenges with D1-derived ownership and visibility checks.
 * - Never expose a private goal unless the owner, a privileged viewer, or its explicit publication allows it.
 * - Related APIs, components, or modules
 *   - lib/api/challenges.ts
 *   - app/challenges/[challengeId]/page.tsx
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";

type Row = Record<string, unknown>;
const fail = (error: string, status: number) => Response.json({ error }, { status });
const date = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
const tag = (value: unknown) => typeof value === "string" && /^[a-z0-9-]{1,40}$/.test(value) ? value : null;
const visibility = (value: unknown) => value === "everyone" || value === "contacts" ? value : "private";
const privileged = (viewer: Row | null) => Number(viewer?.super_user) === 1 || viewer?.role === "admin" || viewer?.role === "moderator";

function map(row: Row, owner: Row | null = null, canReadPrivate = false) {
  const result: Row = { ...row, include_experimental_images: Number(row.include_experimental_images) === 1, owner: owner ? { display_name: owner.display_name ?? null, avatar_url: owner.avatar_url ?? null } : null };
  if (!canReadPrivate && result.private_goal_visibility !== "everyone") result.private_goal = null;
  return result;
}
async function isConnected(viewerId: string, ownerId: string) {
  if (viewerId === ownerId) return true;
  return Boolean(await env.DB.prepare("SELECT 1 FROM connections WHERE status='accepted' AND ((user_id_a=? AND user_id_b=?) OR (user_id_b=? AND user_id_a=?)) LIMIT 1").bind(viewerId, ownerId, viewerId, ownerId).first());
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const viewer = await env.DB.prepare("SELECT role,super_user FROM user_profiles WHERE user_id=? AND account_status='active'").bind(session.user.id).first<Row>();
    if (!viewer) return fail("Účet není aktivní.", 403);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      const rows = await env.DB.prepare("SELECT * FROM aw_challenges WHERE owner_user_id=? ORDER BY created_at DESC").bind(session.user.id).all<Row>();
      return Response.json({ challenges: rows.results.map((row) => map(row, null, true)) });
    }
    const row = await env.DB.prepare("SELECT * FROM aw_challenges WHERE id=?").bind(id).first<Row>();
    if (!row) return Response.json({ challenge: null });
    const isOwner = String(row.owner_user_id) === session.user.id;
    const isPrivileged = privileged(viewer);
    const connected = !isOwner && !isPrivileged ? await isConnected(session.user.id, String(row.owner_user_id)) : false;
    const allowed = isOwner || isPrivileged || row.visibility === "everyone" || (row.visibility === "contacts" && connected);
    if (!allowed) return Response.json({ challenge: null });
    const owner = await env.DB.prepare("SELECT display_name,avatar_url FROM user_profiles WHERE user_id=? AND account_status='active'").bind(row.owner_user_id).first<Row>();
    if (!owner) return Response.json({ challenge: null });
    return Response.json({ challenge: map(row, owner, isOwner || isPrivileged) });
  } catch (error) {
    return fail(error instanceof CloudflareAuthUnavailableError ? error.message : "Výzvy se nepodařilo načíst.", error instanceof CloudflareAuthUnavailableError ? 503 : 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const input = await request.json() as Row;
    const title = typeof input.title === "string" ? input.title.trim().slice(0, 160) : "";
    const start = date(input.startDate);
    const target = date(input.targetDate);
    const scope = input.photoScope === "challenge_tag" ? "challenge_tag" : "auto_period";
    const challengeTag = scope === "challenge_tag" ? tag(input.challengeTag) : null;
    const score = Number(input.targetAwScoreNormPct);
    if (!title || !start || !target || target < start || !Number.isFinite(score) || (scope === "challenge_tag" && !challengeTag)) return fail("Údaje výzvy nejsou platné.", 400);
    if (challengeTag && await env.DB.prepare("SELECT 1 FROM aw_challenges WHERE owner_user_id=? AND challenge_tag=? LIMIT 1").bind(session.user.id, challengeTag).first()) return fail("Tenhle tag výzvy už používáš.", 409);
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO aw_challenges(id,owner_user_id,title,public_message,private_goal,private_goal_visibility,visibility,status,start_date,target_date_original,target_date_current,baseline_aw_score_norm_pct,target_aw_score_norm_pct,photo_scope,challenge_tag,include_experimental_images) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id, session.user.id, title, typeof input.publicMessage === "string" ? input.publicMessage.trim().slice(0, 3000) || null : null, typeof input.privateGoal === "string" ? input.privateGoal.trim().slice(0, 3000) || null : null, input.privateGoalVisibility === "everyone" ? "everyone" : "private", visibility(input.visibility), "active", start, target, target, Number.isFinite(Number(input.baselineAwScoreNormPct)) ? Number(input.baselineAwScoreNormPct) : null, score, scope, challengeTag, input.includeExperimentalImages === true ? 1 : 0).run();
    const row = await env.DB.prepare("SELECT * FROM aw_challenges WHERE id=?").bind(id).first<Row>();
    return Response.json({ challenge: map(row ?? {}, null, true) }, { status: 201 });
  } catch (error) {
    return fail(error instanceof CloudflareAuthUnavailableError ? error.message : "Výzvu se nepodařilo uložit.", error instanceof CloudflareAuthUnavailableError ? 503 : 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const input = await request.json() as Row;
    const id = typeof input.id === "string" ? input.id : "";
    const current = await env.DB.prepare("SELECT * FROM aw_challenges WHERE id=? AND owner_user_id=?").bind(id, session.user.id).first<Row>();
    if (!current) return fail("Výzva nebyla nalezena.", 404);
    const title = typeof input.title === "string" ? input.title.trim().slice(0, 160) : String(current.title);
    const target = date(input.targetDateCurrent) ?? String(current.target_date_current);
    if (!title || target < String(current.target_date_current)) return fail("Termín aktivní výzvy lze pouze prodloužit.", 400);
    await env.DB.prepare("UPDATE aw_challenges SET title=?,private_goal=?,private_goal_visibility=?,visibility=?,target_date_current=?,include_experimental_images=?,updated_at=CURRENT_TIMESTAMP,extended_at=CASE WHEN ?>target_date_current THEN CURRENT_TIMESTAMP ELSE extended_at END WHERE id=? AND owner_user_id=?").bind(title, typeof input.privateGoal === "string" ? input.privateGoal.trim().slice(0, 3000) || null : null, input.privateGoalVisibility === "everyone" ? "everyone" : "private", visibility(input.visibility), target, input.includeExperimentalImages === true ? 1 : 0, target, id, session.user.id).run();
    const row = await env.DB.prepare("SELECT * FROM aw_challenges WHERE id=?").bind(id).first<Row>();
    return Response.json({ challenge: map(row ?? {}, null, true) });
  } catch (error) {
    return fail(error instanceof CloudflareAuthUnavailableError ? error.message : "Výzvu se nepodařilo uložit.", error instanceof CloudflareAuthUnavailableError ? 503 : 500);
  }
}
