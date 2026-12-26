-- Additive community rules. No historical guess or photo is rewritten.
CREATE TABLE aw_rules(
 id INTEGER PRIMARY KEY CHECK(id=1), player INTEGER NOT NULL DEFAULT 75,
 leader INTEGER NOT NULL DEFAULT 135, starter_hours INTEGER NOT NULL DEFAULT 72,
 player_hours INTEGER NOT NULL DEFAULT 48, leader_hours INTEGER NOT NULL DEFAULT 24,
 grace_days INTEGER NOT NULL DEFAULT 30, photo_cap INTEGER NOT NULL DEFAULT 40,
 invite_cap INTEGER NOT NULL DEFAULT 30, feed_weight INTEGER NOT NULL DEFAULT 35,
 min_photos INTEGER NOT NULL DEFAULT 15, min_tips INTEGER NOT NULL DEFAULT 150,
 min_people INTEGER NOT NULL DEFAULT 30, min_account_days INTEGER NOT NULL DEFAULT 90,
 min_leader_days INTEGER NOT NULL DEFAULT 30, min_new INTEGER NOT NULL DEFAULT 5,
 min_difference REAL NOT NULL DEFAULT 4.99, exceptional REAL NOT NULL DEFAULT 9.99,
 progress REAL NOT NULL DEFAULT 3, min_tracking_days INTEGER NOT NULL DEFAULT 90,
 CHECK(leader>player AND player>0 AND starter_hours>=player_hours AND player_hours>=leader_hours AND leader_hours>=1),
 CHECK(feed_weight BETWEEN 0 AND 60 AND exceptional>=min_difference AND progress>0)
);
INSERT INTO aw_rules(id) VALUES(1);
CREATE TABLE aw_members(
 user_id TEXT PRIMARY KEY REFERENCES user_profiles(user_id) ON DELETE CASCADE,
 tier INTEGER NOT NULL DEFAULT 0, since INTEGER NOT NULL DEFAULT (unixepoch()), below_since INTEGER,
 winner TEXT, publish_history INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE aw_periods(
 id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
 category TEXT NOT NULL, label TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER
);
CREATE UNIQUE INDEX aw_open_period ON aw_periods(user_id,category) WHERE ended IS NULL;
CREATE INDEX aw_period_history ON aw_periods(user_id,category,started);
CREATE TABLE aw_samples(
 user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
 day TEXT NOT NULL, score REAL NOT NULL, photos INTEGER NOT NULL, tips INTEGER NOT NULL, people INTEGER NOT NULL,
 PRIMARY KEY(user_id,day)
);
CREATE TABLE aw_verification(
 user_id TEXT PRIMARY KEY REFERENCES user_profiles(user_id) ON DELETE CASCADE,
 verified_at INTEGER NOT NULL, reference TEXT NOT NULL UNIQUE
);
CREATE TABLE aw_bank_requests(
 state TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
 nonce TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TRIGGER aw_birth_change AFTER UPDATE OF date_of_birth ON user_profiles
WHEN OLD.date_of_birth IS NOT NEW.date_of_birth BEGIN
 DELETE FROM aw_verification WHERE user_id=NEW.user_id;
 DELETE FROM aw_bank_requests WHERE user_id=NEW.user_id;
 DELETE FROM aw_samples WHERE user_id=NEW.user_id;
END;
CREATE INDEX IF NOT EXISTS aw_activity_recent ON age_guesses(guesser_user_id,created_at);
CREATE INDEX IF NOT EXISTS aw_uploads_recent ON images(uploader_user_id,created_at);
CREATE INDEX IF NOT EXISTS aw_guess_image ON age_guesses(image_id,guesser_user_id);
CREATE INDEX IF NOT EXISTS aw_post_of_image ON post_images(image_id,post_id);

-- Shared live score. Each component is kept separately for the stats breakdown.
CREATE TABLE aw_history_v2 (
 user_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
 snapshot_date TEXT NOT NULL,aw_age REAL,aw_score_norm_pct REAL,avg_accuracy_pct REAL,power_score REAL,
 PRIMARY KEY(user_id,snapshot_date)
);

CREATE VIEW aw_score_snapshots AS SELECT user_id,snapshot_date,power_score,1 priority FROM aw_history_v2 UNION ALL SELECT user_id,snapshot_date,power_score,0 FROM aw_user_stats_history;
CREATE VIEW aw_power AS
WITH activity AS (
 SELECT g.guesser_user_id uid, COUNT(DISTINCT date(g.created_at)) days,
 AVG(1.0-MIN(1.0,ABS(g.guessed_age-i.real_age_years)*1.0/MAX(i.real_age_years-16,116-i.real_age_years))) *
 (0.4*SUM(g.is_anonymous=0)+0.15*SUM(g.is_anonymous=1)) a
 FROM age_guesses g JOIN images i ON i.id=g.image_id
 WHERE julianday(g.created_at)>=julianday('now','-90 days') AND i.real_age_years BETWEEN 16 AND 116 GROUP BY 1
), uploads AS (
 SELECT uploader_user_id uid,COUNT(*) n FROM images WHERE julianday(created_at)>=julianday('now','-90 days') GROUP BY 1
), invited AS (
 SELECT r.referrer_user_id uid,MAX(0,COALESCE((SELECT h.power_score FROM aw_score_snapshots h
 WHERE h.user_id=r.referred_user_id ORDER BY snapshot_date DESC,priority DESC LIMIT 1),0)) points
 FROM referrals r WHERE r.activated_at IS NOT NULL AND julianday(r.bonus_expires_at)>julianday('now')
), ranked AS (
 SELECT uid,points,ROW_NUMBER() OVER(PARTITION BY uid ORDER BY points DESC) pos FROM invited
), bonus AS (SELECT uid,SUM(points)*0.1 b FROM ranked WHERE pos<=10 GROUP BY uid),
parts AS (
 SELECT u.user_id,COALESCE(a,0) a_score,
 COALESCE(a*days/90.0*(CASE WHEN u.allow_age_visible=1 THEN 0.7 ELSE 0.15 END),0) c_score,
 MIN(r.photo_cap,3*MIN(10,COALESCE(n,0))+MIN(10,MAX(0,COALESCE(n,0)-10))) r_score,
 -100*(SELECT COUNT(*) FROM image_moderation_events e WHERE e.uploader_user_id=u.user_id
 AND e.event_type='rejected_and_deleted' AND julianday(e.created_at)>=julianday('now','-360 days')) t_score,
 MIN(r.invite_cap,COALESCE(b,0)) b_score
 FROM user_profiles u CROSS JOIN aw_rules r LEFT JOIN activity ON activity.uid=u.user_id
 LEFT JOIN uploads ON uploads.uid=u.user_id LEFT JOIN bonus ON bonus.uid=u.user_id
)
SELECT *,a_score+c_score+r_score+t_score+b_score p_score FROM parts;

CREATE VIEW aw_tiers AS
WITH desired AS (
 SELECT p.*,m.tier previous,m.below_since,r.grace_days,
 CASE WHEN p.p_score>=r.leader THEN 2 WHEN p.p_score>=r.player THEN 1 ELSE 0 END earned
 FROM aw_power p LEFT JOIN aw_members m ON m.user_id=p.user_id CROSS JOIN aw_rules r
)
SELECT *,CASE WHEN previous>earned AND COALESCE(below_since,unixepoch())+grace_days*86400>unixepoch()
 THEN previous ELSE earned END effective FROM desired;

CREATE TRIGGER aw_member_start AFTER INSERT ON aw_members BEGIN
 INSERT INTO aw_periods(user_id,category,label,started) VALUES(NEW.user_id,'tier',NEW.tier,NEW.since);
END;
CREATE TRIGGER aw_member_change AFTER UPDATE OF tier ON aw_members WHEN NEW.tier<>OLD.tier BEGIN
 UPDATE aw_periods SET ended=NEW.since WHERE user_id=NEW.user_id AND category='tier' AND ended IS NULL;
 INSERT INTO aw_periods(user_id,category,label,started) VALUES(NEW.user_id,'tier',NEW.tier,NEW.since);
 INSERT INTO notifications(user_id,type,entity_id) VALUES(NEW.user_id,CASE WHEN NEW.tier>OLD.tier THEN 'level_up' ELSE 'level_down' END,NEW.tier);
END;
CREATE TRIGGER aw_grace AFTER UPDATE OF below_since ON aw_members WHEN NEW.below_since IS NOT NULL AND OLD.below_since IS NULL BEGIN
 INSERT INTO notifications(user_id,type) VALUES(NEW.user_id,'level_warning');
END;
CREATE TRIGGER aw_title AFTER UPDATE OF winner ON aw_members WHEN (NEW.winner IS NULL)<>(OLD.winner IS NULL) BEGIN
 UPDATE aw_periods SET ended=unixepoch() WHERE user_id=NEW.user_id AND category='winner' AND ended IS NULL;
 INSERT INTO aw_periods(user_id,category,label,started) SELECT NEW.user_id,'winner',NEW.winner,unixepoch() WHERE NEW.winner IS NOT NULL;
 INSERT INTO notifications(user_id,type) VALUES(NEW.user_id,CASE WHEN NEW.winner IS NOT NULL THEN 'winner_on' ELSE 'winner_off' END);
END;

-- Each guess freezes its own deadline. Only the last one matters for the whole post.
CREATE TABLE aw_deadlines(
 guess_id INTEGER PRIMARY KEY REFERENCES age_guesses(id) ON DELETE CASCADE,
 opens INTEGER NOT NULL, identity_at INTEGER NOT NULL
);
INSERT INTO aw_deadlines
 SELECT id,unixepoch(created_at)+86400*MAX(1,COALESCE((SELECT int_value FROM app_runtime_settings WHERE setting_key='post_reveal_delay_days'),10)),
 unixepoch(created_at)+86400 FROM age_guesses WHERE unixepoch(created_at) IS NOT NULL;
CREATE TRIGGER aw_guess_clock AFTER INSERT ON age_guesses
WHEN EXISTS(SELECT 1 FROM post_images WHERE image_id=NEW.image_id) BEGIN
 INSERT INTO aw_deadlines
 SELECT NEW.id,deadline,deadline FROM (
 SELECT unixepoch(NEW.created_at)+3600*(CASE t.effective WHEN 2 THEN r.leader_hours WHEN 1 THEN r.player_hours ELSE r.starter_hours END) deadline
 FROM aw_tiers t CROSS JOIN aw_rules r WHERE t.user_id=NEW.guesser_user_id);
END;

CREATE VIEW aw_post_clock AS
SELECT pi.post_id,g.guesser_user_id viewer,g.id version,d.opens,d.identity_at
FROM post_images pi JOIN age_guesses g ON g.image_id=pi.image_id JOIN aw_deadlines d ON d.guess_id=g.id
JOIN images i ON i.id=pi.image_id
WHERE i.hidden_by_admin=0 AND i.hidden_by_suspension=0
AND NOT EXISTS(SELECT 1 FROM post_images p JOIN images x ON x.id=p.image_id
 LEFT JOIN age_guesses a ON a.image_id=x.id AND a.guesser_user_id=g.guesser_user_id
 WHERE p.post_id=pi.post_id AND x.hidden_by_admin=0 AND x.hidden_by_suspension=0
 AND (a.id IS NULL OR a.id>g.id));
