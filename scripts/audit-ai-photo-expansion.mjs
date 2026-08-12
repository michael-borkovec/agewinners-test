/**
 * Audits AI test-profile photo coverage before expanding sparse timelines.
 * Reads profiles, images, posts, and guesses without modifying remote data.
 * Related tables: user_profiles, images, posts, post_images, age_guesses.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function readEnvFile(file) {
  const values = {};
  for (const raw of readFileSync(file, "utf8").split(/\r?\n/u)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator < 0) continue;
    values[line.slice(0, separator).trim()] = line
      .slice(separator + 1)
      .trim()
      .replace(/^['"]|['"]$/gu, "");
  }
  return values;
}

async function must(request) {
  const result = await request;
  if (result.error) throw result.error;
  return result.data ?? [];
}

async function fetchAll(queryFactory, pageSize = 1000) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const page = await must(queryFactory().range(from, from + pageSize - 1));
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

async function fetchInChunks(values, queryFactory, chunkSize = 100) {
  const rows = [];
  for (let index = 0; index < values.length; index += chunkSize) {
    const chunk = values.slice(index, index + chunkSize);
    rows.push(...(await must(queryFactory(chunk))));
  }
  return rows;
}

function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

const env = readEnvFile(".env.local");
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error("V .env.local chybi Supabase URL nebo service role key.");
}

process.env.NODE_TLS_REJECT_UNAUTHORIZED = process.env.NODE_TLS_REJECT_UNAUTHORIZED ?? "0";
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

let profiles;
const flaggedProfiles = await supabase
  .from("user_profiles")
  .select("user_id,display_name,bio,date_of_birth,is_ai_test_user,account_status")
  .eq("is_ai_test_user", true)
  .order("display_name");
if (!flaggedProfiles.error) {
  profiles = flaggedProfiles.data ?? [];
} else if (flaggedProfiles.error.code === "42703") {
  profiles = await fetchAll(() =>
    supabase
      .from("user_profiles")
      .select("user_id,display_name,bio,date_of_birth,account_status")
      .ilike("display_name", "AI %")
      .order("display_name"),
  );
} else {
  throw flaggedProfiles.error;
}
const userIds = profiles.map((profile) => profile.user_id);

const [images, posts] = await Promise.all([
  userIds.length
    ? fetchAll(() =>
        supabase
          .from("images")
          .select("id,uploader_user_id,taken_at,real_age_years,created_at,comment,photo_category,visibility,hidden_by_admin,hidden_by_suspension")
          .in("uploader_user_id", userIds)
          .order("taken_at"),
      )
    : [],
  userIds.length
    ? fetchAll(() =>
        supabase
          .from("posts")
          .select("id,author_user_id,title,text,body,created_at,visibility,hidden_by_suspension")
          .in("author_user_id", userIds),
      )
    : [],
]);
const imageIds = images.map((image) => image.id);
const [postImages, guesses] = await Promise.all([
  fetchInChunks(imageIds, (chunk) =>
    supabase.from("post_images").select("post_id,image_id,sort_order").in("image_id", chunk),
  ),
  fetchInChunks(imageIds, (chunk) =>
    supabase.from("age_guesses").select("image_id,guesser_user_id,guessed_age,created_at").in("image_id", chunk),
  ),
]);

const postById = new Map(posts.map((post) => [Number(post.id), post]));
const postIdByImageId = new Map(postImages.map((row) => [Number(row.image_id), Number(row.post_id)]));
const guessesByImageId = new Map();
for (const guess of guesses) {
  const imageId = Number(guess.image_id);
  if (!guessesByImageId.has(imageId)) guessesByImageId.set(imageId, []);
  guessesByImageId.get(imageId).push(guess);
}

const users = profiles.map((profile) => {
  const userImages = images.filter((image) => image.uploader_user_id === profile.user_id);
  const ages = [...new Set(userImages.map((image) => numberOrNull(image.real_age_years)).filter((age) => age != null))].sort(
    (left, right) => left - right,
  );
  const gaps = [];
  for (let index = 1; index < ages.length; index += 1) {
    if (ages[index] - ages[index - 1] >= 4) gaps.push({ from: ages[index - 1], to: ages[index], years: ages[index] - ages[index - 1] });
  }
  const guessedImages = userImages.filter((image) => (guessesByImageId.get(Number(image.id)) ?? []).length > 0);
  const freeImages = userImages.filter((image) => (guessesByImageId.get(Number(image.id)) ?? []).length === 0);
  const categoryCounts = Object.fromEntries(
    [...new Set(userImages.map((image) => image.photo_category ?? "nezarazena"))]
      .sort()
      .map((category) => [category, userImages.filter((image) => (image.photo_category ?? "nezarazena") === category).length]),
  );
  const agePhotoCounts = Object.fromEntries(
    ages.map((age) => [age, userImages.filter((image) => numberOrNull(image.real_age_years) === age).length]),
  );
  const imageDetails = userImages.map((image) => {
    const post = postById.get(postIdByImageId.get(Number(image.id)));
    const imageGuesses = guessesByImageId.get(Number(image.id)) ?? [];
    return {
      image_id: image.id,
      post_id: post?.id ?? null,
      post_title: post?.title ?? null,
      taken_at: image.taken_at,
      real_age_years: numberOrNull(image.real_age_years),
      photo_category: image.photo_category,
      guesses: imageGuesses.length,
      guessed_by_ai_users: imageGuesses.filter((guess) => userIds.includes(guess.guesser_user_id)).length,
      comment: image.comment,
    };
  });

  return {
    user_id: profile.user_id,
    display_name: profile.display_name,
    date_of_birth: profile.date_of_birth,
    account_status: profile.account_status,
    photo_count: userImages.length,
    needs_ten_more: userImages.length < 40,
    guessed_photo_count: guessedImages.length,
    feed_reserve_count: freeImages.length,
    age_range: ages.length ? { min: ages[0], max: ages.at(-1) } : null,
    represented_ages: ages,
    age_photo_counts: agePhotoCounts,
    age_gaps: gaps,
    category_counts: categoryCounts,
    posts: posts.filter((post) => post.author_user_id === profile.user_id).length,
    images: imageDetails,
  };
});

const report = {
  checked_at: new Date().toISOString(),
  ai_user_count: users.length,
  users_below_40: users.filter((user) => user.needs_ten_more).map((user) => user.display_name),
  total_new_images_needed: users.filter((user) => user.needs_ten_more).length * 10,
  users,
};
const outputPath = "output/audit/ai-photo-expansion-current.json";
mkdirSync("output/audit", { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(
  JSON.stringify(
    {
      output_path: outputPath,
      checked_at: report.checked_at,
      ai_user_count: report.ai_user_count,
      users_below_40: report.users_below_40,
      total_new_images_needed: report.total_new_images_needed,
      users: users.map((user) => ({
        display_name: user.display_name,
        photo_count: user.photo_count,
        feed_reserve_count: user.feed_reserve_count,
        age_range: user.age_range,
        represented_ages: user.represented_ages,
        age_photo_counts: user.age_photo_counts,
        age_gaps: user.age_gaps,
        category_counts: user.category_counts,
      })),
    },
    null,
    2,
  ),
);
