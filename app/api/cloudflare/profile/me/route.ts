/**
 * Experimental D1 endpoint for the current user's own core profile.
 * Enforces server-derived identity and active-account status before returning data.
 */

import { env } from "cloudflare:workers";
import {
  CloudflareAuthUnavailableError,
  getCloudflareReadSession, getCloudflareSession,
} from "@/lib/cloudflare/runtime-auth";
import { findCloudflareOwnProfile } from "@/lib/cloudflare/profile-repository";
import { isAgeWithinAwRange } from "@/lib/cloudflare/registration";

import {isAudience,isNetwork,profileUrl} from "@/lib/social/profiles";
export const runtime = "edge";

const personalColumns = new Set(["bio_contacts","bio_contacts_hidden","occupation","occupation_hidden","is_student","is_student_hidden","education_level","education_level_hidden","native_languages","native_languages_hidden","other_languages","other_languages_hidden","relationship_status","relationship_status_hidden","motivation_text","motivation_text_hidden","height_cm","height_cm_hidden","weight_kg","weight_kg_hidden","about_me","about_me_hidden","primary_interests","primary_interests_hidden","interests","interests_custom","interests_hidden","life_goals","life_goals_custom","life_goals_hidden","self_view","self_view_hidden","improvement_areas","improvement_areas_custom","improvement_areas_hidden","activities","activities_custom","activities_hidden","diet_preference","diet_preference_hidden","alcohol_use","alcohol_use_hidden","smoking","smoking_hidden","drug_light","drug_hard","drugs_hidden","mindset","mindset_hidden","life_pace","life_pace_hidden"]);
const contactColumns = new Set(["website_url","website_url_hidden","public_email","public_email_hidden","contact_note","contact_note_hidden","social_links_visibility","profile_age_visibility","profile_occupation_visibility","profile_education_visibility","profile_languages_visibility","profile_relationship_visibility","profile_motivation_visibility","profile_body_visibility"]);
const preferenceColumns = new Set(["notify_connection_requests","notify_connection_declined","notify_contact_removed","notify_follow_started","notify_follow_stopped","notify_photo_commented","wellbeing_daily_entry_visibility_default"]);
const jsonPersonalColumns = new Set(["native_languages","other_languages","primary_interests","interests","interests_custom","life_goals","life_goals_custom","improvement_areas","improvement_areas_custom","activities","activities_custom"]);
const coreColumns = new Set(["display_name","bio","avatar_url","gender","city","country","default_post_visibility","default_album_visibility","default_image_visibility","default_age_reveal_mode","default_age_reveal_delay_days","allow_age_visible","allow_connection_requests","allow_following","anonymous_guesses_default","personalization_ads_consent","personalization_ads_consent_at"]);
const booleanColumns = new Set(["bio_contacts_hidden","occupation_hidden","is_student","is_student_hidden","education_level_hidden","native_languages_hidden","other_languages_hidden","relationship_status_hidden","motivation_text_hidden","height_cm_hidden","weight_kg_hidden","about_me_hidden","primary_interests_hidden","interests_hidden","life_goals_hidden","self_view_hidden","improvement_areas_hidden","activities_hidden","diet_preference_hidden","alcohol_use_hidden","smoking_hidden","drugs_hidden","mindset_hidden","life_pace_hidden","website_url_hidden","public_email_hidden","instagram_url_hidden","facebook_url_hidden","tiktok_url_hidden","youtube_url_hidden","linkedin_url_hidden","x_url_hidden","contact_note_hidden","notify_connection_requests","notify_connection_declined","notify_contact_removed","notify_follow_started","notify_follow_stopped","notify_photo_commented","allow_age_visible","allow_connection_requests","allow_following","anonymous_guesses_default","personalization_ads_consent"]);

