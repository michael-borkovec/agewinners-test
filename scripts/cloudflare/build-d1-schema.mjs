/**
 * Build a reviewable Cloudflare D1 schema draft from a PostgreSQL pg_dump.
 * Converts table/column definitions and relational keys; PostgreSQL functions,
 * RLS policies and triggers are intentionally reported for manual API migration.
 */

import fs from "node:fs";
import path from "node:path";
import { profileTableForColumn } from "./profile-schema.mjs";

const sourcePath = path.resolve(
  process.argv[2] ?? "backups/before-aw-migration-20260802-schema.sql",
);
const outputPath = path.resolve(
  process.argv[3] ?? "cloudflare/d1/migrations/0001_aw_schema.generated.sql",
);
const reportPath = path.resolve(
  process.argv[4] ?? "cloudflare/d1/schema-conversion-report.json",
);

if (!fs.existsSync(sourcePath)) {
  throw new Error(`PostgreSQL schema dump not found: ${sourcePath}`);
}

const source = fs.readFileSync(sourcePath, "utf8");

const normalizeList = (value) =>
  value
    .split(",")
    .map((item) => item.trim().replaceAll('"', ""))
    .join(", ");

const primaryKeys = new Map();
const uniqueKeys = new Map();
const foreignKeys = new Map();

for (const match of source.matchAll(
  /ALTER TABLE ONLY public\.([a-zA-Z0-9_]+)\s+ADD CONSTRAINT\s+[^\s]+\s+PRIMARY KEY\s+\(([^)]+)\);/g,
)) {
  primaryKeys.set(match[1], normalizeList(match[2]));
}

for (const match of source.matchAll(
  /ALTER TABLE ONLY public\.([a-zA-Z0-9_]+)\s+ADD CONSTRAINT\s+[^\s]+\s+UNIQUE\s+\(([^)]+)\);/g,
)) {
  const list = uniqueKeys.get(match[1]) ?? [];
  list.push(normalizeList(match[2]));
  uniqueKeys.set(match[1], list);
}

for (const match of source.matchAll(
  /ALTER TABLE ONLY public\.([a-zA-Z0-9_]+)\s+ADD CONSTRAINT\s+[^\s]+\s+FOREIGN KEY\s+\(([^)]+)\)\s+REFERENCES\s+(?:public\.([a-zA-Z0-9_]+)|auth\.users)\s*\(([^)]+)\)([^;]*);/g,
)) {
  const [, table, rawColumns, publicTarget, rawTargetColumns, rawActions] = match;
  const target = publicTarget ?? "auth_users";
  const actions = rawActions
    .replace(/\s+/g, " ")
    .trim()
    .match(/^(?:ON (?:DELETE|UPDATE) (?:CASCADE|RESTRICT|SET NULL|NO ACTION)(?: ON (?:DELETE|UPDATE) (?:CASCADE|RESTRICT|SET NULL|NO ACTION))*)/)?.[0];
  const list = foreignKeys.get(table) ?? [];
  const foreignKey = `FOREIGN KEY (${normalizeList(rawColumns)}) REFERENCES ${target} (${normalizeList(rawTargetColumns)})${actions ? ` ${actions}` : ""}`;
  if (!list.includes(foreignKey)) list.push(foreignKey);
  foreignKeys.set(table, list);
}

