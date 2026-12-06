-- Create the minimum active AW profile together with a new Better Auth account.
-- This is deliberately local-only until the full Cloudflare cutover is approved.
-- The session hook may therefore safely require an active user_profiles row.

CREATE TRIGGER IF NOT EXISTS aw_create_profile_for_auth_user
AFTER INSERT ON auth_users
BEGIN
  INSERT OR IGNORE INTO user_profiles (user_id, display_name, account_status)
  VALUES (
    NEW.id,
    CASE
      WHEN trim(COALESCE(NEW.name, '')) <> '' THEN substr(trim(NEW.name), 1, 120)
      ELSE 'AgeWinners uživatel'
    END,
    'active'
  );
END;
