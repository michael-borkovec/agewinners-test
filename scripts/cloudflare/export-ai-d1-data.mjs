/**
 * Export AI-only or all AgeWinners accounts and related rows from Supabase for D1.
 * The --all mode is a private production-migration snapshot: it preserves IDs and
 * application data, but intentionally excludes Supabase passwords and sessions.
 */

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { createClient } from "@supabase/supabase-js";
import { profileTableForColumn } from "./profile-schema.mjs";

const root = process.cwd();
const exportAll = process.argv.includes("--all");
const schemaPath = path.join(root, "cloudflare", "d1", "migrations", "0001_aw_schema.generated.sql");
const outputDir = path.join(root, "cloudflare", "d1", "data");

function readEnv(file) {
  const values = {};
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const split = line.indexOf("=");
    if (split < 0) continue;
    values[line.slice(0, split).trim()] = line
      .slice(split + 1)
      .trim()
      .replace(/^['"]|['"]$/gu, "");
  }
  return values;
}

async function must(request, label) {
  const result = await request;
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data ?? [];
}

async function fetchAll(queryFactory, label, pageSize = 1000) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const page = await must(queryFactory().range(from, from + pageSize - 1), label);
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

async function fetchIn(table, column, values, supabase, chunkSize = 100) {
  if (values.length === 0) return [];
  const rows = [];
  for (let index = 0; index < values.length; index += chunkSize) {
    const chunk = values.slice(index, index + chunkSize);
    rows.push(
      ...(await fetchAll(
        () => supabase.from(table).select("*").in(column, chunk),
        `${table}.${column}`,
      )),
    );
  }
  return rows;
}

function idSet(rows, column = "id") {
  return new Set(rows.map((row) => String(row[column])));
}

function has(set, value) {
  return value !== null && value !== undefined && set.has(String(value));
}

function allPresent(set, ...values) {
  return values.every((value) => value === null || value === undefined || has(set, value));
}

function scrubUserReferences(row, userColumns, aiUserIds) {
  const copy = { ...row };
  for (const column of userColumns) {
    if (copy[column] !== null && copy[column] !== undefined && !has(aiUserIds, copy[column])) {
      copy[column] = null;
    }
  }
  return copy;
}

function splitSqlDefinitions(body) {
  const definitions = [];
  let current = "";
  let depth = 0;
  let quote = null;

  for (const character of body) {
    if (quote) {
      current += character;
      if (character === quote) quote = null;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      current += character;
    } else if (character === "(") {
      depth += 1;
      current += character;
    } else if (character === ")") {
      depth -= 1;
      current += character;
    } else if (character === "," && depth === 0) {
      definitions.push(current.trim());
      current = "";
    } else {
      current += character;
    }
  }
  if (current.trim()) definitions.push(current.trim());
  return definitions;
}

function schemaColumns(schema) {
  const result = new Map();
  for (const match of schema.matchAll(/CREATE TABLE\s+"?(\w+)"?\s*\(([\s\S]*?)\);/giu)) {
    const columns = splitSqlDefinitions(match[2])
      .filter((line) => line && !/^(PRIMARY|UNIQUE|FOREIGN|CONSTRAINT)\b/iu.test(line))
      .map((line) => line.match(/^"?([\w]+)"?/u)?.[1])
      .filter(Boolean);
    result.set(match[1], columns);
  }
  return result;
}

function toD1Value(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "object") return JSON.stringify(value);
  return value;
}

function sqlValue(value) {
  const converted = toD1Value(value);
  if (converted === null) return "NULL";
  if (typeof converted === "number") {
    if (!Number.isFinite(converted)) throw new Error(`Non-finite number cannot be exported: ${converted}`);
    return String(converted);
  }
  return `'${String(converted).replaceAll("'", "''")}'`;
}

function canonicalHash(rows) {
  const stable = rows
    .map((row) => Object.fromEntries(Object.entries(row).sort(([a], [b]) => a.localeCompare(b))))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return createHash("sha256").update(JSON.stringify(stable)).digest("hex");
}

