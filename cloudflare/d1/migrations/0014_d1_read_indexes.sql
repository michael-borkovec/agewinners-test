-- Cover account counters, recent alerts and per-photo latest tips.
-- Additive only. Existing primary keys and reveal rules are unchanged.
CREATE INDEX IF NOT EXISTS aw_notification_count ON notifications(user_id,is_read,type,created_at);
CREATE INDEX IF NOT EXISTS aw_notification_recent ON notifications(user_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS aw_latest_tip ON age_guesses(guesser_user_id,image_id,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS aw_sample_expiry ON aw_samples(day);
CREATE INDEX IF NOT EXISTS aw_active_guesses ON age_guesses(julianday(created_at),guesser_user_id,image_id);
CREATE INDEX IF NOT EXISTS aw_posts_owner_recent ON posts(author_user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS aw_comments_image ON comments(image_id,is_deleted,is_hidden_by_moderation);
CREATE INDEX IF NOT EXISTS aw_comments_post ON comments(post_id,is_deleted,is_hidden_by_moderation);
CREATE INDEX IF NOT EXISTS aw_requests_in ON connection_requests(target_id,status,requester_id);
CREATE INDEX IF NOT EXISTS aw_requests_out ON connection_requests(requester_id,status,target_id);
CREATE INDEX IF NOT EXISTS aw_profile_search ON user_profiles(account_status,display_name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS aw_thread_cursor ON messages(thread_id,id DESC,sender_user_id);
