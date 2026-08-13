/**
 * Verifies score availability after the targeted AI rating-coverage update.
 * Checks each target's eligible photo coverage and persisted current AW metrics.
 * Reads only Supabase data using the local service-role development credentials.
 */

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const targets = new Set(["AI Ivona", "AI Lukáš", "AI Marie", "AI Radim", "AI Simona", "AI Veronika"]);
const env = {};
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/u)) {
  const index = line.indexOf("=");
  if (index > 0 && !line.startsWith("#")) env[line.slice(0, index)] = line.slice(index + 1).trim().replace(/^['"]|['"]$/gu, "");
}
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const must = async (request) => { const { data, error } = await request; if (error) throw error; return data ?? []; };
const profiles = (await must(supabase.from("user_profiles").select("user_id,display_name").eq("is_ai_test_user", true))).filter((profile) => targets.has(profile.display_name));
const ids = profiles.map((profile) => profile.user_id);
const [images, stats] = await Promise.all([
  must(supabase.from("images").select("id,uploader_user_id,include_in_global_aw,visibility,hidden_by_admin,hidden_by_suspension,real_age_years,taken_at").in("uploader_user_id", ids)),
  must(supabase.from("aw_user_stats_history").select("user_id,snapshot_date,aw_age,aw_score_norm_pct,avg_accuracy_pct,power_score").in("user_id", ids).eq("snapshot_date", new Date().toISOString().slice(0, 10))),
]);
const targetImageIds = images.map((image) => image.id);
const guesses = [];
for (let index = 0; index < targetImageIds.length; index += 100) guesses.push(...await must(supabase.from("age_guesses").select("image_id").in("image_id", targetImageIds.slice(index, index + 100))));
const rated = new Set(guesses.map((guess) => Number(guess.image_id)));
const summary = profiles.map((profile) => {
  const eligible = images.filter((image) => image.uploader_user_id === profile.user_id && image.include_in_global_aw !== false && image.visibility === "everyone" && !image.hidden_by_admin && !image.hidden_by_suspension && Number(image.real_age_years) >= 16 && Number(image.real_age_years) <= 116 && image.taken_at && new Date(`${image.taken_at}T23:59:59Z`) <= new Date());
  const stat = stats.find((row) => row.user_id === profile.user_id);
  return { profile: profile.display_name, eligible_photos: eligible.length, rated_eligible_photos: eligible.filter((image) => rated.has(Number(image.id))).length, aw_age: stat?.aw_age ?? null, aw_score_norm_pct: stat?.aw_score_norm_pct ?? null, avg_accuracy_pct: stat?.avg_accuracy_pct ?? null, power_score: stat?.power_score ?? null, score_visible: Boolean(stat?.aw_age != null && stat?.aw_score_norm_pct != null) };
});
const ok = summary.every((row) => row.eligible_photos === row.rated_eligible_photos && row.score_visible);
console.log(JSON.stringify({ ok, profiles: summary }, null, 2));
if (!ok) process.exitCode = 1;
