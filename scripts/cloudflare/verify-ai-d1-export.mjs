/**
 * Verify that the generated D1 snapshot contains only approved AI identities.
 * Checks report counts, AI profile flags, excluded auth data, and user references.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const snapshotPath = path.resolve(
  process.argv[2] ?? "cloudflare/d1/data/ai-export.latest.json",
);
const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));
const { report, data } = snapshot;
const aiIds = new Set(report.ai_user_ids.map(String));
const violations = [];

const explicitUserColumns = new Set([
  "requester_id",
  "target_id",
  "requested_by",
  "user_id_a",
  "user_id_b",
  "reviewed_by",
  "updated_by",
  "verified_by",
  "suspended_by",
  "hidden_by_admin_by",
  "hidden_by_moderation_by",
]);

for (const [table, rows] of Object.entries(data)) {
  if ((report.counts[table] ?? 0) !== rows.length) {
    violations.push(`${table}: report says ${report.counts[table]}, snapshot has ${rows.length}.`);
  }
  for (const [index, row] of rows.entries()) {
    for (const [column, value] of Object.entries(row)) {
      const isUserReference = column === "user_id" || column.endsWith("_user_id") || explicitUserColumns.has(column);
      if (isUserReference && value != null && !aiIds.has(String(value))) {
        violations.push(`${table}[${index}].${column} contains a non-AI identity.`);
      }
    }
  }
}

if (data.auth_sessions || data.auth_accounts || data.auth_verifications) {
  violations.push("Session, account, or verification secrets are present in the snapshot.");
}
if (data.notifications?.length !== 0) violations.push("Notifications must remain excluded from the AI-only export.");
for (const [index, profile] of (data.user_profiles ?? []).entries()) {
  if (profile.is_ai_test_user !== true && profile.is_ai_test_user !== 1) {
    violations.push(`user_profiles[${index}] is not explicitly marked as an AI test user.`);
  }
  if (Number(profile.aw_guesses_count ?? 0) !== 0 || Number(profile.aw_accuracy_sum ?? 0) !== 0) {
    violations.push(`user_profiles[${index}] contains a precomputed guess aggregate.`);
  }
}
for (const [index, image] of (data.images ?? []).entries()) {
  if (
    Number(image.guesses_count ?? 0) !== 0
    || image.avg_guessed_age != null
    || image.aw_age_image != null
  ) {
    violations.push(`images[${index}] contains a precomputed guess aggregate.`);
  }
}
for (const [index, event] of (data.user_login_events ?? []).entries()) {
  if (!String(event.session_id).startsWith("legacy-")) {
    violations.push(`user_login_events[${index}] has a non-anonymized session identifier.`);
  }
}

console.log(JSON.stringify({
  ok: violations.length === 0,
  snapshot: snapshotPath,
  ai_users: aiIds.size,
  tables_checked: Object.keys(data).length,
  rows_checked: Object.values(data).reduce((sum, rows) => sum + rows.length, 0),
  violations,
}, null, 2));
if (violations.length > 0) process.exitCode = 1;
