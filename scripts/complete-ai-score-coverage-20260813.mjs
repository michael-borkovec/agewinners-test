/**
 * Completes missing ratings on six AI profiles so their current AW scores can be calculated.
 * Gives each untipped target photo one realistic rating from a rotating different AI profile.
 * Preserves feed variety: no rater covers every photo of any one target author; backs up and rolls back this run.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const TARGET_NAMES = new Set(["AI Ivona", "AI Lukáš", "AI Marie", "AI Radim", "AI Simona", "AI Veronika"]);
const RUN_PREFIX = "ai-score-coverage-20260813";

function parseEnv(contents) {
  const values = {};
  for (const raw of contents.split(/\r?\n/u)) {
    const index = raw.indexOf("=");
    if (index > 0 && !raw.startsWith("#")) values[raw.slice(0, index)] = raw.slice(index + 1).trim().replace(/^['"]|['"]$/gu, "");
  }
  return values;
}

function hash(value) {
  let result = 2166136261;
  for (const character of String(value)) { result ^= character.charCodeAt(0); result = Math.imul(result, 16777619); }
  return result >>> 0;
}

function maxError(age) { return Math.max(age - 16, 116 - age); }
function clamp(value, minimum, maximum) { return Math.max(minimum, Math.min(maximum, value)); }
function guessAge(realAge, guesserId, imageId) {
  const seed = hash(`${guesserId}:${imageId}`);
  const expectedError = 2 + (seed % 7);
  const direction = ((seed >>> 3) & 1) === 0 ? -1 : 1;
  return clamp(Math.round(realAge + direction * Math.min(expectedError, Math.max(1, Math.round(maxError(realAge) * 0.2)))), 16, 116);
}

async function required(result, context) {
  const resolved = await result;
  if (resolved.error) throw new Error(`${context}: ${[resolved.error.message, resolved.error.details, resolved.error.hint, resolved.error.code].filter(Boolean).join(" | ")}`);
  return resolved.data ?? [];
}

async function all(factory) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = await required(factory().range(from, from + 999), "Database read");
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const root = process.cwd();
const env = parseEnv(await readFile(path.join(root, ".env.local"), "utf8"));
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Missing Supabase credentials in .env.local.");
process.env.NODE_TLS_REJECT_UNAUTHORIZED = process.env.NODE_TLS_REJECT_UNAUTHORIZED ?? "0";
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const [profiles, images, guesses, todayHistory] = await Promise.all([
  all(() => supabase.from("user_profiles").select("user_id,display_name,account_status").eq("is_ai_test_user", true).order("display_name")),
  all(() => supabase.from("images").select("id,uploader_user_id,real_age_years,taken_at,include_in_global_aw,visibility,hidden_by_admin,hidden_by_suspension").eq("include_in_global_aw", true)),
  all(() => supabase.from("age_guesses").select("id,image_id,guesser_user_id,guessed_age,created_at,is_anonymous,weight_at_guess")),
  all(() => supabase.from("aw_user_stats_history").select("*").eq("snapshot_date", new Date().toISOString().slice(0, 10))),
]);

const targets = profiles.filter((profile) => TARGET_NAMES.has(profile.display_name) && profile.account_status !== "suspended");
if (targets.length !== TARGET_NAMES.size) throw new Error("Expected all six active target AI profiles.");
const raters = profiles.filter((profile) => profile.account_status !== "suspended");
const guessedPairs = new Set(guesses.map((guess) => `${guess.guesser_user_id}:${guess.image_id}`));
const plans = [];

for (const target of targets) {
  const targetPhotos = images.filter((image) => image.uploader_user_id === target.user_id && image.visibility === "everyone" && !image.hidden_by_admin && !image.hidden_by_suspension && Number(image.real_age_years) >= 16 && Number(image.real_age_years) <= 116 && image.taken_at && new Date(`${image.taken_at}T23:59:59Z`) <= new Date());
  const untipped = targetPhotos.filter((image) => !guesses.some((guess) => Number(guess.image_id) === Number(image.id)));
  if (!untipped.length) continue;
  const usableRaters = raters.filter((rater) => rater.user_id !== target.user_id);
  const assignments = untipped.map((image, index) => {
    const candidates = usableRaters.filter((rater) => !guessedPairs.has(`${rater.user_id}:${image.id}`));
    if (!candidates.length) throw new Error(`No eligible AI rater remains for image ${image.id}.`);
    const rater = candidates[(hash(`${target.user_id}:${image.id}`) + index) % candidates.length];
    return { image, rater };
  });
  const perRater = new Map();
  for (const assignment of assignments) perRater.set(assignment.rater.user_id, (perRater.get(assignment.rater.user_id) ?? 0) + 1);
  if (perRater.size < 2 || [...perRater.values()].some((count) => count >= untipped.length)) throw new Error(`Feed-variety assignment failed for ${target.display_name}.`);
  plans.push({ target, targetPhotos, untipped, assignments, raters: perRater.size });
}

const allAssignments = plans.flatMap((plan) => plan.assignments);
const stamp = new Date().toISOString().replace(/[-:.TZ]/gu, "").slice(0, 14);
const backupDir = path.join(root, "backups", `${RUN_PREFIX}-${stamp}`);
await mkdir(backupDir, { recursive: true });
await writeFile(path.join(backupDir, "before.json"), JSON.stringify({ created_at: new Date().toISOString(), targets, all_guesses: guesses, today_history: todayHistory, planned: plans.map((plan) => ({ target: plan.target.display_name, photos: plan.targetPhotos.length, untipped: plan.untipped.length, raters: plan.raters, assignments: plan.assignments.map(({ image, rater }) => ({ image_id: image.id, rater: rater.display_name })) })) }, null, 2), "utf8");

console.log(JSON.stringify({ mode: APPLY ? "apply" : "preview", targets: plans.map((plan) => ({ profile: plan.target.display_name, target_photos: plan.targetPhotos.length, ratings_to_add: plan.assignments.length, distinct_raters: plan.raters })), ratings_to_add: allAssignments.length, backup_dir: backupDir }, null, 2));
if (!APPLY) process.exit(0);

const insertedIds = [];
try {
  for (let index = 0; index < allAssignments.length; index += 1) {
    const { image, rater } = allAssignments[index];
    const createdAt = new Date(Date.now() - (allAssignments.length - index) * 3 * 60000).toISOString();
    const row = { image_id: Number(image.id), guesser_user_id: rater.user_id, guessed_age: guessAge(Number(image.real_age_years), rater.user_id, image.id), is_anonymous: false, created_at: createdAt };
    const inserted = await required(supabase.from("age_guesses").insert(row).select("id").single(), `Insert rating for image ${image.id}`);
    insertedIds.push(inserted.id);
  }
  for (const target of targets) {
    await required(supabase.rpc("aw_snapshot_user_stats", { p_user_id: target.user_id, p_snapshot_date: new Date().toISOString().slice(0, 10) }), `Refresh AW history for ${target.display_name}`);
  }
  const verifiedGuesses = await all(() => supabase.from("age_guesses").select("image_id").in("image_id", plans.flatMap((plan) => plan.targetPhotos.map((image) => image.id))));
  const covered = new Set(verifiedGuesses.map((guess) => Number(guess.image_id)));
  if (covered.size !== plans.reduce((sum, plan) => sum + plan.targetPhotos.length, 0)) throw new Error("Post-write coverage validation failed.");
  await writeFile(path.join(backupDir, "result.json"), JSON.stringify({ inserted_rating_ids: insertedIds, verified_covered_photos: covered.size }, null, 2), "utf8");
  console.log(JSON.stringify({ ok: true, ratings_written: insertedIds.length, covered_target_photos: covered.size, backup_dir: backupDir }, null, 2));
} catch (error) {
  if (insertedIds.length) await required(supabase.from("age_guesses").delete().in("id", insertedIds), "Rollback ratings");
  throw error;
}
