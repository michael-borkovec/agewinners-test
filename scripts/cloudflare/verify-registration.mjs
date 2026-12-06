/**
 * Verify registration, sign-in and password recovery using the actual auth hooks and D1 schema.
 * Runs against transient SQLite and captures outgoing mail in memory.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "better-auth/crypto";
import { createCloudflareAuth } from "../../lib/cloudflare/auth.ts";
import { isAgeWithinAwRange, saveCloudflareRegistration } from "../../lib/cloudflare/registration.ts";

const sqlite = new DatabaseSync(":memory:");
const readMigration = (name) => readFileSync(new URL(`../../cloudflare/d1/migrations/${name}`, import.meta.url), "utf8");
for (const migration of ["0001_aw_schema.generated.sql", "0003_cloudflare_registration_profiles.sql"]) {
  sqlite.exec(readMigration(migration));
}
const existingEmail = "aw-existing@example.com";
const existingPassword = "existing-test-password";
const existingPasswordHash = await hashPassword(existingPassword);
sqlite.prepare(`INSERT INTO auth_users
  (id,name,email,email_verified,created_at,updated_at,must_reset_password)
  VALUES ('existing','Existing',?,1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,0)`).run(existingEmail);
sqlite.prepare(`INSERT INTO auth_accounts
  (id,issuer,account_id,provider_id,user_id,password,created_at,updated_at)
  VALUES ('existing-account','local:credential','existing','credential','existing',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)`).run(existingPasswordHash);
sqlite.exec(`INSERT INTO auth_sessions (id,token,expires_at,created_at,updated_at,user_id)
  VALUES ('existing-session','isolated-test-session-token',datetime('now','+1 day'),CURRENT_TIMESTAMP,CURRENT_TIMESTAMP,'existing')`);
sqlite.exec(readMigration("0006_better_auth_account_identity.sql"));
assert.equal(sqlite.prepare("SELECT password FROM auth_accounts WHERE id='existing-account'").get().password, existingPasswordHash);
assert.equal(sqlite.prepare("SELECT user_id FROM auth_sessions WHERE id='existing-session'").get().user_id, "existing");
assert.equal(sqlite.prepare("PRAGMA foreign_key_check").all().length, 0);
// D1 batches execute atomically. Execute the same statements here against SQLite.
const db = {
  prepare(sql) {
    return { bind: (...values) => () => {
      if (!sql.includes("?1")) return sqlite.prepare(sql).run(...values);
      const bindings = Object.fromEntries(values.map((value, index) => [`p${index + 1}`, value]));
      return sqlite.prepare(sql.replace(/\?(\d+)/g, "@p$1")).run(bindings);
    } };
  },
  async batch(statements) {
    sqlite.exec("BEGIN");
    try {
      const result = statements.map((statement) => statement());
      sqlite.exec("COMMIT");
      return result;
    } catch (error) {
      sqlite.exec("ROLLBACK");
      throw error;
    }
  },
};

const baseURL = "https://agewinners.example";
const email = "aw-verification@example.com";
const password = "test-registration-password";
const dateOfBirth = "1990-05-14";
assert.equal(isAgeWithinAwRange(dateOfBirth), true);
assert.equal(isAgeWithinAwRange("1990-02-30"), false);
assert.equal(isAgeWithinAwRange("1900-01-01"), false);
assert.equal(isAgeWithinAwRange(new Date().toISOString().slice(0, 10)), false);

const mails = [];
const magicLinks = [];
const resetLinks = [];
const options = {
  database: sqlite, baseURL, trustedOrigins: [baseURL],
  secret: "isolated-test-secret-for-agewinners-registration",
  requireEmailVerification: true,
  canCreateSession: async (id) => Boolean(sqlite.prepare("SELECT 1 FROM user_profiles WHERE user_id=? AND account_status='active'").get(id)),
  sendVerificationEmail: async ({ url }) => { mails.push(url); },
  sendMagicLink: async ({ url }) => { magicLinks.push(url); },
  sendResetPassword: async ({ url }) => { resetLinks.push(url); },
};
const auth = createCloudflareAuth({ ...options, allowUserCreation: false });
const signup = createCloudflareAuth({
  ...options, allowUserCreation: true,
  onUserCreated: (id) => saveCloudflareRegistration(db, id, { dateOfBirth, referralSlug: "awtest" }),
});
const post = (handler, path, body, clientIp = "192.0.2.20") => handler(new Request(`${baseURL}/api/cloudflare-auth/${path}`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: baseURL, "CF-Connecting-IP": clientIp },
  body: JSON.stringify(body),
}));
const openLink = (url) => auth.handler(new Request(url, { headers: { "CF-Connecting-IP": "192.0.2.20" } }));
assert.equal((await post(auth.handler, "sign-in/email", { email: existingEmail, password: existingPassword }, "192.0.2.21")).status, 200);
sqlite.prepare(`INSERT INTO auth_users
  (id,name,email,email_verified,created_at,updated_at,must_reset_password)
  VALUES ('referrer','Referrer','referrer@example.com',1,datetime('now'),datetime('now'),0)`).run();
sqlite.prepare("INSERT INTO referral_codes (user_id,slug) VALUES ('referrer','awtest')").run();
const register = await post(signup.handler, "sign-up/email", { email, password, name: "Test", callbackURL: "/onboarding" });
assert.equal(register.status, 200, await register.clone().text());
const { user, token } = await register.json();
assert.equal(user.emailVerified, false);
assert.equal(token, null);
assert.equal(register.headers.get("set-cookie"), null);
assert.equal(sqlite.prepare("SELECT date_of_birth FROM user_profiles WHERE user_id=?").get(user.id).date_of_birth, dateOfBirth);
assert.equal(sqlite.prepare("SELECT referral_slug FROM referrals WHERE referred_user_id=?").get(user.id).referral_slug, "awtest");
assert.equal(mails.length, 1);
assert.equal((await post(auth.handler, "sign-in/email", { email, password })).status, 403);
const verified = await openLink(mails[0]);
assert.equal(verified.status, 302);
assert.equal(new URL(verified.headers.get("location"), baseURL).pathname, "/onboarding");
assert.match(verified.headers.get("set-cookie") ?? "", /session_token=/);
assert.equal((await post(auth.handler, "sign-in/email", { email, password })).status, 200);

assert.equal((await post(auth.handler, "sign-in/magic-link", { email, callbackURL: baseURL })).status, 200);
assert.equal(magicLinks.length, 1);
const magicSignIn = await openLink(magicLinks[0]);
assert.equal(magicSignIn.status, 302);
assert.match(magicSignIn.headers.get("set-cookie") ?? "", /session_token=/);

const redirectTo = `${baseURL}/reset-password`;
assert.equal((await post(auth.handler, "request-password-reset", { email, redirectTo })).status, 200);
assert.equal(resetLinks.length, 1);
const resetRedirect = await openLink(resetLinks[0]);
assert.equal(resetRedirect.status, 302);
const resetToken = new URL(resetRedirect.headers.get("location"), baseURL).searchParams.get("token");
assert.ok(resetToken);
const newPassword = "updated-test-registration-password";
assert.equal((await post(auth.handler, "reset-password", { token: resetToken, newPassword })).status, 200);
assert.equal((await post(auth.handler, "sign-in/email", { email, password }, "192.0.2.22")).status, 401);
assert.equal((await post(auth.handler, "sign-in/email", { email, password: newPassword }, "192.0.2.22")).status, 200);
sqlite.close();
console.log("Registration, email verification, password and magic-link sign-in, and password recovery passed.");
