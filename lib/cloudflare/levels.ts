/** Keep D1 membership, daily evidence and title periods consistent in one batch. */
export async function syncLevels(db: D1Database, user?: string) {
  const scope = user ? " WHERE user_id=?1" : "";
  const stmt = (sql: string) =>
    user ? db.prepare(sql).bind(user) : db.prepare(sql);
  // A missing marker always runs the original projections. The batch holds
  // the write lock until all three projections and the clock are consistent.
  const gate = user ? "" : `LIMIT CASE WHEN EXISTS (
    SELECT 1 FROM aw_sync_clock WHERE id=1 AND refreshing=0
  ) THEN 0 ELSE -1 END`;
  const statements = [
    stmt(`INSERT INTO aw_members(user_id,tier,below_since)
 SELECT user_id,effective,CASE WHEN effective>earned THEN COALESCE(below_since,unixepoch()) END
 FROM aw_tiers ${scope || "WHERE 1"} ${gate}
 ON CONFLICT(user_id) DO UPDATE SET
 since=CASE WHEN tier<>excluded.tier THEN unixepoch() ELSE since END,
 tier=excluded.tier,below_since=excluded.below_since
 WHERE tier<>excluded.tier OR below_since IS NOT excluded.below_since`),
    stmt(`INSERT INTO aw_samples(user_id,day,score,photos,tips,people)
 SELECT c.user_id,date('now'),c.score,c.photos,e.tips,e.people FROM aw_current c JOIN aw_evidence e ON c.user_id=e.user_id
 WHERE c.score IS NOT NULL ${user ? "AND c.user_id=?1" : ""} ${gate}
 ON CONFLICT(user_id,day) DO UPDATE SET score=excluded.score,photos=excluded.photos,tips=excluded.tips,people=excluded.people
 WHERE score IS NOT excluded.score OR photos IS NOT excluded.photos OR tips IS NOT excluded.tips OR people IS NOT excluded.people`),
    // Skip evaluating the heavy view only if nobody in scope can qualify
    // and no existing title could be revoked. Keep this in the atomic batch.
    stmt(`UPDATE aw_members SET winner=chosen.title FROM
 (SELECT user_id uid,route title FROM aw_chances ${scope}
 LIMIT CASE WHEN EXISTS (
   SELECT 1 FROM aw_members m JOIN user_profiles p ON p.user_id=m.user_id
   WHERE (m.winner IS NOT NULL OR (m.tier=2 AND p.is_ai_test_user=0 AND p.account_status='active'))
   ${user ? "AND m.user_id=?1" : ""}
 ) THEN -1 ELSE 0 END) chosen
 WHERE user_id=chosen.uid AND winner IS NOT chosen.title`),
  ];
  if (!user) {
    // All date-based windows and birthdays change at UTC midnight. Mirror
    // aw_power's inclusive cutoffs and aw_tiers' exact grace expiration.
    // Writes during refresh can invalidate the marker too (e.g. today's
    // history feeds referral points). Never restore it in that case.
    statements.unshift(
      db.prepare("DELETE FROM aw_sync_clock WHERE id=1 AND due<=julianday('now')"),
      db.prepare(`INSERT INTO aw_sync_clock(id,due,refreshing)
        SELECT 1, MIN(
          julianday('now','start of day','+1 day'),
          COALESCE((SELECT MIN(julianday(created_at))+90 FROM age_guesses
            WHERE julianday(created_at)>=julianday('now','-90 days')),1e9),
          COALESCE((SELECT MIN(julianday(created_at))+90 FROM images
            WHERE julianday(created_at)>=julianday('now','-90 days')),1e9),
          COALESCE((SELECT MIN(julianday(created_at))+360 FROM image_moderation_events
            WHERE event_type='rejected_and_deleted' AND julianday(created_at)>=julianday('now','-360 days')),1e9),
          COALESCE((SELECT MIN(julianday(bonus_expires_at)) FROM referrals
            WHERE activated_at IS NOT NULL AND julianday(bonus_expires_at)>julianday('now')),1e9),
          COALESCE((SELECT MIN(julianday(below_since+grace_days*86400,'unixepoch'))
            FROM aw_members CROSS JOIN aw_rules WHERE below_since IS NOT NULL),1e9)
        ),1 WHERE NOT EXISTS (SELECT 1 FROM aw_sync_clock WHERE id=1)`),
    );
    statements.push(
      db.prepare(`INSERT INTO aw_history_v2(user_id,snapshot_date,aw_age,aw_score_norm_pct,avg_accuracy_pct,power_score)
 SELECT c.user_id,date('now'),c.aw_age,c.score,p.aw_accuracy_sum/NULLIF(p.aw_guesses_count,0),t.p_score
 FROM aw_current c JOIN user_profiles p ON p.user_id=c.user_id JOIN aw_power t ON t.user_id=c.user_id WHERE 1 ${gate}
 ON CONFLICT(user_id,snapshot_date) DO UPDATE SET aw_age=excluded.aw_age,aw_score_norm_pct=excluded.aw_score_norm_pct,avg_accuracy_pct=excluded.avg_accuracy_pct,power_score=excluded.power_score
 WHERE aw_age IS NOT excluded.aw_age OR aw_score_norm_pct IS NOT excluded.aw_score_norm_pct
 OR avg_accuracy_pct IS NOT excluded.avg_accuracy_pct OR power_score IS NOT excluded.power_score`),
      db.prepare("DELETE FROM aw_bank_requests WHERE expires<unixepoch()"),
      db.prepare("DELETE FROM aw_samples WHERE day<date('now','-1 year')"),
      db.prepare("UPDATE aw_sync_clock SET refreshing=0 WHERE id=1 AND refreshing=1"),
    );
  }
  await db.batch(statements);
}

export function completeMonths(start: number, end: number) {
  const a = new Date(start * 1000),
    b = new Date(end * 1000);
  const months =
    (b.getUTCFullYear() - a.getUTCFullYear()) * 12 +
    b.getUTCMonth() -
    a.getUTCMonth();
  const last = new Date(
    Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return Math.max(
    0,
    months - Number(b.getUTCDate() < Math.min(a.getUTCDate(), last)),
  );
}

export async function levelHistory(db: D1Database, id: string) {
  const rows = await db
    .prepare(
      "SELECT label,started,ended FROM aw_periods WHERE user_id=? AND category='winner' ORDER BY started DESC",
    )
    .bind(id)
    .all<{ label: string; started: number; ended: number | null }>();
  return rows.results.map((r) => ({
    ...r,
    months: completeMonths(r.started, r.ended ?? Date.now() / 1000),
  }));
}

export async function publicLevel(db: D1Database, id: string) {
  const level = await db
    .prepare(
      "SELECT tier,winner IS NOT NULL winner,publish_history FROM aw_members WHERE user_id=?",
    )
    .bind(id)
    .first<{ tier: number; winner: number; publish_history: number }>();
  if (!level) return null;
  const history = level.publish_history ? await levelHistory(db, id) : null;
  return {
    tier: level.tier,
    winner: !!level.winner,
    periods: history?.map(({ started, ended }) => ({ started, ended })),
    months: history?.reduce((n, r) => n + r.months, 0) ?? null,
  };
}
