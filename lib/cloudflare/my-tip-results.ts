/**
 * D1 eligibility shared by the badge, My Tips labels and view receipts.
 * Only real post photos qualify. Receipt versions never grant access to data.
 */
export type TipReceipt = { postId: number; version: number };

function accessible(alias: string, owner: string) {
  return `(v.privileged OR ${owner} = ?1 OR ${alias}.visibility = 'everyone'
    OR (${alias}.visibility = 'contacts' AND ${owner} IN (SELECT id FROM contacts)))`;
}

// ?1 = session viewer, ?2 = server time in ms, ?3 = optional JSON list of post IDs.
function unread(scoped: boolean) {
  // Scoped reads start at the requested post(s), never at the full guess history.
  const source = scoped
    ? "json_each(?3) ids CROSS JOIN post_images pi ON pi.post_id=ids.value CROSS JOIN age_guesses g ON g.image_id=pi.image_id"
    : "age_guesses g CROSS JOIN post_images pi ON pi.image_id=g.image_id";
  return `WITH viewer AS (
  SELECT (super_user = 1 OR role IN ('admin','moderator')) AS privileged
  FROM user_profiles WHERE user_id = ?1 AND account_status = 'active'
), contacts AS (
  SELECT user_id_b id FROM connections WHERE user_id_a=?1 AND status='accepted'
  UNION ALL SELECT user_id_a FROM connections WHERE user_id_b=?1 AND status='accepted'
), candidates AS (
  SELECT pi.post_id, MAX(g.id) AS version
  FROM viewer v CROSS JOIN ${source}
  CROSS JOIN images i ON i.id = pi.image_id
  WHERE g.guesser_user_id = ?1 AND i.hidden_by_admin = 0 AND i.hidden_by_suspension = 0
  GROUP BY pi.post_id
  HAVING MAX(CASE WHEN NOT ${accessible("i", "i.uploader_user_id")} THEN 1 ELSE 0 END)=0
    AND NOT EXISTS (
      SELECT 1 FROM post_images q CROSS JOIN images x ON x.id=q.image_id
      WHERE q.post_id=pi.post_id
        AND NOT EXISTS (SELECT 1 FROM age_guesses g2 WHERE g2.guesser_user_id=?1 AND g2.image_id=q.image_id)
        AND x.hidden_by_admin=0 AND x.hidden_by_suspension=0
    )
), unread AS (
  SELECT c.post_id AS postId, c.version
  FROM viewer v CROSS JOIN candidates c CROSS JOIN posts p ON p.id = c.post_id
  CROSS JOIN user_profiles author ON author.user_id = p.author_user_id AND author.account_status = 'active'
  WHERE p.hidden_by_suspension = 0 AND p.author_user_id <> ?1 AND NOT EXISTS(SELECT 1 FROM blocked_users b WHERE (b.blocker_user_id=?1 AND b.blocked_user_id=p.author_user_id) OR (b.blocked_user_id=?1 AND b.blocker_user_id=p.author_user_id))
    AND ${accessible("p", "p.author_user_id")}
    -- Same version as aw_post_clock. The anti-join above also enforces completeness.
    AND (v.privileged OR EXISTS (SELECT 1 FROM aw_deadlines d WHERE d.guess_id=c.version AND d.opens*1000<=?2))
    AND NOT EXISTS (SELECT 1 FROM my_tip_result_views r
      WHERE r.viewer_id = ?1 AND r.post_id = c.post_id AND r.guess_version = c.version)
    AND NOT EXISTS (SELECT 1 FROM post_albums pa JOIN albums a ON a.id = pa.album_id
      WHERE pa.post_id = c.post_id AND NOT ${accessible("a", "a.owner_user_id")})
)`;
}

export async function unreadForPage(
  db: D1Database,
  viewer: string,
  ids: number[],
) {
  if (!ids.length) return new Map<number, number>();
  const rows = await db
    .prepare(unread(true) + " SELECT postId, version FROM unread")
    .bind(viewer, Date.now(), JSON.stringify(ids))
    .all<TipReceipt>();
  return new Map(rows.results.map((row) => [row.postId, row.version]));
}

export function headerCounts(db: D1Database, viewer: string) {
  return db
    .prepare(
      unread(false) +
        ` SELECT
    (SELECT COUNT(*) FROM unread) tips,
    (SELECT COUNT(*) FROM notifications WHERE user_id = ?1 AND is_read = 0
      AND type IN ('connection_request_accepted','connection_request_received')
      AND unixepoch(created_at)*1000 > COALESCE((SELECT network FROM inspiration_seen WHERE viewer = ?1),0)) network`,
    )
    .bind(viewer, Date.now())
    .first<{ tips: number; network: number }>();
}

export async function recordTipViews(
  db: D1Database,
  viewer: string,
  receipts: TipReceipt[],
) {
  // Recheck the post and version in the same statement as the write.
  await db
    .prepare(
      unread(true) +
        `
    INSERT INTO my_tip_result_views(viewer_id, post_id, guess_version)
    SELECT ?1, u.postId, u.version FROM unread u
    WHERE EXISTS (SELECT 1 FROM json_each(?4)
      WHERE json_extract(value,'$.postId') = u.postId AND json_extract(value,'$.version') = u.version)
    ON CONFLICT(viewer_id, post_id) DO UPDATE SET
      guess_version = excluded.guess_version, seen_at = CURRENT_TIMESTAMP`,
    )
    .bind(
      viewer,
      Date.now(),
      JSON.stringify(receipts.map((r) => r.postId)),
      JSON.stringify(receipts),
    )
    .run();
}
