/**
 * Fails when a Cloudflare Worker build still contains a usable reference to
 * the former Supabase project or its SDK package specifiers.
 * Run after `npm run build:vinext`; it never contacts Cloudflare or Supabase.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const outputDirectory = path.join(root, "dist");
const forbidden = [
  "khcagyptelikhvfcvfdt.supabase.co",
  "@supabase/supabase-js",
  "@supabase/ssr",
];

function collectFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? collectFiles(target) : [target];
  });
}

let files;
try {
  files = collectFiles(outputDirectory).filter((file) => !file.endsWith(".map"));
} catch {
  throw new Error("Chybí dist/. Nejprve spusťte npm run build:vinext.");
}

const matches = files.flatMap((file) => {
  const content = readFileSync(file, "utf8");
  const found = forbidden.filter((needle) => content.includes(needle));
  return found.length ? [{ file: path.relative(root, file), found }] : [];
});

if (matches.length > 0) {
  throw new Error(`Cloudflare bundle stále obsahuje závislost na Supabase:\n${matches.map((match) => `- ${match.file}: ${match.found.join(", ")}`).join("\n")}`);
}

console.log(JSON.stringify({ checkedFiles: files.length, forbiddenReferences: 0 }, null, 2));
