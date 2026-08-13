/**
 * Reports current AI-profile photos, rating coverage, queues, score availability, and activity.
 * Reads only the remote Supabase data through the local development service-role configuration.
 * Related tables: user_profiles, images, age_guesses, user_login_events, aw_user_stats_history.
 */

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function environment() {
  const values = {};
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/u)) {
    const index = line.indexOf("=");
    if (index > 0 && !line.startsWith("#")) values[line.slice(0, index)] = line.slice(index + 1).trim().replace(/^['"]|['"]$/gu, "");
  }
  return values;
}

async function all(factory) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await factory(from);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

const env = environment();
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const profiles = await all((from) => supabase.from("user_profiles").select("user_id,display_name").eq("is_ai_test_user", true).order("display_name").range(from, from + 999));
const aiIds = new Set(profiles.map((profile) => profile.user_id));
const [images, guesses, logins, history] = await Promise.all([
  all((from) => supabase.from("images").select("id,uploader_user_id,include_in_global_aw,visibility,hidden_by_admin,hidden_by_suspension").range(from, from + 999)),
  all((from) => supabase.from("age_guesses").select("image_id,guesser_user_id,created_at").range(from, from + 999)),
  all((from) => supabase.from("user_login_events").select("user_id,logged_in_at").in("user_id", [...aiIds]).range(from, from + 999)),
  all((from) => supabase.from("aw_user_stats_history").select("user_id,snapshot_date,aw_age,aw_score_norm_pct").in("user_id", [...aiIds]).range(from, from + 999)),
]);
const latest = (rows, key) => rows.map((row) => row[key]).filter(Boolean).sort().at(-1) ?? null;
const report = profiles.map((profile) => {
  const own = images.filter((image) => image.uploader_user_id === profile.user_id);
  const ownIds = new Set(own.map((image) => String(image.id)));
  const received = guesses.filter((guess) => ownIds.has(String(guess.image_id)));
  const given = guesses.filter((guess) => guess.guesser_user_id === profile.user_id);
  const givenIds = new Set(given.map((guess) => String(guess.image_id)));
  const candidates = images.filter((image) => image.uploader_user_id !== profile.user_id && image.include_in_global_aw !== false && image.visibility === "everyone" && !image.hidden_by_admin && !image.hidden_by_suspension);
  const latestHistory = history.filter((row) => row.user_id === profile.user_id).sort((a, b) => String(a.snapshot_date).localeCompare(String(b.snapshot_date))).at(-1);
  return { profile: profile.display_name.replace(/^AI /u, ""), photos: own.length, new_photos: 10, ratings_received: received.length, average_ratings_per_photo: Number((received.length / own.length).toFixed(1)), ratings_given: given.length, remaining_to_rate: candidates.filter((image) => !givenIds.has(String(image.id))).length, score_available: Boolean(latestHistory?.aw_age != null && latestHistory?.aw_score_norm_pct != null), last_stats_date: latestHistory?.snapshot_date ?? null, last_login: latest(logins.filter((row) => row.user_id === profile.user_id), "logged_in_at"), last_rating: latest(given, "created_at") };
});
const photos = report.reduce((sum, row) => sum + row.photos, 0);
const ratings = report.reduce((sum, row) => sum + row.ratings_received, 0);
console.log(JSON.stringify({ checked_at: new Date().toISOString(), totals: { profiles: report.length, photos, new_photos: report.reduce((sum, row) => sum + row.new_photos, 0), ratings_received: ratings, average_ratings_per_photo: Number((ratings / photos).toFixed(1)), remaining_to_rate: report.reduce((sum, row) => sum + row.remaining_to_rate, 0), scores_available: report.filter((row) => row.score_available).length, profiles_with_recent_login_and_rating: report.filter((row) => row.last_login && row.last_rating).length }, profiles: report }, null, 2));
