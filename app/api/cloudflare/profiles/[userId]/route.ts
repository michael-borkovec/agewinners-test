/**
 * File purpose
 * - Return a public Cloudflare/D1 profile without sending fields the viewer may not see.
 * - Derive profile privacy, relationship, follow state, cover photos and AW summary on the server.
 * - Related APIs, components, or modules
 *   - app/users/[userId]/page.tsx
 *   - app/api/cloudflare/network/route.ts
 */

import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession } from "@/lib/cloudflare/runtime-auth";
import { publicLevel } from "@/lib/cloudflare/levels";
import { getCurrentAwMetrics } from "@/lib/cloudflare/aw-metrics";

export const runtime = "edge";

type Visibility = "everyone" | "contacts" | "private";
type Row = Record<string, unknown>;

const jsonColumns = ["native_languages", "other_languages", "primary_interests", "interests", "interests_custom", "life_goals", "life_goals_custom", "improvement_areas", "improvement_areas_custom", "activities", "activities_custom"];
const personalGroups: Array<{ visibility: string; hidden: string[]; fields: string[] }> = [
  { visibility: "contacts", hidden: ["bio_contacts_hidden"], fields: ["bio_contacts"] },
  { visibility: "profile_occupation_visibility", hidden: ["occupation_hidden", "is_student_hidden"], fields: ["occupation", "is_student"] },
  { visibility: "profile_education_visibility", hidden: ["education_level_hidden"], fields: ["education_level"] },
  { visibility: "profile_languages_visibility", hidden: ["native_languages_hidden", "other_languages_hidden"], fields: ["native_languages", "other_languages"] },
  { visibility: "profile_relationship_visibility", hidden: ["relationship_status_hidden"], fields: ["relationship_status"] },
  { visibility: "profile_motivation_visibility", hidden: ["motivation_text_hidden"], fields: ["motivation_text"] },
  { visibility: "profile_body_visibility", hidden: ["height_cm_hidden", "weight_kg_hidden"], fields: ["height_cm", "weight_kg"] },
  { visibility: "contacts", hidden: ["about_me_hidden"], fields: ["about_me"] },
  { visibility: "contacts", hidden: ["primary_interests_hidden"], fields: ["primary_interests"] },
  { visibility: "contacts", hidden: ["interests_hidden"], fields: ["interests", "interests_custom"] },
  { visibility: "contacts", hidden: ["life_goals_hidden"], fields: ["life_goals", "life_goals_custom"] },
  { visibility: "contacts", hidden: ["self_view_hidden"], fields: ["self_view"] },
  { visibility: "contacts", hidden: ["improvement_areas_hidden"], fields: ["improvement_areas", "improvement_areas_custom"] },
  { visibility: "contacts", hidden: ["activities_hidden"], fields: ["activities", "activities_custom"] },
  { visibility: "contacts", hidden: ["diet_preference_hidden"], fields: ["diet_preference"] },
  { visibility: "contacts", hidden: ["alcohol_use_hidden"], fields: ["alcohol_use"] },
  { visibility: "contacts", hidden: ["smoking_hidden"], fields: ["smoking"] },
  { visibility: "contacts", hidden: ["drugs_hidden"], fields: ["drug_light", "drug_hard"] },
  { visibility: "contacts", hidden: ["mindset_hidden"], fields: ["mindset"] },
  { visibility: "contacts", hidden: ["life_pace_hidden"], fields: ["life_pace"] },
];
import {filterSocial} from "@/lib/social/profiles";
const contactFields = ["website_url", "public_email", "contact_note"];

function toBoolean(value: unknown) { return Number(value) === 1 || value === true; }
function profileVisibility(value: unknown, fallback: Visibility = "contacts"): Visibility { return value === "everyone" || value === "contacts" || value === "private" ? value : fallback; }
function canSee(value: unknown, isSelf: boolean, isConnected: boolean, isPrivileged: boolean) {
  const selected = profileVisibility(value);
  return isSelf || isPrivileged || selected === "everyone" || (selected === "contacts" && isConnected);
}
function parseJsonColumns(row: Row) {
  const result: Row = { ...row };
  for (const key of jsonColumns) {
    if (typeof result[key] !== "string") continue;
    try { const parsed = JSON.parse(String(result[key])); result[key] = Array.isArray(parsed) ? parsed : []; } catch { result[key] = []; }
  }
  return result;
}
function hideGroup(row: Row, group: { visibility: string; hidden: string[]; fields: string[] }, isSelf: boolean, isConnected: boolean, isPrivileged: boolean) {
  const allowed = canSee(group.visibility === "contacts" ? "contacts" : row[group.visibility], isSelf, isConnected, isPrivileged);
  for (const field of group.fields) if (!allowed || group.hidden.some((key) => toBoolean(row[key]))) row[field] = null;
}
function toPublicProfile(row: Row, isSelf: boolean, isConnected: boolean, isPrivileged: boolean, blocked:boolean) {
  const profile = parseJsonColumns(row);
  const ageVisibility = profile.profile_age_visibility ?? (toBoolean(profile.allow_age_visible) ? "contacts" : "private");
  if (!toBoolean(profile.allow_age_visible) || !canSee(ageVisibility, isSelf, isConnected, isPrivileged)) profile.date_of_birth = null;
  for (const group of personalGroups) hideGroup(profile, group, isSelf, isConnected, isPrivileged);
  filterSocial(profile,isSelf,isConnected,isPrivileged,blocked);
  const contactsAllowed = !blocked && canSee(profile.social_links_visibility, isSelf, isConnected, isPrivileged);
  for (const field of contactFields) if (!contactsAllowed || toBoolean(profile[`${field}_hidden`])) profile[field] = null;
  delete profile.role;
  delete profile.super_user;
  return profile;
}
function publicChallenge(row: Row, canReadPrivate: boolean) {
  const challenge = { ...row };
  if (!canReadPrivate && challenge.private_goal_visibility !== "everyone") challenge.private_goal = null;
  return challenge;
}