function asInsert(table, rows, columnsByTable) {
  if (rows.length === 0) return "";
  const allowed = columnsByTable.get(table);
  if (!allowed) throw new Error(`D1 schema is missing table ${table}.`);
  const columns = allowed.filter((column) => rows.some((row) => Object.hasOwn(row, column)));
  if (columns.length === 0) throw new Error(`No exportable columns for ${table}.`);
  const prefix = `INSERT INTO ${table} (${columns.join(", ")}) VALUES\n`;
  // Migration 0003 creates a minimal profile as a side effect of importing a
  // Better Auth user. Historical imports must enrich that placeholder rather
  // than failing or replacing (which would risk cascading deletes).
  const conflictClause = table === "user_profiles"
    ? ` ON CONFLICT(user_id) DO UPDATE SET ${columns.filter((column) => column !== "user_id").map((column) => `${column} = excluded.${column}`).join(", ")}`
    : "";
  const statements = [];
  let batch = [];
  let batchLength = prefix.length;
  for (const row of rows) {
    const tuple = `(${columns.map((column) => sqlValue(row[column])).join(", ")})`;
    if (batch.length > 0 && batchLength + tuple.length + 3 > 50_000) {
      statements.push(`${prefix}${batch.join(",\n")}${conflictClause};`);
      batch = [];
      batchLength = prefix.length;
    }
    batch.push(tuple);
    batchLength += tuple.length + 3;
  }
  if (batch.length > 0) statements.push(`${prefix}${batch.join(",\n")}${conflictClause};`);
  return statements.join("\n\n");
}

function splitProfiles(profiles, columnsByTable) {
  const result = {
    user_profiles: [],
    user_profile_personal: [],
    user_profile_contacts: [],
    user_profile_preferences: [],
  };
  for (const profile of profiles) {
    const parts = Object.fromEntries(Object.keys(result).map((table) => [table, { user_id: profile.user_id }]));
    for (const [column, value] of Object.entries(profile)) {
      if (column === "user_id") continue;
      const table = profileTableForColumn(column);
      if (columnsByTable.get(table)?.includes(column)) parts[table][column] = value;
    }
    for (const [table, row] of Object.entries(parts)) result[table].push(row);
  }
  return result;
}

function anonymizeLoginSessions(rows) {
  return rows.map((row) => ({
    ...row,
    session_id: `legacy-${createHash("sha256").update(String(row.session_id)).digest("hex").slice(0, 32)}`,
  }));
}

if (!existsSync(schemaPath)) throw new Error(`D1 schema was not found: ${schemaPath}`);
const env = readEnv(path.join(root, ".env.local"));
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error(".env.local must contain NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
}

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const columnsByTable = schemaColumns(readFileSync(schemaPath, "utf8"));
const sourceProfiles = await fetchAll(
  () => {
    const query = supabase.from("user_profiles").select("*");
    return exportAll ? query.order("user_id") : query.eq("is_ai_test_user", true).order("user_id");
  },
  exportAll ? "All profiles" : "AI profiles",
);
if (sourceProfiles.length === 0) {
  throw new Error(exportAll ? "No profiles were found; refusing to create an empty production migration." : "No AI profiles were found; refusing to create an empty migration.");
}

const aiUserIds = idSet(sourceProfiles, "user_id");
const aiIds = [...aiUserIds];
// Mutable AW aggregates are rebuilt from the exported source guesses by D1
// triggers. Importing their Supabase values first would count every guess twice.
const exportProfiles = sourceProfiles.map((row) => ({
  ...scrubUserReferences(row, ["suspended_by"], aiUserIds),
  aw_guesses_count: 0,
  aw_accuracy_sum: 0,
}));
const authUsers = [];
for (const userId of aiIds) {
  const result = await supabase.auth.admin.getUserById(userId);
  if (result.error || !result.data?.user) throw new Error(`Auth user ${userId} could not be read.`);
  const user = result.data.user;
  const profile = exportProfiles.find((row) => row.user_id === userId);
  if (!user.email) throw new Error(`Auth user ${userId} has no email address.`);
  authUsers.push({
    id: user.id,
    name: profile?.display_name ?? user.user_metadata?.name ?? user.email?.split("@")[0] ?? "AgeWinners uživatel",
    email: user.email,
    email_verified: user.email_confirmed_at ? 1 : 0,
    image: profile?.avatar_url ?? null,
    created_at: user.created_at,
    updated_at: user.updated_at ?? user.created_at,
    legacy_supabase_id: user.id,
    must_reset_password: 1,
  });
}