function profileValue(key: string, value: unknown) {
  if (jsonPersonalColumns.has(key)) return Array.isArray(value) ? JSON.stringify(value) : value == null ? null : String(value);
  if (booleanColumns.has(key)) return value ? 1 : 0;
  if (typeof value === "string") return value.trim().slice(0, 2000) || null;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseProfileRow(row: Record<string, unknown>) {
  const result: Record<string, unknown> = { ...row };
  for (const key of jsonPersonalColumns) {
    const value = result[key]; if (typeof value !== "string") continue;
    try { const parsed=JSON.parse(value); if (Array.isArray(parsed)) result[key]=parsed; } catch { /* Legacy plain text remains readable. */ }
  }
  return result;
}

async function loadProfile(database: D1Database, userId: string) {
  const [core, personal, contacts, preferences] = await Promise.all([
    database.prepare("SELECT * FROM user_profiles WHERE user_id=? LIMIT 1").bind(userId).first<Record<string,unknown>>(),
    database.prepare("SELECT * FROM user_profile_personal WHERE user_id=? LIMIT 1").bind(userId).first<Record<string,unknown>>(),
    database.prepare("SELECT * FROM user_profile_contacts WHERE user_id=? LIMIT 1").bind(userId).first<Record<string,unknown>>(),
    database.prepare("SELECT * FROM user_profile_preferences WHERE user_id=? LIMIT 1").bind(userId).first<Record<string,unknown>>(),
  ]);
  return core ? parseProfileRow({ ...core, ...personal, ...contacts, ...preferences }) : null;
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) {
      return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    }

    const profile = await findCloudflareOwnProfile(env.DB, session.user.id);
    if (!profile) {
      return Response.json({ error: "Profil nebyl nalezen." }, { status: 404 });
    }
    if (profile.accountStatus !== "active") {
      return Response.json({ error: "Účet není aktivní." }, { status: 403 });
    }

    const fullProfile = await loadProfile(env.DB, session.user.id);
    return Response.json({
      user: {
        id: session.user.id,
        email: session.user.email,
        emailVerified: session.user.emailVerified,
      },
      profile: fullProfile ?? profile,
    });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) {
      return Response.json({ error: error.message }, { status: 503 });
    }

    console.error(
      JSON.stringify({
        message: "cloudflare_profile_me_failed",
        error: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return Response.json({ error: "Profil se nepodařilo načíst." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    const existing = await findCloudflareOwnProfile(env.DB, session.user.id);
    if (!existing || existing.accountStatus !== "active") return Response.json({ error: "Účet není aktivní." }, { status: 403 });
    const body = await request.json() as Record<string, unknown>;
    if(body.action==="social"){
      if(request.headers.get("origin")!==new URL(request.url).origin)return Response.json({error:"Neplatný původ požadavku."},{status:403});
      const {id,url,audience}=body;
      if(!isNetwork(id)||!isAudience(audience)||typeof url!=="string")return Response.json({error:"Neplatné nastavení sítě."},{status:400});
      const normalized=profileUrl(id,url);
      if(url.trim()&&!normalized)return Response.json({error:"Zkontroluj odkaz na profil."},{status:400});
      const field=id+"_url";
      // Legacy readers must hide non-public links even if the global group is later widened.
      await env.DB.prepare("INSERT INTO user_profile_contacts(user_id,"+field+","+field+"_hidden,social_audiences) VALUES(?1,?2,?3,json_object(?4,?5)) ON CONFLICT(user_id) DO UPDATE SET "+field+"=?2,"+field+"_hidden=?3,social_audiences=json_set(social_audiences,'$.'||?4,?5)").bind(session.user.id,normalized,Number(!normalized||audience!=="everyone"),id,normalized?audience:"private").run();
      return Response.json({ok:true});
    }
    if (body.action === "backfill") { const entity=String(body.entity??""); const visibility=String(body.visibility??""); if(!["posts","albums","images"].includes(entity)||!["everyone","contacts","private"].includes(visibility))return Response.json({error:"Zpětná změna není platná."},{status:400}); const config=entity==="posts"?["posts","visibility","author_user_id"]:entity==="albums"?["albums","visibility","owner_user_id"]:["images","visibility","uploader_user_id"]; const result=await env.DB.prepare(`UPDATE ${config[0]} SET ${config[1]}=? WHERE ${config[2]}=?`).bind(visibility,session.user.id).run(); return Response.json({ok:true,count:Number(result.meta.changes??0)}); }
    if (body.date_of_birth !== undefined && !(existing.superUser || !existing.dateOfBirth)) return Response.json({ error: "Datum narození po aktivaci může změnit jen správce." }, { status: 403 });
    if (body.date_of_birth !== undefined && !isAgeWithinAwRange(body.date_of_birth)) return Response.json({ error: "Datum narození musí odpovídat věku od 16 do 116 let." }, { status: 400 });
    const requestCoreColumns = body.date_of_birth !== undefined ? new Set([...coreColumns, "date_of_birth"]) : coreColumns;
    const privacyHidden: Record<string, string[]> = { profile_occupation_visibility:["occupation_hidden"], profile_education_visibility:["is_student_hidden","education_level_hidden"], profile_languages_visibility:["native_languages_hidden","other_languages_hidden"], profile_relationship_visibility:["relationship_status_hidden"], profile_motivation_visibility:["motivation_text_hidden"], profile_body_visibility:["height_cm_hidden","weight_kg_hidden"],  };
    for(const [privacyKey,hiddenKeys] of Object.entries(privacyHidden)){if(body[privacyKey]===undefined)continue;for(const hiddenKey of hiddenKeys)body[hiddenKey]=body[privacyKey]==="private";} if(body.profile_age_visibility!==undefined)body.allow_age_visible=body.profile_age_visibility!=="private";
    const groups = [["user_profiles", requestCoreColumns],["user_profile_personal", personalColumns],["user_profile_contacts", contactColumns],["user_profile_preferences", preferenceColumns]] as const;
    let changed=false;
    for (const [table, columns] of groups) { const update=Object.entries(body).filter(([key])=>columns.has(key)); if(!update.length)continue; changed=true; if(table!=="user_profiles")await env.DB.prepare(`INSERT INTO ${table} (user_id) VALUES (?) ON CONFLICT(user_id) DO NOTHING`).bind(session.user.id).run(); const assignments=update.map(([key])=>`${key}=?`).join(", "); const values=update.map(([key,value])=>profileValue(key,value)); await env.DB.prepare(`UPDATE ${table} SET ${assignments}${table==="user_profiles"?", updated_at=CURRENT_TIMESTAMP":""} WHERE user_id=?`).bind(...values,session.user.id).run(); }
    if (!changed) return Response.json({ error: "Není co uložit." }, { status: 400 });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof CloudflareAuthUnavailableError) return Response.json({ error: error.message }, { status: 503 });
    if (error instanceof SyntaxError) return Response.json({ error: "Požadavek nemá platný formát." }, { status: 400 });
    return Response.json({ error: "Profil se nepodařilo uložit." }, { status: 500 });
  }
}
