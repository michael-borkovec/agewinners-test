/**
 * Generated D1 schema draft for AgeWinners.
 * Source: backups/before-aw-migration-20260802-schema.sql
 * Do not deploy until schema-conversion-report.json is reviewed and API-level
 * authorization/AW parity tests pass. PostgreSQL RLS/functions are not copied.
 */

PRAGMA foreign_keys = ON;

create table "auth_users" ("id" text not null primary key, "name" text not null, "email" text not null unique, "email_verified" integer not null, "image" text, "created_at" date not null, "updated_at" date not null, "legacy_supabase_id" text unique, "must_reset_password" integer not null);

create table "auth_sessions" ("id" text not null primary key, "expires_at" date not null, "token" text not null unique, "created_at" date not null, "updated_at" date not null, "ip_address" text, "user_agent" text, "user_id" text not null references "auth_users" ("id") on delete cascade);

create table "auth_accounts" ("id" text not null primary key, "issuer" text not null, "account_id" text not null, "provider_id" text not null, "user_id" text not null references "auth_users" ("id") on delete cascade, "access_token" text, "refresh_token" text, "id_token" text, "access_token_expires_at" date, "refresh_token_expires_at" date, "scope" text, "password" text, "created_at" date not null, "updated_at" date not null);

create table "auth_verifications" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expires_at" date not null, "created_at" date not null, "updated_at" date not null);

create table "auth_rate_limits" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "last_request" bigint not null);

create index "auth_sessions_user_id_idx" on "auth_sessions" ("user_id");

create index "auth_accounts_user_id_idx" on "auth_accounts" ("user_id");

create index "auth_verifications_identifier_idx" on "auth_verifications" ("identifier");

create unique index "auth_accounts_issuer_account_id_uidx" on "auth_accounts" ("issuer", "account_id");