const [albums, images, posts, challenges] = await Promise.all([
  fetchIn("albums", "owner_user_id", aiIds, supabase),
  fetchIn("images", "uploader_user_id", aiIds, supabase),
  fetchIn("posts", "author_user_id", aiIds, supabase),
  fetchIn("aw_challenges", "owner_user_id", aiIds, supabase),
]);
const albumIds = idSet(albums);
const imageIds = idSet(images);
const postIds = idSet(posts);
const challengeIds = idSet(challenges);
const exportImages = images.map((row) => ({
  ...scrubUserReferences(row, ["verified_by", "hidden_by_admin_by"], aiUserIds),
  guesses_count: 0,
  avg_guessed_age: null,
  aw_age_image: null,
}));

const storyCandidates = await fetchIn("post_stories", "author_user_id", aiIds, supabase);
const stories = storyCandidates
  .filter((row) => has(postIds, row.post_id))
  .map((row) => scrubUserReferences(row, ["hidden_by_moderation_by"], aiUserIds));
const storyIds = idSet(stories);

const participantCandidates = await fetchIn("message_thread_participants", "user_id", aiIds, supabase);
const candidateThreadIds = [...idSet(participantCandidates, "thread_id")];
const allCandidateParticipants = await fetchIn("message_thread_participants", "thread_id", candidateThreadIds, supabase);
const participantsByThread = new Map();
for (const row of allCandidateParticipants) {
  const key = String(row.thread_id);
  const rows = participantsByThread.get(key) ?? [];
  rows.push(row);
  participantsByThread.set(key, rows);
}
const threadIds = new Set(
  [...participantsByThread.entries()]
    .filter(([, rows]) => rows.length > 0 && rows.every((row) => has(aiUserIds, row.user_id)))
    .map(([threadId]) => threadId),
);
const messageThreads = (await fetchIn("message_threads", "id", [...threadIds], supabase)).filter((row) =>
  allPresent(aiUserIds, row.connection_user_id_a, row.connection_user_id_b, row.subject_user_id, row.created_by_user_id),
);
const retainedThreadIds = idSet(messageThreads);
const threadParticipants = allCandidateParticipants.filter((row) => has(retainedThreadIds, row.thread_id));
const messages = (await fetchIn("messages", "thread_id", [...retainedThreadIds], supabase)).filter((row) =>
  has(aiUserIds, row.sender_user_id),
);
const messageIds = idSet(messages);

const commentCandidates = await fetchIn("comments", "author_user_id", aiIds, supabase);
const comments = commentCandidates.filter(
  (row) =>
    (row.post_id == null || has(postIds, row.post_id)) &&
    (row.image_id == null || has(imageIds, row.image_id)) &&
    (row.story_id == null || has(storyIds, row.story_id)) &&
    (row.post_id != null || row.image_id != null || row.story_id != null),
);
const commentIds = idSet(comments);
for (const row of comments) if (row.parent_comment_id != null && !has(commentIds, row.parent_comment_id)) row.parent_comment_id = null;

