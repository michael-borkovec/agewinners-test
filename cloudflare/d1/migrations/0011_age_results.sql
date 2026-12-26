-- One eligible photo set and the same weights for current age, score and title.
CREATE VIEW aw_photos AS
SELECT i.uploader_user_id user_id,i.id,date(i.taken_at) taken,i.real_age_years real,i.aw_age_image estimate,
 (i.aw_age_image-i.real_age_years)*1.0/MAX(i.real_age_years-16,116-i.real_age_years) deviation,
 SUM(g.weight_at_guess) weight
FROM images i JOIN age_guesses g ON g.image_id=i.id
WHERE COALESCE(i.include_in_global_aw,1)=1 AND date(i.taken_at) BETWEEN date('now','-5 years') AND date('now')
 AND i.real_age_years BETWEEN 16 AND 116 AND i.aw_age_image IS NOT NULL
GROUP BY i.uploader_user_id,i.id HAVING SUM(g.weight_at_guess)>0;

CREATE VIEW aw_current AS
WITH agg AS (
 SELECT user_id,COUNT(*) photos,SUM(weight*real)/SUM(weight) mean_real,
 SUM(weight*(estimate-real))/SUM(weight) delta,100.0*SUM(weight*deviation)/SUM(weight) score
 FROM aw_photos GROUP BY user_id
), stats AS (
 SELECT p.user_id,CAST(strftime('%Y','now') AS INTEGER)-CAST(strftime('%Y',p.date_of_birth) AS INTEGER)
 -(strftime('%m-%d','now')<strftime('%m-%d',p.date_of_birth)) real_age,
 a.mean_real,a.delta,a.score,COALESCE(a.photos,0) photos
 FROM user_profiles p LEFT JOIN agg a ON a.user_id=p.user_id
)
SELECT *,real_age+delta aw_age,100.0*delta/mean_real relative FROM stats;

CREATE VIEW aw_evidence AS
SELECT f.user_id,COUNT(*) tips,COUNT(DISTINCT g.guesser_user_id) people
FROM aw_photos f JOIN age_guesses g ON g.image_id=f.id
WHERE g.guesser_user_id<>f.user_id AND g.weight_at_guess>0 GROUP BY f.user_id;

CREATE VIEW aw_chances AS
WITH base AS (
 SELECT s.user_id,MIN(s.day) day FROM aw_samples s CROSS JOIN aw_rules r
 WHERE s.day BETWEEN date('now','-1 year') AND date('now','-'||r.min_tracking_days||' days')
 AND s.photos>=r.min_photos AND s.tips>=r.min_tips AND s.people>=r.min_people GROUP BY s.user_id
), recent AS (
 SELECT f.user_id,COUNT(*) fresh,100.0*SUM(f.weight*f.deviation)/SUM(f.weight) fresh_score
 FROM aw_photos f JOIN base b ON b.user_id=f.user_id WHERE f.taken>b.day GROUP BY f.user_id
), facts AS (
 SELECT m.user_id,m.tier,m.since,m.below_since,m.publish_history,
 t.p_score,t.a_score,t.b_score,t.c_score,t.r_score,t.t_score,
 c.real_age,c.aw_age,c.mean_real,c.relative,c.score,c.photos,
 COALESCE(e.tips,0) tips,COALESCE(e.people,0) people,
 COALESCE(f.fresh,0) fresh,f.fresh_score,s.day baseline_day,s.score baseline,
 (SELECT MIN(day) FROM aw_samples x WHERE x.user_id=p.user_id AND x.day>=date('now','-1 year')
 AND x.photos>=r.min_photos AND x.tips>=r.min_tips AND x.people>=r.min_people) first_day,
 CAST(julianday('now')-julianday(p.created_at) AS INTEGER) account_days,
 (unixepoch()-m.since)/86400 tier_days,
 u.email_verified, v.verified_at IS NOT NULL verified,
 p.account_status='active' AND p.is_ai_test_user=0 AND c.real_age>=18 eligible,
 r.*
 FROM aw_members m JOIN user_profiles p ON p.user_id=m.user_id JOIN auth_users u ON u.id=p.user_id
 JOIN aw_current c ON c.user_id=m.user_id JOIN aw_power t ON t.user_id=m.user_id CROSS JOIN aw_rules r
 LEFT JOIN aw_evidence e ON e.user_id=m.user_id LEFT JOIN base b ON b.user_id=m.user_id
 LEFT JOIN aw_samples s ON s.user_id=m.user_id AND s.day=b.day
 LEFT JOIN recent f ON f.user_id=m.user_id LEFT JOIN aw_verification v ON v.user_id=m.user_id
), flags AS (
 SELECT *,relative<=-exceptional+1e-10 excellent,
 COALESCE(fresh>=min_new AND score<=baseline-progress+1e-10 AND fresh_score<=baseline-progress+1e-10,0) improved
 FROM facts
)
SELECT *,CASE WHEN eligible AND tier=2 AND p_score>=leader AND tier_days>=min_leader_days
 AND account_days>=min_account_days AND email_verified=1 AND relative<=-min_difference+1e-10
 AND photos>=min_photos AND tips>=min_tips AND people>=min_people
 THEN CASE WHEN excellent AND improved THEN 'both' WHEN excellent THEN 'result' WHEN improved THEN 'progress' END
 END route FROM flags;
