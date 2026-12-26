/**
 * Reads an authenticated owner's photos for the long-range AW trajectory.
 * Filters in D1 and delegates weighted five-year reconstruction to lib/aw/trajectory.
 */
import { buildHistoricalAwTrajectory, historicalAwBounds, historicalAwWindowStart, type HistoricalAwImage, type HistoricalAwView } from "../aw/trajectory";

type PhotoFilters = { tags: string[]; includeExperimental: boolean };
type TrajectoryPhoto = HistoricalAwImage & { id: number; guesses_used: number };

export async function getHistoricalAwTrajectory(
  db: D1Database, userId: string, view: HistoricalAwView,
  filters: PhotoFilters, now = new Date(),
) {
  const profile = await db.prepare("SELECT date_of_birth FROM user_profiles WHERE user_id=? AND account_status='active'")
    .bind(userId).first<{ date_of_birth: string | null }>();
  if (!profile?.date_of_birth) return [];
  const bounds = historicalAwBounds(view, profile.date_of_birth, now);
  if (!bounds) return [];
  const photos = await readTrajectoryPhotos(db, userId, historicalAwWindowStart(bounds.start), bounds.end.toISOString().slice(0, 10), filters);
  return buildHistoricalAwTrajectory(photos, profile.date_of_birth, view, now);
}

export async function getHistoricalAwPointPhotos(db: D1Database, userId: string, date: Date, filters: PhotoFilters) {
  const photos = await readTrajectoryPhotos(db, userId, historicalAwWindowStart(date), date.toISOString().slice(0, 10), filters);
  return photos.map(({ id, taken_at, guesses_used }) => ({ id, taken_at, guesses_used }));
}

async function readTrajectoryPhotos(db: D1Database, userId: string, from: string, to: string, filters: PhotoFilters) {
  const photos = await db.prepare(`
    SELECT i.id, i.taken_at, i.real_age_years, i.aw_age_image, SUM(g.weight_at_guess) AS image_weight, COUNT(g.weight_at_guess) AS guesses_used
    FROM images i JOIN age_guesses g ON g.image_id=i.id
    JOIN user_profiles p ON p.user_id=i.uploader_user_id AND p.account_status='active'
    WHERE i.uploader_user_id=?1
      AND COALESCE(i.hidden_by_admin,0)=0
      AND COALESCE(i.hidden_by_suspension,0)=0
      AND (?2=1 OR COALESCE(i.include_in_global_aw,1)=1)
      AND date(i.taken_at)>=date(?3) AND date(i.taken_at)<=date(?4)
      AND i.real_age_years BETWEEN 16 AND 116 AND i.aw_age_image BETWEEN 16 AND 116
      AND (json_array_length(?5)=0
        OR i.photo_category IN (SELECT value FROM json_each(?5))
        OR EXISTS (SELECT 1 FROM image_tags t WHERE t.image_id=i.id
          AND t.tag IN (SELECT value FROM json_each(?5))))
    GROUP BY i.id,i.taken_at,i.aw_age_image
    HAVING SUM(g.weight_at_guess)>0
    ORDER BY i.taken_at,i.id
  `).bind(userId, filters.includeExperimental ? 1 : 0, from, to, JSON.stringify(filters.tags)).all<TrajectoryPhoto>();
  return photos.results;
}
