-- Store a private R2 object key independently from the URL returned to the client.
-- Existing production data is normalized after its R2 import by finalize-media-urls.sql.

ALTER TABLE user_profiles ADD COLUMN avatar_storage_path TEXT;

CREATE INDEX IF NOT EXISTS idx_user_profiles_avatar_storage_path
  ON user_profiles (avatar_storage_path);