CREATE TABLE albums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id TEXT NOT NULL,
  title text NOT NULL,
  description text,
  album_taken_at TEXT,
  visibility TEXT DEFAULT 'everyone' NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  year INTEGER,
  aw_age REAL,
  FOREIGN KEY (owner_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE post_albums (
  post_id INTEGER NOT NULL,
  album_id INTEGER NOT NULL,
  sort_order INTEGER DEFAULT 0 NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (post_id, album_id),
  FOREIGN KEY (album_id) REFERENCES albums (id) ON DELETE CASCADE,
  FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE
);

CREATE TABLE age_guesses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_id INTEGER NOT NULL,
  guesser_user_id TEXT NOT NULL,
  guessed_age INTEGER NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  weight_at_guess REAL DEFAULT 0.8,
  is_anonymous INTEGER DEFAULT 0 NOT NULL,
  FOREIGN KEY (guesser_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE
);

CREATE TABLE album_images (
  album_id INTEGER NOT NULL,
  image_id INTEGER NOT NULL,
  sort_order INTEGER DEFAULT 0 NOT NULL,
  PRIMARY KEY (album_id, image_id),
  FOREIGN KEY (album_id) REFERENCES albums (id) ON DELETE CASCADE,
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE
);

CREATE TABLE app_runtime_settings (
  setting_key text NOT NULL,
  int_value INTEGER,
  text_value text,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (setting_key),
  FOREIGN KEY (updated_by) REFERENCES auth_users (id) ON DELETE SET NULL
);

CREATE TABLE article_ai_results (
  id TEXT NOT NULL,
  article_id TEXT NOT NULL,
  summary_cs text NOT NULL,
  category text NOT NULL,
  geography text NOT NULL,
  keywords_json TEXT DEFAULT '[]' NOT NULL,
  topic_label text NOT NULL,
  confidence_note text,
  model_name text,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  geography_path_json TEXT DEFAULT '[]' NOT NULL,
  PRIMARY KEY (id),
  UNIQUE (article_id),
  FOREIGN KEY (article_id) REFERENCES articles (id) ON DELETE CASCADE
);

CREATE TABLE articles (
  id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  url text NOT NULL,
  title text NOT NULL,
  published_at TEXT,
  raw_excerpt text,
  raw_content text,
  image_url text,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (id),
  UNIQUE (url),
  FOREIGN KEY (source_id) REFERENCES sources (id) ON DELETE CASCADE
);

CREATE TABLE aw_challenge_images (
  challenge_id TEXT NOT NULL,
  image_id INTEGER NOT NULL,
  source text NOT NULL,
  locked_in_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  was_experimental_at_lock INTEGER DEFAULT 0 NOT NULL,
  PRIMARY KEY (challenge_id, image_id),
  FOREIGN KEY (challenge_id) REFERENCES aw_challenges (id) ON DELETE CASCADE,
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE
);

CREATE TABLE aw_challenges (
  id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  title text NOT NULL,
  public_message text,
  private_goal text,
  private_goal_visibility text DEFAULT 'private' NOT NULL,
  visibility text DEFAULT 'private' NOT NULL,
  status text DEFAULT 'active' NOT NULL,
  start_date TEXT DEFAULT CURRENT_DATE NOT NULL,
  target_date_original TEXT NOT NULL,
  target_date_current TEXT NOT NULL,
  baseline_aw_score_norm_pct REAL,
  target_aw_score_norm_pct REAL NOT NULL,
  photo_scope text NOT NULL,
  challenge_tag text,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  activated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  completed_at TEXT,
  extended_at TEXT,
  private_goal_published_at TEXT,
  include_experimental_images INTEGER DEFAULT 0 NOT NULL,
  PRIMARY KEY (id),
  FOREIGN KEY (owner_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE aw_user_stats_history (
  user_id TEXT NOT NULL,
  snapshot_date TEXT DEFAULT CURRENT_DATE NOT NULL,
  aw_age REAL,
  aw_score_norm_pct REAL,
  avg_accuracy_pct REAL,
  power_score REAL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (user_id, snapshot_date),
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE blocked_users (
  blocker_user_id TEXT NOT NULL,
  blocked_user_id TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  reason text,
  PRIMARY KEY (blocker_user_id, blocked_user_id),
  FOREIGN KEY (blocked_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (blocker_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE comment_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL,
  reporter_user_id TEXT NOT NULL,
  reason text NOT NULL,
  details text,
  status text DEFAULT 'open' NOT NULL,
  admin_note text,
  reviewed_at TEXT,
  reviewed_by TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (comment_id) REFERENCES comments (id) ON DELETE CASCADE,
  FOREIGN KEY (reporter_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES auth_users (id) ON DELETE SET NULL
);

CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_user_id TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  image_id INTEGER,
  parent_comment_id INTEGER,
  body text NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT,
  is_deleted INTEGER DEFAULT 0 NOT NULL,
  is_hidden_by_moderation INTEGER DEFAULT 0 NOT NULL,
  target_type text NOT NULL,
  author_snapshot_display_name text,
  author_snapshot_avatar_url text,
  hidden_by_suspension INTEGER DEFAULT 0 NOT NULL,
  story_id INTEGER,
  FOREIGN KEY (author_user_id) REFERENCES user_profiles (user_id) ON DELETE CASCADE,
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE,
  FOREIGN KEY (parent_comment_id) REFERENCES comments (id) ON DELETE CASCADE,
  FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
  FOREIGN KEY (story_id) REFERENCES post_stories (id) ON DELETE CASCADE
);

CREATE TABLE connection_requests (
  id TEXT NOT NULL,
  requester_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  status text NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  responded_at TEXT,
  PRIMARY KEY (id),
  FOREIGN KEY (requester_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (target_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE connections (
  id TEXT NOT NULL,
  user_id_a TEXT NOT NULL,
  user_id_b TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  status text NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (id),
  FOREIGN KEY (requested_by) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id_b) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id_a) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE follows (
  follower_id TEXT NOT NULL,
  following_id TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (follower_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (following_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE hidden_images (
  user_id TEXT NOT NULL,
  image_id INTEGER NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (user_id, image_id),
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE hidden_posts (
  user_id TEXT NOT NULL,
  post_id INTEGER NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (user_id, post_id),
  FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE image_aw_directions (
  image_id INTEGER NOT NULL,
  direction_key text NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (image_id, direction_key),
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE
);

CREATE TABLE image_likes (
  image_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  reaction text DEFAULT 'like' NOT NULL,
  PRIMARY KEY (image_id, user_id),
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE image_moderation_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_id INTEGER,
  uploader_user_id TEXT NOT NULL,
  event_type text NOT NULL,
  report_id INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  moderator_user_id TEXT NOT NULL,
  reason text,
  note text,
  FOREIGN KEY (moderator_user_id) REFERENCES auth_users (id) ON DELETE SET NULL,
  FOREIGN KEY (report_id) REFERENCES image_reports (id) ON DELETE SET NULL,
  FOREIGN KEY (uploader_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE image_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_id INTEGER NOT NULL,
  reporter_user_id TEXT NOT NULL,
  reason text NOT NULL,
  details text,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  status text DEFAULT 'open' NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT,
  admin_note text,
  penalty_coef REAL,
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE,
  FOREIGN KEY (reporter_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES auth_users (id) ON DELETE SET NULL
);

CREATE TABLE image_tags (
  image_id INTEGER NOT NULL,
  tag text NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (image_id, tag),
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE
);

CREATE TABLE images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uploader_user_id TEXT NOT NULL,
  storage_path text NOT NULL,
  public_url text NOT NULL,
  taken_at TEXT NOT NULL,
  real_age_years INTEGER NOT NULL,
  visibility TEXT DEFAULT 'everyone' NOT NULL,
  age_reveal_mode TEXT DEFAULT 'delayed' NOT NULL,
  age_reveal_delay_days INTEGER DEFAULT 3 NOT NULL,
  guesses_count INTEGER DEFAULT 0 NOT NULL,
  avg_guessed_age REAL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  aw_age_image REAL,
  aw_context TEXT DEFAULT 'full_body' NOT NULL,
  include_in_global_aw INTEGER DEFAULT 1 NOT NULL,
  photo_category TEXT DEFAULT 'bezna' NOT NULL,
  comment TEXT,
  storage_path_thumb text,
  public_url_thumb text,
  verified_at TEXT,
  verified_by TEXT,
  storage_path_medium text,
  public_url_medium text,
  hidden_by_suspension INTEGER DEFAULT 0 NOT NULL,
  hidden_by_admin INTEGER DEFAULT 0 NOT NULL,
  hidden_by_admin_at TEXT,
  hidden_by_admin_by TEXT,
  FOREIGN KEY (hidden_by_admin_by) REFERENCES auth_users (id) ON DELETE SET NULL,
  FOREIGN KEY (uploader_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE message_reactions (
  message_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  emoji text NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (message_id, user_id, emoji),
  FOREIGN KEY (message_id) REFERENCES messages (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE message_thread_participants (
  thread_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  joined_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  last_read_message_id INTEGER,
  last_read_at TEXT,
  is_archived INTEGER DEFAULT 0 NOT NULL,
  is_muted INTEGER DEFAULT 0 NOT NULL,
  thread_folder text DEFAULT 'inbox' NOT NULL,
  is_starred INTEGER DEFAULT 0 NOT NULL,
  PRIMARY KEY (thread_id, user_id),
  FOREIGN KEY (thread_id) REFERENCES message_threads (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE message_thread_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id INTEGER NOT NULL,
  reporter_user_id TEXT NOT NULL,
  reason text NOT NULL,
  details text,
  status text DEFAULT 'open' NOT NULL,
  admin_note text,
  reviewed_at TEXT,
  reviewed_by TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (reporter_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES auth_users (id) ON DELETE SET NULL,
  FOREIGN KEY (thread_id) REFERENCES message_threads (id) ON DELETE CASCADE
);

CREATE TABLE message_threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_kind text NOT NULL,
  connection_request_id TEXT,
  connection_user_id_a TEXT,
  connection_user_id_b TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  last_message_at TEXT,
  last_message_preview text,
  subject_user_id TEXT,
  created_by_user_id TEXT,
  FOREIGN KEY (connection_request_id) REFERENCES connection_requests (id) ON DELETE SET NULL,
  FOREIGN KEY (connection_user_id_a) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (connection_user_id_b) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_user_id) REFERENCES auth_users (id) ON DELETE SET NULL,
  FOREIGN KEY (subject_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id INTEGER NOT NULL,
  sender_user_id TEXT NOT NULL,
  body text NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  edited_at TEXT,
  deleted_at TEXT,
  reply_to_message_id INTEGER,
  FOREIGN KEY (reply_to_message_id) REFERENCES messages (id) ON DELETE SET NULL,
  FOREIGN KEY (sender_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (thread_id) REFERENCES message_threads (id) ON DELETE CASCADE
);

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  actor_user_id TEXT,
  type text NOT NULL,
  entity_id TEXT,
  is_read INTEGER DEFAULT 0 NOT NULL,
  read_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  entity_bigint_id INTEGER,
  FOREIGN KEY (actor_user_id) REFERENCES auth_users (id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE post_images (
  post_id INTEGER NOT NULL,
  image_id INTEGER NOT NULL,
  sort_order INTEGER DEFAULT 0 NOT NULL,
  position INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (post_id, image_id),
  FOREIGN KEY (image_id) REFERENCES images (id) ON DELETE CASCADE,
  FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE
);

CREATE TABLE post_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  reporter_user_id TEXT NOT NULL,
  reason text NOT NULL,
  details text,
  status text DEFAULT 'open' NOT NULL,
  admin_note text,
  reviewed_at TEXT,
  reviewed_by TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
  FOREIGN KEY (reporter_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES auth_users (id) ON DELETE SET NULL
);

CREATE TABLE post_stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  author_user_id TEXT NOT NULL,
  body text DEFAULT '' NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT,
  hidden_by_moderation INTEGER DEFAULT 0 NOT NULL,
  hidden_by_moderation_at TEXT,
  hidden_by_moderation_by TEXT,
  hidden_by_suspension INTEGER DEFAULT 0 NOT NULL,
  UNIQUE (post_id),
  FOREIGN KEY (author_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (hidden_by_moderation_by) REFERENCES auth_users (id),
  FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE
);

CREATE TABLE post_story_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  story_id INTEGER NOT NULL,
  uploader_user_id TEXT NOT NULL,
  storage_path text NOT NULL,
  public_url text NOT NULL,
  storage_path_medium text,
  public_url_medium text,
  storage_path_thumb text,
  public_url_thumb text,
  sort_order INTEGER DEFAULT 0 NOT NULL,
  alt_text text,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  hidden_by_moderation INTEGER DEFAULT 0 NOT NULL,
  hidden_by_suspension INTEGER DEFAULT 0 NOT NULL,
  FOREIGN KEY (story_id) REFERENCES post_stories (id) ON DELETE CASCADE,
  FOREIGN KEY (uploader_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE post_story_likes (
  story_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  reaction text DEFAULT 'like' NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (story_id, user_id),
  FOREIGN KEY (story_id) REFERENCES post_stories (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE post_story_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  story_id INTEGER NOT NULL,
  reporter_user_id TEXT NOT NULL,
  reason text NOT NULL,
  details text,
  status text DEFAULT 'open' NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT,
  admin_note text,
  FOREIGN KEY (reporter_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES auth_users (id),
  FOREIGN KEY (story_id) REFERENCES post_stories (id) ON DELETE CASCADE
);

CREATE TABLE post_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  viewer_user_id TEXT,
  viewed_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE,
  FOREIGN KEY (viewer_user_id) REFERENCES auth_users (id) ON DELETE SET NULL
);

CREATE TABLE posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_user_id TEXT NOT NULL,
  text text NOT NULL,
  subtitle text,
  time_label text,
  visibility TEXT DEFAULT 'everyone' NOT NULL,
  views_count INTEGER DEFAULT 0 NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  pending_album INTEGER DEFAULT 0 NOT NULL,
  pending_album_title text,
  images_count INTEGER DEFAULT 0 NOT NULL,
  albums_count INTEGER DEFAULT 0 NOT NULL,
  cover_image_id INTEGER,
  title text,
  body text,
  album_id INTEGER,
  hidden_by_suspension INTEGER DEFAULT 0 NOT NULL,
  FOREIGN KEY (album_id) REFERENCES albums (id) ON DELETE SET NULL,
  FOREIGN KEY (author_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE profile_visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  viewed_user_id TEXT NOT NULL,
  viewer_user_id TEXT NOT NULL,
  viewed_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  FOREIGN KEY (viewed_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (viewer_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE referral_codes (
  user_id TEXT NOT NULL,
  slug text NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (user_id),
  UNIQUE (slug),
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE referrals (
  id TEXT NOT NULL,
  referrer_user_id TEXT NOT NULL,
  referred_user_id TEXT NOT NULL,
  referral_slug text NOT NULL,
  registered_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  activated_at TEXT,
  bonus_expires_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (id),
  UNIQUE (referred_user_id),
  FOREIGN KEY (referred_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (referrer_user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE sources (
  id TEXT NOT NULL,
  name text NOT NULL,
  base_url text NOT NULL,
  rss_url text NOT NULL,
  is_active INTEGER DEFAULT 1 NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (id),
  UNIQUE (base_url)
);

CREATE TABLE user_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  contact_user_id TEXT NOT NULL,
  status TEXT DEFAULT 'pending' NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  UNIQUE (user_id, contact_user_id),
  FOREIGN KEY (contact_user_id) REFERENCES auth_users (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE user_daily_logins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  login_day TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  UNIQUE (user_id, login_day)
);

CREATE TABLE user_login_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  session_id text NOT NULL,
  source text DEFAULT 'auth_session' NOT NULL,
  logged_in_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  UNIQUE (user_id, session_id),
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE user_presence (
  user_id TEXT NOT NULL,
  last_seen_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE user_profiles (
  user_id TEXT NOT NULL,
  display_name text DEFAULT 'AgeWinners uživatel' NOT NULL,
  avatar_url text,
  bio text,
  date_of_birth TEXT,
  gender text,
  city text,
  country text,
  default_post_visibility TEXT DEFAULT 'everyone' NOT NULL,
  default_album_visibility TEXT DEFAULT 'everyone' NOT NULL,
  default_image_visibility TEXT DEFAULT 'everyone' NOT NULL,
  default_age_reveal_mode TEXT DEFAULT 'delayed' NOT NULL,
  default_age_reveal_delay_days INTEGER DEFAULT 3 NOT NULL,
  profile_data TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  super_user INTEGER DEFAULT 0 NOT NULL,
  allow_connection_requests INTEGER DEFAULT 1 NOT NULL,
  allow_following INTEGER DEFAULT 1 NOT NULL,
  allow_connections INTEGER DEFAULT 1 NOT NULL,
  anonymous_guesses_default INTEGER DEFAULT 0 NOT NULL,
  aw_guesses_count INTEGER DEFAULT 0 NOT NULL,
  aw_accuracy_sum REAL DEFAULT 0 NOT NULL,
  allow_age_visible INTEGER DEFAULT 1 NOT NULL,
  role TEXT DEFAULT 'user' NOT NULL,
  age_reveal_mode TEXT DEFAULT 'never' NOT NULL,
  age_reveal_delay_days INTEGER DEFAULT 0 NOT NULL,
  comments_visibility text DEFAULT 'everyone' NOT NULL,
  personalization_ads_consent INTEGER DEFAULT 0 NOT NULL,
  personalization_ads_consent_at TEXT,
  registration_number INTEGER,
  account_status text DEFAULT 'active' NOT NULL,
  suspended_at TEXT,
  suspended_by TEXT,
  suspension_reason text,
  is_ai_test_user INTEGER DEFAULT 0 NOT NULL,
  PRIMARY KEY (user_id),
  FOREIGN KEY (suspended_by) REFERENCES auth_users (id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE user_profile_personal (
  user_id TEXT NOT NULL,
  bio_contacts text,
  bio_contacts_hidden INTEGER DEFAULT 0 NOT NULL,
  occupation text,
  occupation_hidden INTEGER DEFAULT 0 NOT NULL,
  is_student INTEGER DEFAULT 0 NOT NULL,
  is_student_hidden INTEGER DEFAULT 0 NOT NULL,
  education_level text,
  education_level_hidden INTEGER DEFAULT 0 NOT NULL,
  native_languages TEXT,
  native_languages_hidden INTEGER DEFAULT 0 NOT NULL,
  other_languages TEXT,
  other_languages_hidden INTEGER DEFAULT 0 NOT NULL,
  relationship_status text,
  relationship_status_hidden INTEGER DEFAULT 0 NOT NULL,
  motivation_text text,
  motivation_text_hidden INTEGER DEFAULT 0 NOT NULL,
  height_cm INTEGER,
  height_cm_hidden INTEGER DEFAULT 0 NOT NULL,
  weight_kg INTEGER,
  weight_kg_hidden INTEGER DEFAULT 0 NOT NULL,
  about_me text,
  about_me_hidden INTEGER DEFAULT 0 NOT NULL,
  primary_interests TEXT,
  primary_interests_hidden INTEGER DEFAULT 0 NOT NULL,
  interests TEXT,
  interests_custom TEXT,
  interests_hidden INTEGER DEFAULT 0 NOT NULL,
  life_goals TEXT,
  life_goals_custom TEXT,
  life_goals_hidden INTEGER DEFAULT 0 NOT NULL,
  self_view text,
  self_view_hidden INTEGER DEFAULT 0 NOT NULL,
  improvement_areas TEXT,
  improvement_areas_custom TEXT,
  improvement_areas_hidden INTEGER DEFAULT 0 NOT NULL,
  activities TEXT,
  activities_custom TEXT,
  activities_hidden INTEGER DEFAULT 0 NOT NULL,
  diet_preference text,
  diet_preference_hidden INTEGER DEFAULT 0 NOT NULL,
  alcohol_use text,
  alcohol_use_hidden INTEGER DEFAULT 0 NOT NULL,
  smoking text,
  smoking_hidden INTEGER DEFAULT 0 NOT NULL,
  drug_light INTEGER,
  drug_hard INTEGER,
  drugs_hidden INTEGER DEFAULT 0 NOT NULL,
  mindset text,
  mindset_hidden INTEGER DEFAULT 0 NOT NULL,
  life_pace text,
  life_pace_hidden INTEGER DEFAULT 0 NOT NULL,
  PRIMARY KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES user_profiles (user_id) ON DELETE CASCADE
);

CREATE TABLE user_profile_contacts (
  user_id TEXT NOT NULL,
  website_url text,
  website_url_hidden INTEGER DEFAULT 0 NOT NULL,
  public_email text,
  public_email_hidden INTEGER DEFAULT 1 NOT NULL,
  instagram_url text,
  instagram_url_hidden INTEGER DEFAULT 0 NOT NULL,
  facebook_url text,
  facebook_url_hidden INTEGER DEFAULT 0 NOT NULL,
  tiktok_url text,
  tiktok_url_hidden INTEGER DEFAULT 0 NOT NULL,
  youtube_url text,
  youtube_url_hidden INTEGER DEFAULT 0 NOT NULL,
  linkedin_url text,
  linkedin_url_hidden INTEGER DEFAULT 0 NOT NULL,
  x_url text,
  x_url_hidden INTEGER DEFAULT 0 NOT NULL,
  contact_note text,
  contact_note_hidden INTEGER DEFAULT 0 NOT NULL,
  social_links_visibility text DEFAULT 'contacts' NOT NULL,
  profile_age_visibility text DEFAULT 'contacts' NOT NULL,
  profile_occupation_visibility text DEFAULT 'contacts' NOT NULL,
  profile_education_visibility text DEFAULT 'contacts' NOT NULL,
  profile_languages_visibility text DEFAULT 'contacts' NOT NULL,
  profile_relationship_visibility text DEFAULT 'contacts' NOT NULL,
  profile_motivation_visibility text DEFAULT 'contacts' NOT NULL,
  profile_body_visibility text DEFAULT 'contacts' NOT NULL,
  PRIMARY KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES user_profiles (user_id) ON DELETE CASCADE
);

CREATE TABLE user_profile_preferences (
  user_id TEXT NOT NULL,
  notify_connection_requests INTEGER DEFAULT 1 NOT NULL,
  notify_connection_declined INTEGER DEFAULT 1 NOT NULL,
  notify_contact_removed INTEGER DEFAULT 1 NOT NULL,
  notify_follow_started INTEGER DEFAULT 1 NOT NULL,
  notify_follow_stopped INTEGER DEFAULT 1 NOT NULL,
  notify_photo_commented INTEGER DEFAULT 1 NOT NULL,
  wellbeing_mood_public_default INTEGER DEFAULT 0 NOT NULL,
  wellbeing_energy_public_default INTEGER DEFAULT 0 NOT NULL,
  wellbeing_sleep_public_default INTEGER DEFAULT 0 NOT NULL,
  wellbeing_movement_public_default INTEGER DEFAULT 0 NOT NULL,
  wellbeing_water_public_default INTEGER DEFAULT 0 NOT NULL,
  wellbeing_food_public_default INTEGER DEFAULT 0 NOT NULL,
  wellbeing_mood_visibility_default text DEFAULT 'everyone' NOT NULL,
  wellbeing_energy_visibility_default text DEFAULT 'everyone' NOT NULL,
  wellbeing_sleep_visibility_default text DEFAULT 'everyone' NOT NULL,
  wellbeing_movement_visibility_default text DEFAULT 'everyone' NOT NULL,
  wellbeing_water_visibility_default text DEFAULT 'everyone' NOT NULL,
  wellbeing_food_visibility_default text DEFAULT 'everyone' NOT NULL,
  wellbeing_daily_entry_visibility_default text DEFAULT 'everyone' NOT NULL,
  PRIMARY KEY (user_id),
  FOREIGN KEY (user_id) REFERENCES user_profiles (user_id) ON DELETE CASCADE
);

CREATE TABLE user_registration_orders (
  user_id TEXT NOT NULL,
  registration_number INTEGER NOT NULL,
  auth_created_at TEXT NOT NULL,
  assigned_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (user_id),
  UNIQUE (registration_number),
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE wellbeing_daily_entries (
  user_id TEXT NOT NULL,
  entry_date TEXT DEFAULT CURRENT_DATE NOT NULL,
  mood text,
  mood_score INTEGER,
  energy_score INTEGER,
  sleep_hours REAL,
  movement_minutes INTEGER,
  water_glasses INTEGER,
  self_care_done INTEGER DEFAULT 0 NOT NULL,
  note text,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  water_liters REAL,
  food_amount text,
  food_type text,
  mood_public INTEGER DEFAULT 0 NOT NULL,
  energy_public INTEGER DEFAULT 0 NOT NULL,
  sleep_public INTEGER DEFAULT 0 NOT NULL,
  movement_public INTEGER DEFAULT 0 NOT NULL,
  water_public INTEGER DEFAULT 0 NOT NULL,
  food_public INTEGER DEFAULT 0 NOT NULL,
  mood_visibility text DEFAULT 'everyone' NOT NULL,
  energy_visibility text DEFAULT 'everyone' NOT NULL,
  sleep_visibility text DEFAULT 'everyone' NOT NULL,
  movement_visibility text DEFAULT 'everyone' NOT NULL,
  water_visibility text DEFAULT 'everyone' NOT NULL,
  food_visibility text DEFAULT 'everyone' NOT NULL,
  entry_visibility text DEFAULT 'everyone' NOT NULL,
  PRIMARY KEY (user_id, entry_date),
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE TABLE wellbeing_plan_entries (
  user_id TEXT NOT NULL,
  plan_date TEXT NOT NULL,
  sleep_hours REAL,
  movement_minutes INTEGER,
  water_liters REAL,
  food_amount text,
  food_type text,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
  PRIMARY KEY (user_id, plan_date),
  FOREIGN KEY (user_id) REFERENCES auth_users (id) ON DELETE CASCADE
);

CREATE INDEX article_ai_results_article_id_idx ON article_ai_results (article_id);
CREATE INDEX article_ai_results_topic_label_idx ON article_ai_results (topic_label);
CREATE INDEX articles_source_id_idx ON articles (source_id);
CREATE INDEX aw_challenge_images_image_idx ON aw_challenge_images (image_id, challenge_id);
CREATE UNIQUE INDEX aw_challenges_owner_challenge_tag_unique_idx ON aw_challenges (owner_user_id, lower(challenge_tag)) WHERE (challenge_tag IS NOT NULL);
CREATE INDEX aw_challenges_owner_dates_idx ON aw_challenges (owner_user_id, start_date, target_date_current);
CREATE INDEX blocked_users_blocked_idx ON blocked_users (blocked_user_id, blocker_user_id);
CREATE INDEX comments_author_user_id_idx ON comments (author_user_id);
CREATE INDEX comments_hidden_by_suspension_idx ON comments (hidden_by_suspension, author_user_id);
CREATE INDEX comments_parent_comment_id_idx ON comments (parent_comment_id);
CREATE INDEX connections_status_idx ON connections (status);
CREATE UNIQUE INDEX connections_unique_pair ON connections (user_id_a, user_id_b);
CREATE INDEX connections_user_high_idx ON connections (user_id_b);
CREATE INDEX connections_user_low_idx ON connections (user_id_a);
CREATE INDEX follows_follower_idx ON follows (follower_id);
CREATE INDEX follows_following_idx ON follows (following_id);
CREATE UNIQUE INDEX follows_unique_pair ON follows (follower_id, following_id);
CREATE INDEX hidden_images_image_idx ON hidden_images (image_id, user_id);
CREATE INDEX hidden_posts_post_idx ON hidden_posts (post_id, user_id);
CREATE INDEX idx_age_guesses_guesser_anonymous ON age_guesses (guesser_user_id, is_anonymous);
CREATE INDEX idx_age_guesses_image_anonymous ON age_guesses (image_id, is_anonymous);
CREATE INDEX idx_album_images_album_id ON album_images (album_id);
CREATE INDEX idx_album_images_image_id ON album_images (image_id);
CREATE INDEX idx_image_reports_image_id ON image_reports (image_id);
CREATE INDEX idx_images_public_url_thumb ON images (public_url_thumb);
CREATE INDEX idx_images_uploader_context_real_age ON images (uploader_user_id, aw_context, real_age_years);
CREATE INDEX idx_images_uploader_include_real_age ON images (uploader_user_id, include_in_global_aw, real_age_years);
CREATE INDEX idx_images_uploader_real_age ON images (uploader_user_id, real_age_years);
CREATE INDEX idx_posts_album_id ON posts (album_id);
CREATE INDEX idx_user_daily_logins_created_at ON user_daily_logins (created_at);
CREATE INDEX idx_user_daily_logins_user_day ON user_daily_logins (user_id, login_day);
CREATE INDEX image_aw_directions_direction_idx ON image_aw_directions (direction_key, image_id);
CREATE INDEX image_tags_tag_idx ON image_tags (tag, image_id);
CREATE INDEX images_created_at_idx ON images (created_at);
CREATE INDEX images_hidden_by_admin_idx ON images (hidden_by_admin, uploader_user_id, created_at);
CREATE INDEX images_hidden_by_suspension_idx ON images (hidden_by_suspension, uploader_user_id);
CREATE INDEX images_uploader_user_id_idx ON images (uploader_user_id);
CREATE INDEX images_verified_at_idx ON images (verified_at);
CREATE INDEX message_thread_participants_user_folder_idx ON message_thread_participants (user_id, thread_folder, is_starred, thread_id);
CREATE INDEX message_thread_participants_user_idx ON message_thread_participants (user_id, thread_id);
CREATE UNIQUE INDEX message_threads_request_unique_idx ON message_threads (connection_request_id) WHERE (connection_request_id IS NOT NULL);
CREATE INDEX messages_reply_to_idx ON messages (reply_to_message_id) WHERE (reply_to_message_id IS NOT NULL);
CREATE INDEX messages_thread_created_idx ON messages (thread_id, created_at, id);
CREATE INDEX post_albums_album_id_idx ON post_albums (album_id);
CREATE INDEX post_albums_post_id_idx ON post_albums (post_id);
CREATE INDEX post_images_image_id_idx ON post_images (image_id);
CREATE INDEX post_images_post_id_idx ON post_images (post_id);
CREATE UNIQUE INDEX post_images_unique_post_image ON post_images (post_id, image_id);
CREATE INDEX post_stories_post_idx ON post_stories (post_id);
CREATE INDEX post_story_images_story_sort_idx ON post_story_images (story_id, sort_order, id);
CREATE INDEX posts_hidden_by_suspension_idx ON posts (hidden_by_suspension, author_user_id);
CREATE INDEX referrals_referred_idx ON referrals (referred_user_id);
CREATE INDEX referrals_referrer_idx ON referrals (referrer_user_id, activated_at, bonus_expires_at);
CREATE INDEX user_profiles_account_status_idx ON user_profiles (account_status, user_id);
CREATE UNIQUE INDEX user_profiles_registration_number_uidx ON user_profiles (registration_number) WHERE (registration_number IS NOT NULL);
