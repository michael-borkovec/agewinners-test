/**
 * File purpose
 * - Create isolated Better Auth credential accounts for imported AI test profiles.
 * - Write generated passwords and SQL only into ignored Cloudflare D1 data files.
 * - Related APIs, components, or modules
 *   - lib/cloudflare/auth.ts
 *   - app/api/cloudflare-auth/[...all]/route.ts
 *   - cloudflare/d1/migrations/0001_aw_schema.generated.sql
 */

import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { hashPassword } from "better-auth/crypto";

const root = process.cwd();
const dataDir = path.join(root, "cloudflare", "d1", "data");
const snapshotPath = path.join(dataDir, "ai-export.latest.json");
const credentialsPath = path.join(dataDir, "local-ai-credentials.json");
const sqlPath = path.join(dataDir, "local-ai-credentials.sql");
const shouldRotate = process.argv.includes("--rotate");
const forcedPassword = process.env.AW_AI_TEST_PASSWORD;

if (forcedPassword !== undefined && forcedPassword.length < 8) {
  throw new Error("AW_AI_TEST_PASSWORD musí mít alespoň 8 znaků.");
}

function sql(value) {
  if (value === null || value === undefined) return "NULL";
  return `'${String(value).replaceAll("'", "''")}'`;
}

function password() {
  // Includes all character groups and is URL/copy friendly for a local test file.
  return `Aw-${randomBytes(15).toString("base64url")}!9`;
}

if (!existsSync(snapshotPath)) {
  throw new Error("Chybí AI export. Nejdřív vytvořte soukromý AI export dat.");
}

const snapshot = JSON.parse(readFileSync(snapshotPath, "utf8"));
const authUsers = snapshot?.data?.auth_users ?? [];
if (!Array.isArray(authUsers) || authUsers.length === 0) {
  throw new Error("AI export neobsahuje žádné přihlašovací identity.");
}

const existing = !shouldRotate && existsSync(credentialsPath)
  ? JSON.parse(readFileSync(credentialsPath, "utf8"))
  : { accounts: [] };
const existingByUserId = new Map(
  (Array.isArray(existing.accounts) ? existing.accounts : [])
    .filter((account) => typeof account?.userId === "string" && typeof account?.password === "string")
    .map((account) => [account.userId, account]),
);

const issuedAt = new Date().toISOString();
const accounts = [];
for (const user of authUsers) {
  const previous = existingByUserId.get(user.id);
  // A caller may set the ignored AW_AI_TEST_PASSWORD environment variable to
  // deliberately synchronize every AI test account without placing it in Git.
  const plainPassword = forcedPassword ?? previous?.password ?? password();
  accounts.push({
    userId: user.id,
    email: user.email,
    displayName: user.name,
    password: plainPassword,
    passwordHash: await hashPassword(plainPassword),
  });
}

const credentialUserIds = accounts.map((account) => sql(account.userId)).join(", ");
const statements = [
  "-- Generated locally. This file is ignored and must never be committed or deployed.",
  "PRAGMA foreign_keys = ON;",
  `DELETE FROM auth_accounts\nWHERE provider_id = 'credential'\n  AND account_id = user_id\n  AND user_id IN (${credentialUserIds});`,
  ...accounts.map((account) => [
    "INSERT INTO auth_accounts (",
    "  id, account_id, provider_id, user_id, password, created_at, updated_at",
    ")",
    "SELECT",
    `  ${sql(randomUUID())}, ${sql(account.userId)}, 'credential', ${sql(account.userId)}, ${sql(account.passwordHash)}, ${sql(issuedAt)}, ${sql(issuedAt)}`,
    "WHERE EXISTS (SELECT 1 FROM auth_users WHERE id = " + sql(account.userId) + ")",
    "  AND EXISTS (SELECT 1 FROM user_profiles WHERE user_id = " + sql(account.userId) + " AND is_ai_test_user = 1);",
  ].join("\n")),
  "",
].join("\n\n");

writeFileSync(
  credentialsPath,
  `${JSON.stringify({
    generatedAt: issuedAt,
    purpose: "AI test logins for an isolated AgeWinners Cloudflare D1 experiment.",
    accounts: accounts.map((account) => ({
      userId: account.userId,
      email: account.email,
      displayName: account.displayName,
      password: account.password,
    })),
  }, null, 2)}\n`,
  "utf8",
);
writeFileSync(sqlPath, statements, "utf8");

console.log(JSON.stringify({
  ok: true,
  accounts: accounts.length,
  credentialsFile: path.relative(root, credentialsPath),
  sqlFile: path.relative(root, sqlPath),
  reusedPasswords: accounts.filter((account) => existingByUserId.has(account.userId) && !shouldRotate).length,
  rotated: shouldRotate,
}, null, 2));
