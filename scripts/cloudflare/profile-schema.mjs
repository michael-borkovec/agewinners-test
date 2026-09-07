/**
 * Shared mapping for the D1 user profile split.
 * Keeps schema generation and AI-only data export in sync.
 */

export const PROFILE_CORE_COLUMNS = new Set([
  "user_id",
  "display_name",
  "avatar_url",
  "bio",
  "date_of_birth",
  "gender",
  "city",
  "country",
  "default_post_visibility",
  "default_album_visibility",
  "default_image_visibility",
  "default_age_reveal_mode",
  "default_age_reveal_delay_days",
  "profile_data",
  "created_at",
  "updated_at",
  "super_user",
  "allow_connection_requests",
  "allow_following",
  "allow_connections",
  "anonymous_guesses_default",
  "aw_guesses_count",
  "aw_accuracy_sum",
  "allow_age_visible",
  "role",
  "age_reveal_mode",
  "age_reveal_delay_days",
  "comments_visibility",
  "personalization_ads_consent",
  "personalization_ads_consent_at",
  "registration_number",
  "account_status",
  "suspended_at",
  "suspended_by",
  "suspension_reason",
  "is_ai_test_user",
]);

export function profileTableForColumn(name) {
  if (PROFILE_CORE_COLUMNS.has(name)) return "user_profiles";
  if (name.startsWith("notify_") || name.startsWith("wellbeing_")) {
    return "user_profile_preferences";
  }
  if (
    name === "social_links_visibility" ||
    name.startsWith("profile_") ||
    /^(website_url|public_email|instagram_url|facebook_url|tiktok_url|youtube_url|linkedin_url|x_url|contact_note)(?:_hidden)?$/.test(name)
  ) {
    return "user_profile_contacts";
  }
  return "user_profile_personal";
}
