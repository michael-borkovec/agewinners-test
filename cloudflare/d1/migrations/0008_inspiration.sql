-- Inspiration content and independent article guesses. No changes to AW scoring.
CREATE TABLE inspiration (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE, title TEXT NOT NULL, intro TEXT NOT NULL, body TEXT NOT NULL,
 topics TEXT NOT NULL, scope TEXT NOT NULL CHECK(scope IN ('draft','private','contacts','members','public')),
 mode TEXT NOT NULL CHECK(mode IN ('read','mask','gate')), alias TEXT NOT NULL,
 timing TEXT NOT NULL CHECK(timing IN ('now','later')), created INTEGER NOT NULL,
 linked INTEGER REFERENCES posts(id) ON DELETE SET NULL
);
CREATE INDEX inspiration_feed ON inspiration(scope,created DESC);
CREATE INDEX inspiration_owner ON inspiration(owner,created DESC);
CREATE TABLE inspiration_media (
 article TEXT REFERENCES inspiration(id) ON DELETE CASCADE, slot INTEGER NOT NULL,
 image_id INTEGER UNIQUE REFERENCES images(id) ON DELETE CASCADE, taken TEXT, photo BLOB NOT NULL, PRIMARY KEY(article,slot)
);
CREATE TABLE inspiration_answers (
 article TEXT REFERENCES inspiration(id) ON DELETE CASCADE, viewer TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
 guesses TEXT NOT NULL, submitted INTEGER NOT NULL, reveal INTEGER NOT NULL, origin TEXT NOT NULL,
 reminder INTEGER DEFAULT 0, seen INTEGER DEFAULT 0, PRIMARY KEY(article,viewer)
);
CREATE INDEX inspiration_results ON inspiration_answers(viewer,reveal);
CREATE TABLE inspiration_activity (
 article TEXT REFERENCES inspiration(id) ON DELETE CASCADE, viewer TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
 liked INTEGER DEFAULT 0, saved INTEGER DEFAULT 0, reported INTEGER DEFAULT 0,
 PRIMARY KEY(article,viewer)
);
CREATE TABLE inspiration_comments (
 id INTEGER PRIMARY KEY, article TEXT REFERENCES inspiration(id) ON DELETE CASCADE,
 viewer TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE, body TEXT NOT NULL, created INTEGER NOT NULL
);
CREATE INDEX inspiration_thread ON inspiration_comments(article,id);
CREATE TABLE inspiration_seen(viewer TEXT PRIMARY KEY, tips INTEGER NOT NULL, network INTEGER NOT NULL);
-- Only article images are referenced here. Their regular AW guesses retain the source via image_id.
CREATE TRIGGER inspiration_separate BEFORE INSERT ON post_images
WHEN EXISTS(SELECT 1 FROM inspiration_media WHERE image_id=NEW.image_id)
BEGIN SELECT RAISE(ABORT,'article_only'); END;
CREATE TRIGGER inspiration_cleanup AFTER DELETE ON inspiration_media
WHEN OLD.image_id IS NOT NULL
BEGIN DELETE FROM images WHERE id=OLD.image_id; END;
CREATE TRIGGER inspiration_score AFTER INSERT ON inspiration_answers
BEGIN
 INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age,created_at,weight_at_guess,is_anonymous)
 SELECT i.id,p.user_id,j.value,CURRENT_TIMESTAMP,
 MAX(0.0,MIN(1.0,((5.0*60.0)+COALESCE(p.aw_accuracy_sum,0.0))/(5.0+COALESCE(p.aw_guesses_count,0))/100.0)),
 COALESCE(p.anonymous_guesses_default,0)
 FROM inspiration_media m JOIN images i ON i.id=m.image_id
 JOIN user_profiles p ON p.user_id=NEW.viewer
 JOIN json_each(NEW.guesses) j ON j.key=m.slot-1
 WHERE m.article=NEW.article AND i.uploader_user_id<>NEW.viewer AND i.hidden_by_admin=0 AND i.hidden_by_suspension=0
 AND p.account_status='active' AND i.real_age_years BETWEEN 16 AND 116;
 SELECT CASE WHEN changes()<>json_array_length(NEW.guesses) THEN RAISE(ABORT,'incomplete_album') END;
END;
