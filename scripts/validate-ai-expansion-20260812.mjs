/**
 * Validates the completed August 2026 AI profile expansion in Supabase.
 * Checks account coverage and the planned posts, images, and post-image links.
 * Uses service-role credentials from the local development environment only.
 */

import { existsSync, readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function envFile(file) {
  if (!existsSync(file)) return {};
  return Object.fromEntries(readFileSync(file, "utf8").split(/\r?\n/u).flatMap((line) => {
    const index = line.indexOf("=");
    if (!line || line.startsWith("#") || index < 1) return [];
    return [[line.slice(0, index), line.slice(index + 1).trim().replace(/^['"]|['"]$/gu, "")]];
  }));
}

const env = { ...envFile(".env.local"), ...process.env };
const plan = JSON.parse(readFileSync("output/test-seed/ai-expansion-20260812/plan.json", "utf8"));
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const userIds = plan.users.map((user) => user.user_id);
const titles = plan.users.flatMap((user) => user.posts.map((post) => post.title.length <= 50 ? post.title : `${post.title.slice(0, 47).trimEnd()}...`));
const { data: posts, error: postsError } = await supabase.from("posts").select("id,author_user_id,title").in("author_user_id", userIds).in("title", titles);
if (postsError) throw postsError;
const postIds = posts.map((post) => post.id);
const { data: links, error: linksError } = await supabase.from("post_images").select("post_id,image_id").in("post_id", postIds);
if (linksError) throw linksError;
const imageIds = links.map((link) => link.image_id);
const { data: images, error: imagesError } = await supabase.from("images").select("id,uploader_user_id,storage_path,public_url").in("id", imageIds);
if (imagesError) throw imagesError;
const expected = { profiles: plan.users.length, posts: plan.users.length * 2, images: plan.users.length * 10, links: plan.users.length * 10 };
const actual = { profiles: new Set(posts.map((post) => post.author_user_id)).size, posts: posts.length, images: images.length, links: links.length, uniqueImages: new Set(imageIds).size, imageOwners: new Set(images.map((image) => image.uploader_user_id)).size, publicUrls: images.filter((image) => image.public_url?.includes("ai-expansion-20260812")).length };
const ok = actual.profiles === expected.profiles && actual.posts === expected.posts && actual.images === expected.images && actual.links === expected.links && actual.uniqueImages === expected.images && actual.imageOwners === expected.profiles && actual.publicUrls === expected.images;
console.log(JSON.stringify({ ok, expected, actual }, null, 2));
if (!ok) process.exitCode = 1;