const sequenceBacked = new Set();
for (const match of source.matchAll(
  /ALTER TABLE ONLY public\.([a-zA-Z0-9_]+) ALTER COLUMN ([a-zA-Z0-9_]+) SET DEFAULT nextval\(/g,
)) {
  sequenceBacked.add(`${match[1]}.${match[2]}`);
}
for (const match of source.matchAll(
  /ALTER TABLE public\.([a-zA-Z0-9_]+) ALTER COLUMN ([a-zA-Z0-9_]+) ADD GENERATED/g,
)) {
  sequenceBacked.add(`${match[1]}.${match[2]}`);
}

const droppedChecks = [];
const strippedDefaults = [];
const tables = [];

function convertedColumnName(columnDefinition) {
  return columnDefinition.trimStart().split(/\s+/, 1)[0];
}

function buildTableSql(table, columns, options = {}) {
  const definitions = [...columns];
  const pk = options.primaryKey ?? primaryKeys.get(table);
  const inlineAutoincrementPk =
    pk && sequenceBacked.has(`${table}.${pk}`) && !options.disableAutoincrement;

  if (pk && !inlineAutoincrementPk) definitions.push(`  PRIMARY KEY (${pk})`);
  for (const key of options.uniqueKeys ?? uniqueKeys.get(table) ?? []) {
    definitions.push(`  UNIQUE (${key})`);
  }
  for (const key of options.foreignKeys ?? foreignKeys.get(table) ?? []) {
    definitions.push(`  ${key}`);
  }
  return `CREATE TABLE ${options.outputName ?? table} (\n${definitions.join(",\n")}\n);`;
}

function splitUserProfiles(columns) {
  if (!columns.some((column) => convertedColumnName(column) === "is_ai_test_user")) {
    columns.push("  is_ai_test_user INTEGER DEFAULT 0 NOT NULL");
  }

  const groups = {
    user_profiles: [],
    user_profile_personal: [],
    user_profile_contacts: [],
    user_profile_preferences: [],
  };

  for (const column of columns) {
    const name = convertedColumnName(column);
    groups[profileTableForColumn(name)].push(column);
  }

  const extensionSql = Object.entries(groups)
    .filter(([name]) => name !== "user_profiles")
    .map(([name, groupColumns]) =>
      buildTableSql(
        name,
        ["  user_id TEXT NOT NULL", ...groupColumns],
        {
          primaryKey: "user_id",
          foreignKeys: [
            "FOREIGN KEY (user_id) REFERENCES user_profiles (user_id) ON DELETE CASCADE",
          ],
          uniqueKeys: [],
          disableAutoincrement: true,
        },
      ),
    );

  return [buildTableSql("user_profiles", groups.user_profiles), ...extensionSql];
}

function convertColumn(table, rawLine) {
  const match = rawLine.match(/^\s*"?([a-zA-Z0-9_]+)"?\s+(.+?)\s*$/);
  if (!match) throw new Error(`Cannot parse ${table} column: ${rawLine}`);

  const column = match[1];
  let definition = match[2].replace(/,$/, "");
  const isArray = /(?:text|uuid|integer|bigint)\[\]/i.test(definition);

  definition = definition
    .replace(/timestamp(?:\(\d+\))? with(?:out)? time zone/gi, "TEXT")
    .replace(/character varying(?:\(\d+\))?/gi, "TEXT")
    .replace(/double precision/gi, "REAL")
    .replace(/numeric(?:\([^)]*\))?/gi, "REAL")
    .replace(/\b(?:bigint|integer|smallint)\b/gi, "INTEGER")
    .replace(/\bboolean\b/gi, "INTEGER")
    .replace(/\b(?:uuid|jsonb?|date)\b/gi, "TEXT")
    .replace(/public\.[a-zA-Z0-9_]+/g, "TEXT")
    .replace(/\btext\[\]/gi, "TEXT")
    .replace(/\buuid\[\]/gi, "TEXT")
    .replace(/\binteger\[\]/gi, "TEXT")
    .replace(/\bbigint\[\]/gi, "TEXT")
    .replace(/DEFAULT\s+now\(\)/gi, "DEFAULT CURRENT_TIMESTAMP")
    .replace(/DEFAULT\s+false\b/gi, "DEFAULT 0")
    .replace(/DEFAULT\s+true\b/gi, "DEFAULT 1")
    .replace(/::(?:public\.)?[a-zA-Z0-9_\[\]]+/g, "")
    .replace(/\(\(([-+]?\d+(?:\.\d+)?)\)\)/g, "$1")
    .replace(/\(([-+]?\d+(?:\.\d+)?)\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  if (isArray) {
    definition = definition.replace(/DEFAULT\s+ARRAY\[[^\]]*\](?:\s*)?/i, "DEFAULT '[]' ");
  }

  if (/DEFAULT\s+auth\.uid\(\)/i.test(definition)) {
    definition = definition.replace(/DEFAULT\s+auth\.uid\(\)\s*/i, "");
    strippedDefaults.push(`${table}.${column}: auth.uid() must be supplied by the authenticated API`);
  }
  if (/DEFAULT\s+(?:gen_random_uuid|uuid_generate_v4)\(\)/i.test(definition)) {
    definition = definition.replace(/DEFAULT\s+(?:gen_random_uuid|uuid_generate_v4)\(\)\s*/i, "");
    strippedDefaults.push(`${table}.${column}: UUID must be generated by the API`);
  }
  if (/DEFAULT\s+nextval\(/i.test(definition)) {
    definition = definition.replace(/DEFAULT\s+nextval\([^)]*\)(?:\s*)?/i, "");
  }

  const pk = primaryKeys.get(table);
  if (pk === column && sequenceBacked.has(`${table}.${column}`)) {
    definition = definition.replace(/\bNOT NULL\b/i, "").trim();
    definition = definition.replace(/^INTEGER\b/i, "INTEGER PRIMARY KEY AUTOINCREMENT");
  }

  return `  ${column} ${definition}`.trimEnd();
}

for (const match of source.matchAll(
  /CREATE TABLE public\.([a-zA-Z0-9_]+)\s*\(\s*([\s\S]*?)\n\);/g,
)) {
  const table = match[1];
  const lines = match[2].split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const columns = [];

  for (const line of lines) {
    if (line.startsWith("CONSTRAINT ")) {
      droppedChecks.push(`${table}: ${line.replace(/,$/, "")}`);
      continue;
    }
    columns.push(convertColumn(table, line));
  }

  if (table === "user_profiles") {
    tables.push(...splitUserProfiles(columns));
  } else {
    tables.push(buildTableSql(table, columns));
  }
}

const indexes = [];
for (const match of source.matchAll(
  /CREATE (UNIQUE )?INDEX ([a-zA-Z0-9_]+) ON public\.([a-zA-Z0-9_]+) USING [a-zA-Z0-9_]+ \(([^;]+)\)(?: WHERE ([^;]+))?;/g,
)) {
  const [, unique, name, table, expression, predicate] = match;
  if (/::|ARRAY|NULLS|\bDESC\b|\bASC\b/i.test(expression) || (predicate && /::|ANY\s*\(/i.test(predicate))) continue;
  indexes.push(
    `CREATE ${unique ?? ""}INDEX ${name} ON ${table} (${expression.replaceAll("public.", "")})${predicate ? ` WHERE ${predicate}` : ""};`,
  );
}

const authSchema = `-- Better Auth 1.7-compatible identity table draft. Model and field names\n-- are explicit to avoid colliding with AgeWinners' user_profiles table.\n+CREATE TABLE auth_users (\n+  id TEXT PRIMARY KEY,\n+  name TEXT NOT NULL,\n+  email TEXT NOT NULL UNIQUE,\n+  email_verified INTEGER NOT NULL DEFAULT 0,\n+  image TEXT,\n+  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n+  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n+  legacy_supabase_id TEXT UNIQUE,\n+  must_reset_password INTEGER NOT NULL DEFAULT 1\n+);\n+\n+CREATE TABLE auth_sessions (\n+  id TEXT PRIMARY KEY,\n+  token TEXT NOT NULL UNIQUE,\n+  expires_at TEXT NOT NULL,\n+  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n+  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n+  ip_address TEXT,\n+  user_agent TEXT,\n+  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE\n+);\n+\n+CREATE TABLE auth_accounts (\n+  id TEXT PRIMARY KEY,\n+  issuer TEXT NOT NULL,\n+  account_id TEXT NOT NULL,\n+  provider_id TEXT NOT NULL,\n+  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,\n+  access_token TEXT,\n+  refresh_token TEXT,\n+  id_token TEXT,\n+  access_token_expires_at TEXT,\n+  refresh_token_expires_at TEXT,\n+  scope TEXT,\n+  password TEXT,\n+  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n+  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n+  UNIQUE (issuer, account_id)\n+);\n+\n+CREATE TABLE auth_verifications (\n+  id TEXT PRIMARY KEY,\n+  identifier TEXT NOT NULL,\n+  value TEXT NOT NULL,\n+  expires_at TEXT NOT NULL,\n+  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,\n+  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP\n+);`.replace(/^\+/gm, "");

const header = `/**\n+ * Generated D1 schema draft for AgeWinners.\n+ * Source: ${path.relative(process.cwd(), sourcePath).replaceAll("\\", "/")}\n+ * Do not deploy until schema-conversion-report.json is reviewed and API-level\n+ * authorization/AW parity tests pass. PostgreSQL RLS/functions are not copied.\n+ */\n+\n+PRAGMA foreign_keys = ON;`.replace(/^\+/gm, "");

const authRateLimitSchema = `CREATE TABLE auth_rate_limits (\n+  id TEXT PRIMARY KEY,\n+  key TEXT NOT NULL UNIQUE,\n+  count INTEGER NOT NULL,\n+  last_request INTEGER NOT NULL\n+);`.replace(/^\+/gm, "");

// These legacy drafts are retained temporarily for conversion-history review only.
void authSchema;
void authRateLimitSchema;

const generatedAuthSchemaPath = path.resolve(
  process.cwd(),
  "cloudflare/d1/auth-schema.generated.sql",
);
if (!fs.existsSync(generatedAuthSchemaPath)) {
  throw new Error("Run npm run cf:auth-schema before building the D1 schema.");
}
const pinnedAuthSchema = fs.readFileSync(generatedAuthSchemaPath, "utf8").trim();

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(
  outputPath,
  `${header}\n\n${pinnedAuthSchema}\n\n${tables.join("\n\n")}\n\n${indexes.join("\n")}\n`,
  "utf8",
);

const report = {
  generatedAt: new Date().toISOString(),
  source: path.relative(process.cwd(), sourcePath).replaceAll("\\", "/"),
  output: path.relative(process.cwd(), outputPath).replaceAll("\\", "/"),
  tables: tables.length,
  indexesConverted: indexes.length,
  postgresFunctionsToRewrite: [...source.matchAll(/CREATE FUNCTION public\./g)].length,
  rowLevelPoliciesToRewrite: [...source.matchAll(/CREATE POLICY /g)].length,
  postgresTriggersToRewrite: [...source.matchAll(/CREATE TRIGGER /g)].length,
  droppedChecks,
  strippedDefaults,
  warnings: [
    "This is a structural draft, not a deployable security implementation.",
    "PostgreSQL arrays and JSON are stored as JSON text in D1.",
    "All auth.uid() behavior must be replaced with server-side session identity.",
    "RLS, stored functions and PostgreSQL triggers must be implemented in the Worker API and covered by parity tests.",
    "user_profiles is normalized into four D1 tables and must be read/written through one server-side profile repository.",
    "The embedded Better Auth schema is generated from the pinned configuration; rerun npm run cf:auth-schema after every auth configuration change.",
  ],
};

fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify(report, null, 2));