const data = {
  auth_users: authUsers,
  ...(splitProfiles(exportProfiles, columnsByTable)),
  sources: await fetchAll(() => supabase.from("sources").select("*").order("id"), "sources"),
  articles: await fetchAll(() => supabase.from("articles").select("*").order("id"), "articles"),
  article_ai_results: await fetchAll(() => supabase.from("article_ai_results").select("*").order("id"), "article_ai_results"),
  app_runtime_settings: (await fetchAll(() => supabase.from("app_runtime_settings").select("*").order("setting_key"), "app_runtime_settings"))
    .map((row) => scrubUserReferences(row, ["updated_by"], aiUserIds)),
  albums,
  images: exportImages,
  posts: posts.map((row) => ({
    ...row,
    cover_image_id: has(imageIds, row.cover_image_id) ? row.cover_image_id : null,
    album_id: has(albumIds, row.album_id) ? row.album_id : null,
  })),
  aw_challenges: challenges,
  post_albums: (await fetchIn("post_albums", "post_id", [...postIds], supabase)).filter((row) => has(albumIds, row.album_id)),
  age_guesses: (await fetchIn("age_guesses", "guesser_user_id", aiIds, supabase)).filter((row) => has(imageIds, row.image_id)),
  album_images: (await fetchIn("album_images", "album_id", [...albumIds], supabase)).filter((row) => has(imageIds, row.image_id)),
  aw_challenge_images: (await fetchIn("aw_challenge_images", "challenge_id", [...challengeIds], supabase)).filter((row) => has(imageIds, row.image_id)),
  aw_user_stats_history: await fetchIn("aw_user_stats_history", "user_id", aiIds, supabase),
  blocked_users: (await fetchIn("blocked_users", "blocker_user_id", aiIds, supabase)).filter((row) => has(aiUserIds, row.blocked_user_id)),
  comments,
  comment_reports: (await fetchIn("comment_reports", "reporter_user_id", aiIds, supabase))
    .filter((row) => has(commentIds, row.comment_id))
    .map((row) => scrubUserReferences(row, ["reviewed_by"], aiUserIds)),
  connection_requests: (await fetchIn("connection_requests", "requester_id", aiIds, supabase)).filter((row) => has(aiUserIds, row.target_id)),
  connections: (await fetchIn("connections", "user_id_a", aiIds, supabase)).filter(
    (row) => has(aiUserIds, row.user_id_b) && has(aiUserIds, row.requested_by),
  ),
  follows: (await fetchIn("follows", "follower_id", aiIds, supabase)).filter((row) => has(aiUserIds, row.following_id)),
  hidden_images: (await fetchIn("hidden_images", "user_id", aiIds, supabase)).filter((row) => has(imageIds, row.image_id)),
  hidden_posts: (await fetchIn("hidden_posts", "user_id", aiIds, supabase)).filter((row) => has(postIds, row.post_id)),
  image_aw_directions: await fetchIn("image_aw_directions", "image_id", [...imageIds], supabase),
  image_likes: (await fetchIn("image_likes", "user_id", aiIds, supabase)).filter((row) => has(imageIds, row.image_id)),
  image_moderation_events: (await fetchIn("image_moderation_events", "uploader_user_id", aiIds, supabase)).filter(
    (row) => has(aiUserIds, row.moderator_user_id) && has(imageIds, row.image_id),
  ),
  image_reports: (await fetchIn("image_reports", "reporter_user_id", aiIds, supabase))
    .filter((row) => has(imageIds, row.image_id))
    .map((row) => scrubUserReferences(row, ["reviewed_by"], aiUserIds)),
  image_tags: await fetchIn("image_tags", "image_id", [...imageIds], supabase),
  message_threads: messageThreads,
  message_thread_participants: threadParticipants,
  messages,
  message_reactions: (await fetchIn("message_reactions", "user_id", aiIds, supabase)).filter((row) => has(messageIds, row.message_id)),
  message_thread_reports: (await fetchIn("message_thread_reports", "reporter_user_id", aiIds, supabase))
    .filter((row) => has(retainedThreadIds, row.thread_id))
    .map((row) => scrubUserReferences(row, ["reviewed_by"], aiUserIds)),
  notifications: exportAll ? await fetchAll(() => supabase.from("notifications").select("*").order("created_at"), "notifications") : [],
  post_images: (await fetchIn("post_images", "post_id", [...postIds], supabase)).filter((row) => has(imageIds, row.image_id)),
  post_reports: (await fetchIn("post_reports", "reporter_user_id", aiIds, supabase))
    .filter((row) => has(postIds, row.post_id))
    .map((row) => scrubUserReferences(row, ["reviewed_by"], aiUserIds)),
  post_stories: stories,
  post_story_images: (await fetchIn("post_story_images", "story_id", [...storyIds], supabase)).filter((row) => has(aiUserIds, row.uploader_user_id)),
  post_story_likes: (await fetchIn("post_story_likes", "user_id", aiIds, supabase)).filter((row) => has(storyIds, row.story_id)),
  post_story_reports: (await fetchIn("post_story_reports", "reporter_user_id", aiIds, supabase))
    .filter((row) => has(storyIds, row.story_id))
    .map((row) => scrubUserReferences(row, ["reviewed_by"], aiUserIds)),
  post_views: (await fetchIn("post_views", "viewer_user_id", aiIds, supabase)).filter((row) => has(postIds, row.post_id)),
  profile_visits: (await fetchIn("profile_visits", "viewer_user_id", aiIds, supabase)).filter((row) => has(aiUserIds, row.viewed_user_id)),
  referral_codes: await fetchIn("referral_codes", "user_id", aiIds, supabase),
  referrals: (await fetchIn("referrals", "referrer_user_id", aiIds, supabase)).filter((row) => has(aiUserIds, row.referred_user_id)),
  user_contacts: (await fetchIn("user_contacts", "user_id", aiIds, supabase)).filter((row) => has(aiUserIds, row.contact_user_id)),
  user_daily_logins: await fetchIn("user_daily_logins", "user_id", aiIds, supabase),
  user_login_events: anonymizeLoginSessions(await fetchIn("user_login_events", "user_id", aiIds, supabase)),
  user_presence: await fetchIn("user_presence", "user_id", aiIds, supabase),
  user_registration_orders: await fetchIn("user_registration_orders", "user_id", aiIds, supabase),
  wellbeing_daily_entries: await fetchIn("wellbeing_daily_entries", "user_id", aiIds, supabase),
  wellbeing_plan_entries: await fetchIn("wellbeing_plan_entries", "user_id", aiIds, supabase),
};

