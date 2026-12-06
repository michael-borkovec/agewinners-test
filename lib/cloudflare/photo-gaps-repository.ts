/**
 * Read compact yearly photo coverage for the authenticated owner.
 * Includes unrated and private photos so they are never mistaken for missing uploads.
 * Does not read or reveal individual guesses or change AW calculations.
 */
import { summarizePhotoGaps, type PhotoAgeBucket, type PhotoGapSummary } from "../aw/photo-gaps";

export async function getPhotoGaps(db: D1Database, userId: string, now = new Date()): Promise<PhotoGapSummary | null> {
  const profile = await db.prepare("SELECT date_of_birth FROM user_profiles WHERE user_id=? AND account_status='active'")
    .bind(userId).first<{ date_of_birth: string | null }>();
  if (!profile?.date_of_birth) return null;
  const birth = new Date(`${profile.date_of_birth.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(birth.getTime()) || birth > now) return null;
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const anniversary = new Date(Date.UTC(now.getUTCFullYear(), birth.getUTCMonth(), birth.getUTCDate()));
  if (anniversary.getUTCMonth() !== birth.getUTCMonth()) anniversary.setUTCDate(0);
  if (now < anniversary) age -= 1;
  const rows = await db.prepare(`
    SELECT CAST(real_age_years AS INTEGER) AS age, COUNT(*) AS photos,
      SUM(CASE WHEN COALESCE(guesses_count,0)>0 THEN 1 ELSE 0 END) AS rated
    FROM images
    WHERE uploader_user_id=? AND COALESCE(hidden_by_admin,0)=0
      AND COALESCE(hidden_by_suspension,0)=0
      AND real_age_years BETWEEN 16 AND 116
      AND date(taken_at)<=date(?)
    GROUP BY CAST(real_age_years AS INTEGER)
    ORDER BY age
  `).bind(userId, now.toISOString().slice(0, 10)).all<PhotoAgeBucket>();
  return summarizePhotoGaps(rows.results, age);
}
