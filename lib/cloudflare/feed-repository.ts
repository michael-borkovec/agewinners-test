/**
 * D1 repository for the authenticated AgeWinners guessing feed.
 * Applies current visibility and returns a bounded, diversity-aware image batch.
 */

export type CloudflareFeedHiddenMode = "exclude" | "include" | "only";

export type CloudflareFeedInput = {
  trustedUserId: string;
  limit?: number;
  tags?: string[];
  hiddenMode?: CloudflareFeedHiddenMode;
};

export type CloudflareFeedCandidate = {
  imageId: number;
  postId: number;
  authorUserId: string;
  feedScore: number;
  contributionScore: number;
  powerScore: number;
  powerScoreNorm: number;
  underTippedScore: number;
  recencyScore: number;
  diversityScore: number;
  selectionBucket: "preferred" | "random";
};

type FeedRow = {
  image_id: number;
  post_id: number;
  author_user_id: string;
  feed_score: number;
  contribution_score: number;
  power_score: number;
  power_score_norm: number;
  under_tipped_score: number;
  recency_score: number;
  diversity_score: number;
  selection_bucket: "preferred" | "random";
};

function normalizeLimit(value: number | undefined): number {
  if (!Number.isFinite(value)) return 10;
  return Math.max(1, Math.min(50, Math.trunc(value ?? 10)));
}

function normalizeTags(values: string[] | undefined): string[] {
  return [...new Set((values ?? []).map((value) => value.trim()).filter(Boolean))].slice(0, 20);
}

