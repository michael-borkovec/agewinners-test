-- New links keep a per-network audience. Existing links inherit the previous effective privacy.
ALTER TABLE user_profile_contacts ADD COLUMN social_audiences TEXT NOT NULL DEFAULT '{}';
UPDATE user_profile_contacts SET social_audiences=json_object(
  'instagram', CASE WHEN instagram_url_hidden=1 OR COALESCE(TRIM(instagram_url),'')='' THEN 'private'
    WHEN social_links_visibility IN ('everyone','contacts') THEN social_links_visibility ELSE 'private' END,
  'facebook', CASE WHEN facebook_url_hidden=1 OR COALESCE(TRIM(facebook_url),'')='' THEN 'private'
    WHEN social_links_visibility IN ('everyone','contacts') THEN social_links_visibility ELSE 'private' END,
  'linkedin', CASE WHEN linkedin_url_hidden=1 OR COALESCE(TRIM(linkedin_url),'')='' THEN 'private'
    WHEN social_links_visibility IN ('everyone','contacts') THEN social_links_visibility ELSE 'private' END,
  'tiktok', CASE WHEN tiktok_url_hidden=1 OR COALESCE(TRIM(tiktok_url),'')='' THEN 'private'
    WHEN social_links_visibility IN ('everyone','contacts') THEN social_links_visibility ELSE 'private' END,
  'youtube', CASE WHEN youtube_url_hidden=1 OR COALESCE(TRIM(youtube_url),'')='' THEN 'private'
    WHEN social_links_visibility IN ('everyone','contacts') THEN social_links_visibility ELSE 'private' END,
  'x', CASE WHEN x_url_hidden=1 OR COALESCE(TRIM(x_url),'')='' THEN 'private'
    WHEN social_links_visibility IN ('everyone','contacts') THEN social_links_visibility ELSE 'private' END
);
-- One attribution on the existing unique referral row. No visitor IDs or addresses.
ALTER TABLE referrals ADD COLUMN invite_source TEXT NOT NULL DEFAULT 'unknown';
CREATE TABLE referral_opens (
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  opens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id,source)
);
