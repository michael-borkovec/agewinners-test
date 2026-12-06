/**
 * Current AW metrics calculated from D1 source data.
 * Mirrors the signed_v2 PostgreSQL metric formula for Worker API routes.
 */

export type CurrentAwMetrics = {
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
    WITH eligible_images AS (
      SELECT
        image.id,
        image.real_age_years,
        image.aw_age_image,
        COALESCE(SUM(guess.weight_at_guess), 0) AS image_weight
      FROM images image
      JOIN age_guesses guess ON guess.image_id = image.id
      WHERE image.uploader_user_id = ?
        AND COALESCE(image.include_in_global_aw, 1) = 1
        AND date(image.taken_at) >= date('now', '-5 years')
        AND date(image.taken_at) < date('now', '+1 day')
        AND image.real_age_years BETWEEN 16 AND 116
        AND image.aw_age_image IS NOT NULL
      GROUP BY image.id, image.real_age_years, image.aw_age_image
    ),
    aw AS (
      SELECT
        SUM(aw_age_image * image_weight) / NULLIF(SUM(image_weight), 0) AS aw_age,
        100.0 * SUM(
          ((aw_age_image - real_age_years) / MAX(real_age_years - 16, 116 - real_age_years))
          * image_weight
        ) / NULLIF(SUM(image_weight), 0) AS aw_score_norm_pct
      FROM eligible_images
      WHERE image_weight > 0
    ),
    accuracy AS (
      SELECT AVG(MAX(0.0, MIN(100.0, 100.0 * (
        1.0 - ABS(guess.guessed_age - image.real_age_years) * 1.0
          / NULLIF(MAX(image.real_age_years - 16, 116 - image.real_age_years), 0)
      )))) AS avg_accuracy_pct
      FROM age_guesses guess
      JOIN images image ON image.id = guess.image_id
      WHERE guess.guesser_user_id = ?
        AND image.real_age_years BETWEEN 16 AND 116
    )
    SELECT
      CAST((julianday('now') - julianday(profile.date_of_birth)) / 365.2425 AS INTEGER) AS real_age,
      aw.aw_age,
      aw.aw_score_norm_pct,
      accuracy.avg_accuracy_pct
    FROM user_profiles profile
    CROSS JOIN aw
    CROSS JOIN accuracy
    WHERE profile.user_id = ?
  `).bind(userId, userId, userId).first<Record<string, unknown>>();

  return {
    realAge: finiteOrNull(row?.real_age),
    awAge: finiteOrNull(row?.aw_age),
    awScoreNormPct: finiteOrNull(row?.aw_score_norm_pct),
    avgAccuracyPct: finiteOrNull(row?.avg_accuracy_pct),
  };
}
