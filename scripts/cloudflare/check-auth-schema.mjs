/**
 * Run Better Auth's D1 schema check on an empty migrated database at release time.
 * Never use production bindings, cookies, user data or secrets.
 */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import ts from "typescript";
const database = new DatabaseSync(":memory:");
const dir = "cloudflare/d1/migrations/";
for (const f of readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .sort())
  database.exec(readFileSync(dir + f, "utf8"));

let inspections = 0;
const adapter = {
  exec(sql) {
    database.exec(sql);
  },
  prepare(sql) {
    if (/pragma_table_info|sqlite_master/i.test(sql)) inspections++;
    const statement = database.prepare(sql);
    let params = [];
    return {
      bind(...values) {
        params = values;
        return this;
      },
      async all() {
        return { results: statement.all(...params), meta: {} };
      },
    };
  },
  batch(statements) {
    return Promise.all(statements.map((s) => s.all()));
  },
};
const exports = {};
const source = readFileSync("lib/cloudflare/auth.ts", "utf8");
new Function(
  "exports",
  "require",
  ts.transpile(source, {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS,
  }),
)(exports, createRequire(import.meta.url));
const auth = exports.createCloudflareAuth({
  database: adapter,
  baseURL: "https://example.test",
  trustedOrigins: ["https://example.test"],
  secret: crypto.randomUUID() + crypto.randomUUID(),
  requireEmailVerification: true,
  allowUserCreation: false,
  canCreateSession: async () => false,
});
const context = await auth.$context;
await context.checkSchema?.();
assert.equal(inspections, 0, "Request-time schema scans returned");
await context.explicitSchemaCheck();
assert.ok(inspections > 0, "No schema check ran");
database.close();
console.log("Better Auth D1 schema validated offline");
