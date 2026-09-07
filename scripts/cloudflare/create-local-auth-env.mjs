/**
 * Create an ignored local Cloudflare auth environment file without revealing the secret.
 * Existing local settings are preserved and never overwritten.
 */

import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const target = resolve(process.cwd(), ".dev.vars");

if (existsSync(target)) {
  const current = readFileSync(target, "utf8");
  const additions = [];
  if (!/^CLOUDFLARE_AUTH_ENABLED=/mu.test(current)) additions.push("CLOUDFLARE_AUTH_ENABLED=true");
  if (!/^BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION=/mu.test(current)) {
    additions.push("BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION=false");
  }
  if (!/^CLOUDFLARE_AUTH_ALLOW_SIGN_UP=/mu.test(current)) {
    additions.push("CLOUDFLARE_AUTH_ALLOW_SIGN_UP=false");
  }
  if (additions.length > 0) appendFileSync(target, `${additions.join("\n")}\n`, "utf8");
  console.log("Local Cloudflare auth settings already exist; missing safe defaults were added.");
  process.exit(0);
}

const secret = randomBytes(48).toString("base64url");
const contents = [
  `BETTER_AUTH_SECRET=${secret}`,
  "BETTER_AUTH_URL=http://localhost:3001",
  "CLOUDFLARE_AUTH_ENABLED=true",
  "BETTER_AUTH_REQUIRE_EMAIL_VERIFICATION=false",
  "CLOUDFLARE_AUTH_ALLOW_SIGN_UP=false",
  "",
].join("\n");

writeFileSync(target, contents, { encoding: "utf8", flag: "wx" });
console.log("Created ignored local Cloudflare auth settings.");
