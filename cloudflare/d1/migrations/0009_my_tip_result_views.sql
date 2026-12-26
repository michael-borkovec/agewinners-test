-- One receipt per viewer and post. A later guess creates a new result version.
CREATE TABLE my_tip_result_views (
  viewer_id TEXT NOT NULL REFERENCES user_profiles(user_id) ON DELETE CASCADE,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  guess_version INTEGER NOT NULL,
  seen_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (viewer_id, post_id)
) WITHOUT ROWID;
CREATE INDEX my_tip_result_views_post ON my_tip_result_views(post_id);
