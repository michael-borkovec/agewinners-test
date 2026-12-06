/**
 * File purpose
 * - Read and change AW challenges with D1-derived ownership and visibility checks.
 * - Never expose a private goal unless the owner, a privileged viewer, or its explicit publication allows it.
 * - Related APIs, components, or modules
 *   - lib/api/challenges.ts
 *   - app/challenges/[challengeId]/page.tsx
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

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
function daysBetween(from: string, to: string) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, Math.round((end - start) / 86_400_000)) : null;
}
async function ownChallengeStats(userId: string) {
  const [challengeRows, imageRows, tagRows, relationRows] = await Promise.all([
    env.DB.prepare("SELECT * FROM aw_challenges WHERE owner_user_id=? ORDER BY created_at DESC").bind(userId).all<Row>(),
    env.DB.prepare("SELECT id,taken_at,include_in_global_aw FROM images WHERE uploader_user_id=?").bind(userId).all<Row>(),
    env.DB.prepare("SELECT tag,image_id FROM image_tags WHERE image_id IN (SELECT id FROM images WHERE uploader_user_id=?)").bind(userId).all<Row>(),
    env.DB.prepare("SELECT pi.post_id,pi.image_id FROM post_images pi JOIN posts p ON p.id=pi.post_id WHERE p.author_user_id=?").bind(userId).all<Row>(),
  ]);
  const tagsByImage = new Map<number, Set<string>>();
  for (const row of tagRows.results) {
    const id = Number(row.image_id); const value = String(row.tag ?? "");
    if (!Number.isSafeInteger(id) || !value) continue;
    (tagsByImage.get(id) ?? tagsByImage.set(id, new Set()).get(id)!).add(value);
  }
  const postsByImage = new Map<number, Set<number>>();
  for (const row of relationRows.results) {
    const imageId = Number(row.image_id); const postId = Number(row.post_id);
    if (!Number.isSafeInteger(imageId) || !Number.isSafeInteger(postId)) continue;
    (postsByImage.get(imageId) ?? postsByImage.set(imageId, new Set()).get(imageId)!).add(postId);
  }
  const today = new Date().toISOString().slice(0, 10);
  return challengeRows.results.map((challenge) => {
    const matched = new Set<number>();
    for (const image of imageRows.results) {
      const imageId = Number(image.id); if (!Number.isSafeInteger(imageId)) continue;
      if (challenge.photo_scope === "challenge_tag") {
        if (challenge.challenge_tag && tagsByImage.get(imageId)?.has(String(challenge.challenge_tag))) matched.add(imageId);
        continue;
      }
      const takenAt = String(image.taken_at ?? "").slice(0, 10);
      if (!takenAt || takenAt < String(challenge.start_date) || takenAt > String(challenge.target_date_current)) continue;
      if (Number(image.include_in_global_aw) === 0 && Number(challenge.include_experimental_images) !== 1) continue;
      matched.add(imageId);
    }
    const posts = new Set<number>();
    for (const imageId of matched) for (const postId of postsByImage.get(imageId) ?? []) posts.add(postId);
    return { challenge: map(challenge, null, true), imageCount: matched.size, postCount: posts.size, daysTotal: daysBetween(String(challenge.start_date), String(challenge.target_date_current)), daysElapsed: today <= String(challenge.start_date) ? 0 : daysBetween(String(challenge.start_date), today), daysRemaining: today >= String(challenge.target_date_current) ? 0 : daysBetween(today, String(challenge.target_date_current)) };
  });
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const viewer = await env.DB.prepare("SELECT role,super_user FROM user_profiles WHERE user_id=? AND account_status='active'").bind(session.user.id).first<Row>();
    if (!viewer) return fail("Účet není aktivní.", 403);
    const id = new URL(request.url).searchParams.get("id");
    if (!id && new URL(request.url).searchParams.get("action") === "stats") return Response.json({ rows: await ownChallengeStats(session.user.id) });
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
    if (input.action === "applyTag") {
      const challengeId = typeof input.challengeId === "string" ? input.challengeId : "";
      const postId = Number(input.postId);
      if (!challengeId || !Number.isSafeInteger(postId) || postId < 1) return fail("Údaje pro označení fotek nejsou platné.", 400);
      const challenge = await env.DB.prepare("SELECT photo_scope,challenge_tag FROM aw_challenges WHERE id=? AND owner_user_id=?").bind(challengeId, session.user.id).first<Row>();
      if (!challenge || challenge.photo_scope !== "challenge_tag" || !challenge.challenge_tag) return fail("Tag lze použít jen u vlastní výzvy s vyplněným tagem.", 400);
      const images = await env.DB.prepare("SELECT pi.image_id FROM post_images pi JOIN posts p ON p.id=pi.post_id JOIN images i ON i.id=pi.image_id WHERE pi.post_id=? AND p.author_user_id=? AND i.uploader_user_id=?").bind(postId, session.user.id, session.user.id).all<Row>();
      if (!images.results.length) return Response.json({ count: 0 });
      const statements = images.results.map((row) => env.DB.prepare("INSERT OR IGNORE INTO image_tags(image_id,tag) VALUES(?,?)").bind(Number(row.image_id), String(challenge.challenge_tag)));
      const results = await env.DB.batch(statements);
      return Response.json({ count: results.reduce((total, result) => total + Number(result.meta.changes ?? 0), 0) });
    }
    if (input.action === "createTag") {
      const challengeId = typeof input.challengeId === "string" ? input.challengeId : "";
      const challengeTag = tag(input.challengeTag);
      if (!challengeId || !challengeTag) return fail("Tag výzvy není platný.", 400);
      const existing = await env.DB.prepare("SELECT id FROM aw_challenges WHERE id=? AND owner_user_id=? AND challenge_tag IS NULL").bind(challengeId, session.user.id).first();
      if (!existing) return fail("Tag lze vytvořit jen pro vlastní výzvu bez existujícího tagu.", 400);
      const conflict = await env.DB.prepare("SELECT 1 FROM aw_challenges WHERE owner_user_id=? AND challenge_tag=? AND id<>? LIMIT 1").bind(session.user.id, challengeTag, challengeId).first();
      if (conflict) return fail("Tenhle tag výzvy už používáš.", 409);
      await env.DB.prepare("UPDATE aw_challenges SET challenge_tag=?,photo_scope=CASE WHEN ?=1 THEN 'challenge_tag' ELSE photo_scope END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND owner_user_id=?").bind(challengeTag, input.switchToChallengeTagScope === true ? 1 : 0, challengeId, session.user.id).run();
      const row = await env.DB.prepare("SELECT * FROM aw_challenges WHERE id=?").bind(challengeId).first<Row>();
      return Response.json({ challenge: map(row ?? {}, null, true) });
    }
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
