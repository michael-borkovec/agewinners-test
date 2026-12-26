/**
 * Current AW metrics calculated from D1 source data.
 * Uses current age plus weighted differences, preserving signed_v2 scoring.
 */

export type CurrentAwMetrics = {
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
    WITH accuracy AS (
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
      c.real_age,c.aw_age,c.relative,c.score aw_score_norm_pct,accuracy.avg_accuracy_pct
    FROM aw_current c CROSS JOIN accuracy WHERE c.user_id=?
  `).bind(userId,userId).first<Record<string, unknown>>();

  return {
    relative: finiteOrNull(row?.relative),
    realAge: finiteOrNull(row?.real_age),
    awAge: finiteOrNull(row?.aw_age),
    awScoreNormPct: finiteOrNull(row?.aw_score_norm_pct),
    avgAccuracyPct: finiteOrNull(row?.avg_accuracy_pct),
  };
}
