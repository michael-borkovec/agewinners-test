/**
 * Seeds a small, realistic recent activity sample for active AI test profiles.
 *
 * Each AI profile receives one login-history event and ten accurate guesses on
 * already-tipped photos belonging to ten different AI profiles. It intentionally
 * leaves real-user data and never-tipped feed-reserve photos untouched.
 *
 * Run without arguments for a preview. Use --apply to write changes.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const VERIFY = process.argv.includes("--verify");
const GUESSES_PER_USER = 10;
const PAGE_SIZE = 1000;
const BACKUP_DIR = path.join("backups", "seed-recent-ai-activity");
const activityDate = new Date().toISOString().slice(0, 10);
const SESSION_PREFIX = `seeded-ai-activity-${activityDate}-`;

function readEnvFile(file) {
  const values = {};
  for (const rawLine of readFileSync(file, "utf8").split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 0) continue;
    values[line.slice(0, separator).trim()] = line.slice(separator + 1).trim().replace(/^['"]|['"]$/gu, "");
  }
  return values;
}

async function must(result) {
  const resolved = await result;
  if (resolved.error) throw new Error(resolved.error.message);
  return resolved.data ?? [];
}

async function fetchAll(queryFactory) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const page = await must(queryFactory().range(from, from + PAGE_SIZE - 1));
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

function hash(value) {
  let result = 0;
  for (const char of String(value)) result = (result * 31 + char.charCodeAt(0)) >>> 0;
  return result;
}

function guessFor(image, guesserId) {
  const realAge = Number(image.real_age_years);
  const offset = (hash(`${guesserId}:${image.id}`) % 5) - 2;
  return Math.max(16, Math.min(116, Math.round(realAge + offset)));
}

const env = readEnvFile(".env.local");
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("V .env.local chybí přístupové údaje Supabase.");
}

if (process.env.AW_ALLOW_INSECURE_TLS === "1") process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const [allAiProfiles, images, guesses, existingSeedLogins] = await Promise.all([
  fetchAll(() =>
    supabase
      .from("user_profiles")
      .select("user_id, display_name, account_status, aw_guesses_count, aw_accuracy_sum, is_ai_test_user")
      .eq("is_ai_test_user", true)
      .order("display_name"),
  ),
  fetchAll(() =>
    supabase
      .from("images")
      .select("id, uploader_user_id, real_age_years, guesses_count, hidden_by_admin, hidden_by_suspension")
      .not("uploader_user_id", "is", null)
      .gte("real_age_years", 16)
      .lte("real_age_years", 116)
      .gt("guesses_count", 0)
      .eq("hidden_by_admin", false)
      .eq("hidden_by_suspension", false)
      .order("guesses_count", { ascending: true })
      .order("id", { ascending: true }),
  ),
  fetchAll(() =>
    supabase
      .from("age_guesses")
      .select("id, guesser_user_id, image_id, created_at, weight_at_guess"),
  ),
  fetchAll(() =>
    supabase
      .from("user_login_events")
      .select("user_id, session_id, logged_in_at")
      .like("session_id", `${SESSION_PREFIX}%`),
  ),
]);

const profiles = allAiProfiles.filter((profile) => profile.account_status !== "suspended");

if (VERIFY) {
  const imageById = new Map(images.map((image) => [Number(image.id), image]));
  const aiUserIds = new Set(profiles.map((profile) => String(profile.user_id)));
  const verification = existingSeedLogins.map((login) => {
    const loginAtMs = new Date(login.logged_in_at).getTime();
    const expectedTimes = new Set(
      Array.from({ length: GUESSES_PER_USER }, (_, index) =>
        new Date(loginAtMs + (2 + index * 2) * 60_000).toISOString(),
      ),
    );
    const matchingGuesses = guesses.filter(
      (guess) =>
        String(guess.guesser_user_id) === String(login.user_id) &&
        expectedTimes.has(new Date(guess.created_at).toISOString()),
    );
    const owners = matchingGuesses.map((guess) => String(imageById.get(Number(guess.image_id))?.uploader_user_id));
    const validWeights = matchingGuesses.every((guess) => Number.isFinite(Number(guess.weight_at_guess)));
    const aiOwnersOnly = owners.every((ownerId) => aiUserIds.has(ownerId) && ownerId !== String(login.user_id));
    return {
      user_id: login.user_id,
      guesses: matchingGuesses.length,
      distinct_photo_owners: new Set(owners).size,
      valid_weights: validWeights,
      ai_owners_only: aiOwnersOnly,
      ok:
        matchingGuesses.length === GUESSES_PER_USER &&
        new Set(owners).size === GUESSES_PER_USER &&
        validWeights &&
        aiOwnersOnly,
    };
  });
  const ok =
    existingSeedLogins.length === profiles.length &&
    profiles.length > 0 &&
    verification.every((item) => item.ok);
  console.log(JSON.stringify({
    mode: "verify",
    ok,
    active_ai_profiles: profiles.length,
    seeded_logins: existingSeedLogins.length,
    verified_guesses: verification.reduce((sum, item) => sum + item.guesses, 0),
    per_user: verification,
  }, null, 2));
  process.exit(ok ? 0 : 1);
}

const alreadyGuessed = new Set(guesses.map((guess) => `${guess.guesser_user_id}:${guess.image_id}`));
const aiUserIds = new Set(profiles.map((profile) => String(profile.user_id)));
const plannedGuesses = [];
const plannedByUser = [];

for (const profile of profiles) {
  const userId = String(profile.user_id);
  const selected = [];
  const ownerCounts = new Map();

  for (const image of images) {
    if (selected.length >= GUESSES_PER_USER) break;
    const ownerId = String(image.uploader_user_id);
    if (!aiUserIds.has(ownerId) || ownerId === userId) continue;
    if (alreadyGuessed.has(`${userId}:${image.id}`)) continue;

    const alreadyForOwner = ownerCounts.get(ownerId) ?? 0;
    if (alreadyForOwner >= 1) continue;

    selected.push({
      image_id: Number(image.id),
      guesser_user_id: userId,
      guessed_age: guessFor(image, userId),
      is_anonymous: false,
    });
    ownerCounts.set(ownerId, alreadyForOwner + 1);
  }

  plannedGuesses.push(...selected);
  plannedByUser.push({
    user_id: userId,
    display_name: profile.display_name ?? userId,
    guesses: selected,
  });
  if (selected.length < GUESSES_PER_USER) {
    console.warn(`Pouze ${selected.length}/${GUESSES_PER_USER} tipů pro ${profile.display_name ?? userId}.`);
  }
}

const incompletePlans = plannedByUser.filter((plan) => plan.guesses.length !== GUESSES_PER_USER);

console.log(JSON.stringify({
  mode: APPLY ? "apply" : "preview",
  profiles: profiles.length,
  planned_login_events: profiles.length,
  planned_guesses: plannedGuesses.length,
  existing_seed_logins_today: existingSeedLogins.length,
  per_user: plannedByUser.map((plan) => ({
    display_name: plan.display_name,
    guesses: plan.guesses.length,
    distinct_photo_owners: new Set(
      plan.guesses.map((guess) => images.find((image) => Number(image.id) === guess.image_id)?.uploader_user_id),
    ).size,
  })),
  sample: plannedGuesses.slice(0, 8),
}, null, 2));

if (!APPLY) process.exit(0);

if (existingSeedLogins.length > 0) {
  throw new Error(`Dnešní sada již byla spuštěna (${existingSeedLogins.length} přihlášení). Zápis zastaven.`);
}
if (profiles.length === 0 || incompletePlans.length > 0) {
  throw new Error(
    `Nelze bezpečně zapsat neúplnou sadu: ${profiles.length} profilů, ${incompletePlans.length} neúplných plánů.`,
  );
}
if (plannedGuesses.length !== profiles.length * GUESSES_PER_USER) {
  throw new Error("Počet plánovaných hodnocení neodpovídá počtu AI profilů × 10.");
}

const now = new Date();
const loginRows = profiles.map((profile, index) => {
  const loginAt = new Date(now.getTime() - (45 + index * 47) * 60_000);
  return {
    user_id: profile.user_id,
    session_id: `${SESSION_PREFIX}${index + 1}`,
    source: "historical_activity",
    logged_in_at: loginAt.toISOString(),
  };
});

const loginByUserId = new Map(loginRows.map((row) => [String(row.user_id), row]));
for (const userPlan of plannedByUser) {
  const loginAtMs = new Date(loginByUserId.get(userPlan.user_id).logged_in_at).getTime();
  userPlan.guesses.forEach((guess, index) => {
    guess.created_at = new Date(loginAtMs + (2 + index * 2) * 60_000).toISOString();
  });
}

mkdirSync(BACKUP_DIR, { recursive: true });
const backupPath = path.join(BACKUP_DIR, `before-${now.toISOString().replace(/[:.]/gu, "-")}.json`);
writeFileSync(
  backupPath,
  JSON.stringify(
    {
      created_at: now.toISOString(),
      scope: "active AI test profiles only",
      profiles,
      login_rows: loginRows,
      planned_guesses: plannedGuesses,
    },
    null,
    2,
  ),
  "utf8",
);
console.log(`Backup: ${backupPath}`);

const { error: loginError } = await supabase
  .from("user_login_events")
  .upsert(loginRows, { onConflict: "user_id,session_id", ignoreDuplicates: true });
if (loginError) throw new Error(`Login activity: ${loginError.message}`);

let insertedGuesses = 0;
for (const guess of plannedGuesses) {
  const { error } = await supabase.from("age_guesses").insert(guess);
  if (error) throw new Error(`Tip na fotografii ${guess.image_id}: ${error.message}`);
  insertedGuesses += 1;
}

console.log(JSON.stringify({
  login_events_written: loginRows.length,
  guesses_written: insertedGuesses,
  backup_path: backupPath,
}, null, 2));