export async function GET(request: Request, context: { params: Promise<{ userId: string }> }) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    const { userId } = await context.params;
    if (!userId) return Response.json({ error: "Profil není platný." }, { status: 400 });
    const [viewer, coreProfile, personalProfile, contactProfile] = await Promise.all([
      env.DB.prepare("SELECT role,super_user FROM user_profiles WHERE user_id=? AND account_status='active'").bind(session.user.id).first<Row>(),
      env.DB.prepare("SELECT * FROM user_profiles WHERE user_id=? AND account_status='active' LIMIT 1").bind(userId).first<Row>(),
      env.DB.prepare("SELECT * FROM user_profile_personal WHERE user_id=? LIMIT 1").bind(userId).first<Row>(),
      env.DB.prepare("SELECT * FROM user_profile_contacts WHERE user_id=? LIMIT 1").bind(userId).first<Row>(),
    ]);
    if (!viewer) return Response.json({ error: "Účet není aktivní." }, { status: 403 });
    if (!coreProfile) return Response.json({ profile: null });
    const profile = { ...coreProfile, ...personalProfile, ...contactProfile };
    const isSelf = userId === session.user.id;
    const isPrivileged = toBoolean(viewer.super_user) || viewer.role === "admin" || viewer.role === "moderator";
    const [connection, following, outgoing, incoming, blocked] = await Promise.all([
      isSelf ? Promise.resolve(null) : env.DB.prepare("SELECT 1 FROM connections WHERE status='accepted' AND ((user_id_a=? AND user_id_b=?) OR (user_id_b=? AND user_id_a=?)) LIMIT 1").bind(session.user.id, userId, session.user.id, userId).first(),
      isSelf ? Promise.resolve(null) : env.DB.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=? LIMIT 1").bind(session.user.id, userId).first(),
      isSelf ? Promise.resolve(null) : env.DB.prepare("SELECT id FROM connection_requests WHERE requester_id=? AND target_id=? AND status='pending' LIMIT 1").bind(session.user.id, userId).first<Row>(),
      isSelf ? Promise.resolve(null) : env.DB.prepare("SELECT id FROM connection_requests WHERE requester_id=? AND target_id=? AND status='pending' LIMIT 1").bind(userId, session.user.id).first<Row>(),
      isSelf ? Promise.resolve(null) : env.DB.prepare("SELECT 1 FROM blocked_users WHERE (blocker_user_id=?1 AND blocked_user_id=?2) OR (blocker_user_id=?2 AND blocked_user_id=?1) LIMIT 1").bind(session.user.id,userId).first(),
    ]);
    const isConnected = Boolean(connection);
    const relationship = isSelf ? { kind: "self" } : isConnected ? { kind: "connected" } : outgoing?.id ? { kind: "outgoing_request", requestId: String(outgoing.id) } : incoming?.id ? { kind: "incoming_request", requestId: String(incoming.id) } : { kind: "none" };
    const canViewAge = isSelf || isPrivileged || (
      toBoolean(profile.allow_age_visible)
      && (profile.profile_age_visibility === "everyone" || (profile.profile_age_visibility === "contacts" && isConnected))
    );
    const [challenges, metrics, coverRows] = await Promise.all([
      env.DB.prepare("SELECT * FROM aw_challenges WHERE owner_user_id=? AND status IN ('active','completed','extended') AND (?=1 OR visibility='everyone' OR (visibility='contacts' AND ?=1)) ORDER BY created_at DESC LIMIT 6").bind(userId, isSelf || isPrivileged ? 1 : 0, isConnected ? 1 : 0).all<Row>(),
      canViewAge ? getCurrentAwMetrics(env.DB, userId) : Promise.resolve(null),
      env.DB.prepare("SELECT DISTINCT image.id FROM images image JOIN post_images pi ON pi.image_id=image.id JOIN posts post ON post.id=pi.post_id WHERE image.uploader_user_id=? AND COALESCE(image.hidden_by_admin,0)=0 AND COALESCE(image.hidden_by_suspension,0)=0 AND image.visibility='everyone' AND post.visibility='everyone' AND COALESCE(post.hidden_by_suspension,0)=0 ORDER BY image.created_at DESC LIMIT 4").bind(userId).all<Row>(),
    ]);
    return Response.json({
      profile: {...toPublicProfile(profile, isSelf, isConnected, isPrivileged,Boolean(blocked)),community:await publicLevel(env.DB,userId)},
      relationship,
      isFollowing: Boolean(following),
      challenges: challenges.results.map((row) => publicChallenge(row, isSelf || isPrivileged)),
      metrics: { awAge: metrics?.awAge ?? null, awScoreNormPct: metrics?.awScoreNormPct ?? null },
      coverImages: coverRows.results.map((row) => `/api/cloudflare/media/${Number(row.id)}?size=thumb`),
    });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return Response.json({ error: error.message }, { status: 503 });
    console.error(JSON.stringify({ message: "cloudflare_public_profile_read_failed", error: error instanceof Error ? error.message : "Unknown error" }));
    return Response.json({ error: "Profil se nepodařilo načíst." }, { status: 500 });
  }
}
