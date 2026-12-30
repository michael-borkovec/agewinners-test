/**
 * Current AW metrics calculated from D1 source data.
 * Uses current age plus weighted differences, preserving signed_v2 scoring.
 */

export type CurrentAwMetrics = {
  photos: number | null;
  relative: number | null;
  realAge: number | null;
  awAge: number | null;
  awScoreNormPct: number | null;
  avgAccuracyPct: number | null;
};

function finiteOrNull(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export async function getCurrentAwMetrics(db: D1Database, userId: string): Promise<CurrentAwMetrics> {
  const row = await db.prepare(`
    -- Same projection as aw_current (0011), push the owner filter before aggregation.
    WITH current_owner AS (
      WITH agg AS (
       SELECT user_id,COUNT(*) photos,SUM(weight*real)/SUM(weight) mean_real,
       SUM(weight*(estimate-real))/SUM(weight) delta,100.0*SUM(weight*deviation)/SUM(weight) score
       FROM aw_photos WHERE user_id=?1 GROUP BY user_id
      ), stats AS (
       SELECT p.user_id,CAST(strftime('%Y','now') AS INTEGER)-CAST(strftime('%Y',p.date_of_birth) AS INTEGER)
       -(strftime('%m-%d','now')<strftime('%m-%d',p.date_of_birth)) real_age,
       a.mean_real,a.delta,a.score,COALESCE(a.photos,0) photos
       FROM user_profiles p LEFT JOIN agg a ON a.user_id=p.user_id WHERE p.user_id=?1
      )
      SELECT *,real_age+delta aw_age,100.0*delta/mean_real relative FROM stats
    ), accuracy AS (
      SELECT AVG(MAX(0.0, MIN(100.0, 100.0 * (
        1.0 - ABS(guess.guessed_age - image.real_age_years) * 1.0
          / NULLIF(MAX(image.real_age_years - 16, 116 - image.real_age_years), 0)
      )))) AS avg_accuracy_pct
      FROM age_guesses guess
      JOIN images image ON image.id = guess.image_id
      WHERE guess.guesser_user_id = ?1
        AND image.real_age_years BETWEEN 16 AND 116
    )
    SELECT
      c.photos,c.real_age,c.aw_age,c.relative,c.score aw_score_norm_pct,accuracy.avg_accuracy_pct
    FROM current_owner c CROSS JOIN accuracy
  `).bind(userId).first<Record<string, unknown>>();

  return {
    photos: finiteOrNull(row?.photos),
    relative: finiteOrNull(row?.relative),
    realAge: finiteOrNull(row?.real_age),
    awAge: finiteOrNull(row?.aw_age),
    awScoreNormPct: finiteOrNull(row?.aw_score_norm_pct),
    avgAccuracyPct: finiteOrNull(row?.avg_accuracy_pct),
  };
}