export async function getCloudflareFeedBatch(
  database: D1Database,
  input: CloudflareFeedInput,
): Promise<CloudflareFeedCandidate[]> {
  if (!input.trustedUserId) return [];

  const limit = normalizeLimit(input.limit);
  const preferredLimit = Math.min(7, limit);
  const hiddenMode: CloudflareFeedHiddenMode =
    input.hiddenMode === "include" || input.hiddenMode === "only"
      ? input.hiddenMode
      : "exclude";
  const tags = normalizeTags(input.tags);
  const tagPlaceholders = tags.map(() => "?").join(", ");
  const tagFilter = tags.length > 0
    ? `(image.photo_category IN (${tagPlaceholders}) OR EXISTS (
        SELECT 1 FROM image_tags image_tag
        WHERE image_tag.image_id = image.id
          AND image_tag.tag IN (${tagPlaceholders})
      ))`
    : "1 = 1";

  // Avoid ranking the entire feed for viewers who have never hidden anything.
  const hiddenGuard = hiddenMode === "only"
    ? `AND (EXISTS (SELECT 1 FROM hidden_posts WHERE user_id = profile.user_id)
         OR EXISTS (SELECT 1 FROM hidden_images WHERE user_id = profile.user_id))`
    : "";

  const statement = database.prepare(
    `WITH
    viewer AS (
      SELECT
        profile.user_id,
        CASE WHEN profile.super_user = 1 OR profile.role IN ('moderator', 'admin') THEN 1 ELSE 0 END AS privileged
      FROM user_profiles profile
      WHERE profile.user_id = ?
        AND profile.account_status = 'active'
        ${hiddenGuard}
    ),
    params AS (
      SELECT ? AS batch_limit, ? AS preferred_limit, ? AS hidden_mode
    ),
    base_candidates_raw AS (
      SELECT
        image.id AS image_id,
        post.id AS post_id,
        image.uploader_user_id AS author_user_id,
        image.guesses_count,
        image.created_at AS image_created_at,
        author.created_at AS author_created_at,
        CASE WHEN hidden_post.post_id IS NOT NULL OR hidden_image.image_id IS NOT NULL THEN 1 ELSE 0 END AS hidden_by_viewer,
        ROW_NUMBER() OVER (
          PARTITION BY image.id
          ORDER BY post.created_at DESC, post.id DESC
        ) AS image_post_rank
      FROM viewer
      CROSS JOIN params
      JOIN post_images post_image
      JOIN posts post ON post.id = post_image.post_id
      JOIN images image ON image.id = post_image.image_id
      JOIN user_profiles author ON author.user_id = image.uploader_user_id
      LEFT JOIN hidden_posts hidden_post
        ON hidden_post.user_id = viewer.user_id AND hidden_post.post_id = post.id
      LEFT JOIN hidden_images hidden_image
        ON hidden_image.user_id = viewer.user_id AND hidden_image.image_id = image.id
      WHERE image.uploader_user_id <> viewer.user_id
        AND post.author_user_id <> viewer.user_id
        AND image.real_age_years BETWEEN 16 AND 116
        AND COALESCE(image.hidden_by_suspension, 0) = 0
        AND COALESCE(image.hidden_by_admin, 0) = 0
        AND COALESCE(post.hidden_by_suspension, 0) = 0
        AND author.account_status = 'active'
        AND NOT EXISTS (
          SELECT 1 FROM age_guesses guess
          WHERE guess.image_id = image.id AND guess.guesser_user_id = viewer.user_id
        )
        AND NOT EXISTS (
          SELECT 1 FROM blocked_users block
          WHERE (block.blocker_user_id = viewer.user_id AND block.blocked_user_id = author.user_id)
             OR (block.blocked_user_id = viewer.user_id AND block.blocker_user_id = author.user_id)
        )
        AND ${tagFilter}
        AND (
          params.hidden_mode = 'include'
          OR (params.hidden_mode = 'exclude' AND hidden_post.post_id IS NULL AND hidden_image.image_id IS NULL)
          OR (params.hidden_mode = 'only' AND (hidden_post.post_id IS NOT NULL OR hidden_image.image_id IS NOT NULL))
        )
        AND (
          viewer.privileged = 1
          OR (
            (
              image.visibility = 'everyone'
              OR (
                image.visibility = 'contacts'
                AND EXISTS (
                  SELECT 1 FROM connections contact
                  WHERE contact.status = 'accepted'
                    AND (
                      (contact.user_id_a = viewer.user_id AND contact.user_id_b = image.uploader_user_id)
                      OR (contact.user_id_b = viewer.user_id AND contact.user_id_a = image.uploader_user_id)
                    )
                )
              )
            )
            AND (
              post.visibility = 'everyone'
              OR (
                post.visibility = 'contacts'
                AND EXISTS (
                  SELECT 1 FROM connections contact
                  WHERE contact.status = 'accepted'
                    AND (
                      (contact.user_id_a = viewer.user_id AND contact.user_id_b = post.author_user_id)
                      OR (contact.user_id_b = viewer.user_id AND contact.user_id_a = post.author_user_id)
                    )
                )
              )
            )
            AND NOT EXISTS (
              SELECT 1
              FROM post_albums membership
              JOIN albums album ON album.id = membership.album_id
              WHERE membership.post_id = post.id
                AND NOT (
                  album.visibility = 'everyone'
                  OR (
                    album.visibility = 'contacts'
                    AND EXISTS (
                      SELECT 1 FROM connections contact
                      WHERE contact.status = 'accepted'
                        AND (
                          (contact.user_id_a = viewer.user_id AND contact.user_id_b = album.owner_user_id)
                          OR (contact.user_id_b = viewer.user_id AND contact.user_id_a = album.owner_user_id)
                        )
                    )
                  )
                )
            )
          )
        )
    ),
    base_candidates AS (
      SELECT * FROM base_candidates_raw WHERE image_post_rank = 1
    ),
    authors AS (
      SELECT DISTINCT author_user_id FROM base_candidates
    ),
    recent_tips AS MATERIALIZED (
      SELECT guess.guesser_user_id, target.uploader_user_id
      FROM age_guesses guess
      JOIN images target ON target.id = guess.image_id
      WHERE julianday(guess.created_at) >= julianday('now', '-30 days')
    ),
    given AS (
      SELECT guesser_user_id AS author_user_id, COUNT(*) AS given_tips_30d
      FROM recent_tips
      WHERE uploader_user_id <> guesser_user_id
      GROUP BY guesser_user_id
    ),
    received AS (
      SELECT uploader_user_id AS author_user_id, COUNT(*) AS received_tips_30d
      FROM recent_tips
      GROUP BY uploader_user_id
    ),
    author_activity AS MATERIALIZED (
      SELECT authors.author_user_id,COALESCE(given.given_tips_30d,0) given_tips_30d,
      COALESCE(received.received_tips_30d,0) received_tips_30d,p.p_score,r.feed_weight/100.0 power_weight,r.leader
      FROM authors JOIN aw_power p ON p.user_id=authors.author_user_id CROSS JOIN aw_rules r
      LEFT JOIN given ON given.author_user_id=authors.author_user_id
      LEFT JOIN received ON received.author_user_id=authors.author_user_id
    ),
    scored_raw AS (
      SELECT
        candidate.*,
        MAX(
          0.0,
          CASE
            WHEN julianday(candidate.author_created_at) >= julianday('now', '-7 days')
              THEN MAX(
                (activity.given_tips_30d - activity.received_tips_30d + 20.0) / 40.0,
                0.5
              )
            ELSE (activity.given_tips_30d - activity.received_tips_30d + 20.0) / 40.0
          END
        ) AS raw_contribution_score, activity.p_score AS power_score,activity.power_weight,activity.leader,
        1.0 - MAX(0.0, MIN(1.0, COALESCE(candidate.guesses_count, 0) / 30.0)) AS under_tipped_score,
        MAX(0.0, MIN(1.0, 1.0 - (julianday('now') - julianday(candidate.image_created_at)) / 14.0)) AS recency_score
      FROM base_candidates candidate
      JOIN author_activity activity ON activity.author_user_id = candidate.author_user_id
    ),
    scored AS MATERIALIZED (
      SELECT
        scored_raw.*,
        MAX(0.0, MIN(1.0, raw_contribution_score)) AS contribution_score,
        MAX(0.0, MIN(1.0, power_score / (leader * 2.0))) AS power_score_norm
      FROM scored_raw
    ),
    preferred_ranked AS (
      SELECT
        scored.*,
        (0.6 - power_weight) * contribution_score
          + power_weight * power_score_norm
          + 0.2 * under_tipped_score
          + 0.1 * recency_score
          + 0.1 AS feed_score,
        ROW_NUMBER() OVER (
          PARTITION BY author_user_id
          ORDER BY (
            (0.6 - power_weight) * contribution_score
            + power_weight * power_score_norm
            + 0.2 * under_tipped_score
            + 0.1 * recency_score
            + 0.1
          ) DESC, RANDOM()
        ) AS author_rank
      FROM scored
    ),
    preferred AS MATERIALIZED (
      SELECT * FROM preferred_ranked
      WHERE author_rank <= 2
      ORDER BY feed_score DESC, RANDOM()
      LIMIT (SELECT preferred_limit FROM params)
    ),
    preferred_author_counts AS (
      SELECT author_user_id, COUNT(*) AS selected_count
      FROM preferred
      GROUP BY author_user_id
    ),
    random_ranked AS (
      SELECT
        scored.*,
        COALESCE(author_count.selected_count, 0) AS already_selected_count,
        ROW_NUMBER() OVER (PARTITION BY scored.author_user_id ORDER BY RANDOM()) AS author_random_rank
      FROM scored
      LEFT JOIN preferred_author_counts author_count ON author_count.author_user_id = scored.author_user_id
      WHERE COALESCE(author_count.selected_count, 0) < 2
        AND scored.image_id NOT IN (SELECT image_id FROM preferred)
    ),
    random_pick AS (
      SELECT
        random_ranked.*,
        CASE already_selected_count WHEN 0 THEN 1.0 WHEN 1 THEN 0.5 ELSE 0.0 END AS diversity_score,
        (0.6 - power_weight) * contribution_score
          + power_weight * power_score_norm
          + 0.2 * under_tipped_score
          + 0.1 * recency_score
          + 0.1 * CASE already_selected_count WHEN 0 THEN 1.0 WHEN 1 THEN 0.5 ELSE 0.0 END AS feed_score
      FROM random_ranked
      WHERE author_random_rank <= MAX(0, 2 - already_selected_count)
      ORDER BY RANDOM()
      LIMIT MAX(0, (SELECT batch_limit FROM params) - (SELECT COUNT(*) FROM preferred))
    ),
    final_batch AS (
      SELECT
        image_id, post_id, author_user_id, feed_score, contribution_score,
        power_score, power_score_norm, under_tipped_score, recency_score,
        1.0 AS diversity_score, 'preferred' AS selection_bucket
      FROM preferred
      UNION ALL
      SELECT
        image_id, post_id, author_user_id, feed_score, contribution_score,
        power_score, power_score_norm, under_tipped_score, recency_score,
        diversity_score, 'random' AS selection_bucket
      FROM random_pick
    )
    SELECT * FROM final_batch
    ORDER BY RANDOM()
    LIMIT (SELECT batch_limit FROM params)`,
  );

  const bindings: unknown[] = [input.trustedUserId, limit, preferredLimit, hiddenMode];
  if (tags.length > 0) bindings.push(...tags, ...tags);
  const result = await statement.bind(...bindings).all<FeedRow>();

  return result.results.map((row) => ({
    imageId: row.image_id,
    postId: row.post_id,
    authorUserId: row.author_user_id,
    feedScore: row.feed_score,
    contributionScore: row.contribution_score,
    powerScore: row.power_score,
    powerScoreNorm: row.power_score_norm,
    underTippedScore: row.under_tipped_score,
    recencyScore: row.recency_score,
    diversityScore: row.diversity_score,
    selectionBucket: row.selection_bucket,
  }));
}
