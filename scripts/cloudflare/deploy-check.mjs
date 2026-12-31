/** Wrangler custom build gate for the generated Worker and static assets.
 * Bind the release to its inputs and rerun checks before any upload.
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
process.chdir(fileURLToPath(new URL("../../", import.meta.url)));
const mode = process.argv[2];
if (mode === "source")
  throw Error("Use npm run build:vinext and deploy dist/server/wrangler.json");
const config = JSON.parse(readFileSync("dist/server/wrangler.json", "utf8"));
if (config.build?.command !== "node scripts/cloudflare/deploy-check.mjs")
  throw Error("Missing Wrangler gate");
const stamp = "dist/aw-build.json";
function digest(paths) {
  const hash = createHash("sha256");
  function add(path) {
    if (statSync(path).isDirectory()) {
      for (const file of readdirSync(path).sort()) add(path + "/" + file);
    } else {
      const bytes = readFileSync(path);
      hash.update(JSON.stringify([path, bytes.length])).update(bytes);
    }
  }
  paths.forEach(add);
  return hash.digest("hex");
}
function fingerprint() {
  return JSON.stringify({
    sources: digest([
      "app",
      "components",
      "lib",
      "hooks",
      "types",
      "cloudflare",
      "scripts/cloudflare",
      "public",
      ...readdirSync(".")
        .filter((f) => /\.(tsx?|mts|jsonc?|mjs|css)$/.test(f))
        .sort(),
    ]),
    output: digest(["dist/server", "dist/client"]),
  });
}
if (mode === "record") {
  writeFileSync(stamp, fingerprint());
} else {
  const run = (...args) =>
    execFileSync(process.execPath, args, { stdio: "inherit" });
  console.log("AW deploy gate: checking TypeScript and regression tests");
  run(
    createRequire(import.meta.url).resolve("typescript/bin/tsc"),
    "--noEmit",
    "--incremental",
    "false",
  );
  run("scripts/cloudflare/check-auth-schema.mjs");
  run("scripts/cloudflare/test-contracts.mjs");
  run("scripts/cloudflare/test-inspiration.mjs");
  run("scripts/cloudflare/test-chunk-recovery.mjs");
  run("scripts/cloudflare/verify-cloudflare-bundle.mjs");
  if (readFileSync(stamp, "utf8") !== fingerprint())
    throw Error("Changed sources or build. Run npm run build:vinext again.");
  console.log("AW deploy gate passed");
}