const orderedTables = [
  "auth_users", "sources", "articles", "article_ai_results", "app_runtime_settings",
  "user_profiles", "user_profile_personal", "user_profile_contacts", "user_profile_preferences",
  "albums", "images", "posts", "aw_challenges", "post_albums", "album_images", "post_images",
  "age_guesses", "aw_challenge_images", "aw_user_stats_history", "comments", "comment_reports", "connection_requests",
  "connections", "follows", "blocked_users", "hidden_images", "hidden_posts", "image_aw_directions",
  "image_likes", "image_reports", "image_moderation_events", "image_tags", "post_stories",
  "post_story_images", "post_story_likes", "post_story_reports", "post_reports", "post_views",
  "message_threads", "message_thread_participants", "messages", "message_reactions", "message_thread_reports",
  "notifications", "profile_visits", "referral_codes", "referrals", "user_contacts", "user_daily_logins",
  "user_login_events", "user_presence", "user_registration_orders", "wellbeing_daily_entries", "wellbeing_plan_entries",
];
const missingMappings = [...columnsByTable.keys()].filter(
  (table) =>
    !orderedTables.includes(table) &&
    !["auth_sessions", "auth_accounts", "auth_verifications", "auth_rate_limits"].includes(table),
);
if (missingMappings.length > 0) throw new Error(`Unmapped D1 tables: ${missingMappings.join(", ")}`);

const report = {
  generated_at: new Date().toISOString(),
  scope: exportAll ? "All AgeWinners user data and shared reference data" : "AI test users plus non-personal public reference data",
  selected_user_ids: aiIds.sort(),
  counts: Object.fromEntries(orderedTables.map((table) => [table, data[table]?.length ?? 0])),
  sha256: Object.fromEntries(orderedTables.map((table) => [table, canonicalHash(data[table] ?? [])])),
  excluded_or_transformed: [
    exportAll ? "Supabase password hashes are never exported; existing users must reset a password or sign in through a configured provider." : "No real-user auth record or password hash is exported.",
    "Auth sessions, provider accounts and verification tokens are excluded.",
    exportAll ? "Notifications are retained because every referenced user is in scope; their polymorphic entity_id is preserved unchanged." : "Notifications are excluded because entity_id is polymorphic and cannot be proven AI-only safely.",
    exportAll ? "Message threads, relationships, guesses, comments, reports and visits are retained because all profiles are in the migration scope." : "Message threads are retained only when every participant is an AI test user.",
    exportAll ? "Reviewer and moderator references are preserved when their related rows are in scope." : "Relationships, guesses, comments, reports and visits are retained only when every personal endpoint is AI-only.",
    "Login event session identifiers are irreversibly hashed.",
    exportAll ? "Supabase provider accounts are excluded and will be re-established through Cloudflare Better Auth OAuth." : "Reviewer/moderator references to non-AI users are removed or their row is excluded when the field is required.",
    "Mutable profile and image guess aggregates are reset and rebuilt deterministically from exported age_guesses by D1 triggers.",
  ],
};

mkdirSync(outputDir, { recursive: true });
const outputPrefix = exportAll ? "production-export" : "ai-export";
const snapshotPath = path.join(outputDir, `${outputPrefix}.latest.json`);
const sqlPath = path.join(outputDir, `${outputPrefix}.latest.sql`);
const reportPath = path.join(outputDir, `${outputPrefix}-report.latest.json`);
const sql = [
  `/** Private local ${exportAll ? "production" : "AI-only"} D1 import. Generated; do not commit. */`,
  "PRAGMA foreign_keys = OFF;",
  ...orderedTables.map((table) => asInsert(table, data[table] ?? [], columnsByTable)).filter(Boolean),
  "PRAGMA foreign_keys = ON;",
  "",
].join("\n\n");
writeFileSync(snapshotPath, `${JSON.stringify({ report, data }, null, 2)}\n`, "utf8");
writeFileSync(sqlPath, sql, "utf8");
writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ report_path: reportPath, sql_path: sqlPath, ...report }, null, 2));
