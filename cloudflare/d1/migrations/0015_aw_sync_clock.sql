-- One transaction-local refresh flag and deadline for the global scheduler.
-- Empty means dirty. No account data is stored. Safe with older Workers.
CREATE TABLE aw_sync_clock (
 id INTEGER PRIMARY KEY CHECK(id=1),
 due REAL NOT NULL,
 refreshing INTEGER NOT NULL CHECK(refreshing IN (0,1))
);

CREATE TRIGGER aw_dirty_aw_rules_insert AFTER INSERT ON aw_rules
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_rules_update AFTER UPDATE ON aw_rules
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_rules_delete AFTER DELETE ON aw_rules
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;

CREATE TRIGGER aw_dirty_aw_members_insert AFTER INSERT ON aw_members
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_members_update AFTER UPDATE OF user_id,tier,below_since ON aw_members
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_members_delete AFTER DELETE ON aw_members
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;

CREATE TRIGGER aw_dirty_aw_samples_insert AFTER INSERT ON aw_samples
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_samples_update AFTER UPDATE ON aw_samples
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_samples_delete AFTER DELETE ON aw_samples
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;

CREATE TRIGGER aw_dirty_aw_history_v2_insert AFTER INSERT ON aw_history_v2
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_history_v2_update AFTER UPDATE ON aw_history_v2
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_history_v2_delete AFTER DELETE ON aw_history_v2
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;

CREATE TRIGGER aw_dirty_aw_user_stats_history_insert AFTER INSERT ON aw_user_stats_history
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_user_stats_history_update AFTER UPDATE ON aw_user_stats_history
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_aw_user_stats_history_delete AFTER DELETE ON aw_user_stats_history
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;

CREATE TRIGGER aw_dirty_referrals_insert AFTER INSERT ON referrals
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_referrals_update AFTER UPDATE ON referrals
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_referrals_delete AFTER DELETE ON referrals
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;

CREATE TRIGGER aw_dirty_image_moderation_events_insert AFTER INSERT ON image_moderation_events
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_image_moderation_events_update AFTER UPDATE ON image_moderation_events
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_image_moderation_events_delete AFTER DELETE ON image_moderation_events
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;

CREATE TRIGGER aw_dirty_user_profiles_insert AFTER INSERT ON user_profiles
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_user_profiles_update AFTER UPDATE OF user_id,date_of_birth,aw_accuracy_sum,aw_guesses_count,allow_age_visible ON user_profiles
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_user_profiles_delete AFTER DELETE ON user_profiles
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;

CREATE TRIGGER aw_dirty_images_insert AFTER INSERT ON images
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_images_update AFTER UPDATE OF id,uploader_user_id,real_age_years,taken_at,created_at,aw_age_image,include_in_global_aw ON images
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_images_delete AFTER DELETE ON images
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;

CREATE TRIGGER aw_dirty_age_guesses_insert AFTER INSERT ON age_guesses
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_age_guesses_update AFTER UPDATE OF image_id,guesser_user_id,weight_at_guess,created_at,guessed_age,is_anonymous ON age_guesses
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
CREATE TRIGGER aw_dirty_age_guesses_delete AFTER DELETE ON age_guesses
 BEGIN DELETE FROM aw_sync_clock WHERE id=1; END;
