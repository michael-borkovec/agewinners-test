/** Return authenticated user's current aggregate statistics from D1. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession } from "@/lib/cloudflare/runtime-auth";
import { getCurrentAwMetrics } from "@/lib/cloudflare/aw-metrics";
import { getHistoricalAwPointPhotos, getHistoricalAwTrajectory } from "@/lib/cloudflare/aw-trajectory-repository";
import { getPhotoGaps } from "@/lib/cloudflare/photo-gaps-repository";
export const runtime = "edge";

type TopPostMetric = "views" | "comments" | "likes" | "guesses";
type TopPostDirection = "asc" | "desc";

function countRowsById(rows: Array<Record<string, unknown>>, key: string) {
  const counts = new Map<number, number>();
  for (const row of rows) {
    const id = Number(row[key]);
    if (Number.isInteger(id) && id > 0) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

async function getTopPosts(userId: string, metric: TopPostMetric, direction: TopPostDirection, limit: number) {
  const postsResult = await env.DB.prepare("SELECT id,title,created_at FROM posts WHERE author_user_id=? ORDER BY created_at DESC LIMIT 200").bind(userId).all<Record<string, unknown>>();
  const posts = postsResult.results.map((row) => ({ postId: Number(row.id), title: String(row.title ?? "").trim(), createdAt: row.created_at ? String(row.created_at) : null })).filter((post) => Number.isInteger(post.postId) && post.postId > 0);
  if (!posts.length) return [];

  const postIds = posts.map((post) => post.postId);
  const postPlaceholders = postIds.map(() => "?").join(",");
  const relations = await env.DB.prepare(`SELECT post_id,image_id FROM post_images WHERE post_id IN (${postPlaceholders})`).bind(...postIds).all<Record<string, unknown>>();
  const imageIdsByPostId = new Map<number, number[]>();
  const postIdsByImageId = new Map<number, number[]>();
  for (const row of relations.results) {
    const postId = Number(row.post_id), imageId = Number(row.image_id);
    if (!Number.isInteger(postId) || postId <= 0 || !Number.isInteger(imageId) || imageId <= 0) continue;
    imageIdsByPostId.set(postId, [...(imageIdsByPostId.get(postId) ?? []), imageId]);
    postIdsByImageId.set(imageId, [...(postIdsByImageId.get(imageId) ?? []), postId]);
  }

  const imageIds = [...postIdsByImageId.keys()];
  const guessesByImageId = new Map<number, number>();
  const likesByPostId = new Map<number, number>();
  const imageCommentsByPostId = new Map<number, number>();
  if (imageIds.length) {
    const imagePlaceholders = imageIds.map(() => "?").join(",");
    const [images, likes, comments] = await Promise.all([
      env.DB.prepare(`SELECT id,guesses_count FROM images WHERE id IN (${imagePlaceholders})`).bind(...imageIds).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT image_id FROM image_likes WHERE image_id IN (${imagePlaceholders})`).bind(...imageIds).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT image_id FROM comments WHERE image_id IN (${imagePlaceholders}) AND COALESCE(is_deleted,0)=0 AND COALESCE(is_hidden_by_moderation,0)=0`).bind(...imageIds).all<Record<string, unknown>>(),
    ]);
    for (const row of images.results) {
      const imageId = Number(row.id), guessesCount = Number(row.guesses_count ?? 0);
      if (Number.isInteger(imageId) && imageId > 0) guessesByImageId.set(imageId, Number.isFinite(guessesCount) ? guessesCount : 0);
    }
    for (const [imageId, count] of countRowsById(likes.results, "image_id")) for (const postId of postIdsByImageId.get(imageId) ?? []) likesByPostId.set(postId, (likesByPostId.get(postId) ?? 0) + count);
    for (const [imageId, count] of countRowsById(comments.results, "image_id")) for (const postId of postIdsByImageId.get(imageId) ?? []) imageCommentsByPostId.set(postId, (imageCommentsByPostId.get(postId) ?? 0) + count);
  }

  const postComments = await env.DB.prepare(`SELECT post_id FROM comments WHERE post_id IN (${postPlaceholders}) AND COALESCE(is_deleted,0)=0 AND COALESCE(is_hidden_by_moderation,0)=0`).bind(...postIds).all<Record<string, unknown>>();
  const postCommentsByPostId = countRowsById(postComments.results, "post_id");
  const metricKey = metric === "views" ? "viewsCount" : metric === "comments" ? "commentsCount" : metric === "likes" ? "likesCount" : "guessesCount";
  return posts.map((post) => {
    const postImageIds = imageIdsByPostId.get(post.postId) ?? [];
    return { ...post, title: post.title || `Příspěvek #${post.postId}`, imageCount: postImageIds.length, viewsCount: 0, commentsCount: (postCommentsByPostId.get(post.postId) ?? 0) + (imageCommentsByPostId.get(post.postId) ?? 0), likesCount: likesByPostId.get(post.postId) ?? 0, guessesCount: postImageIds.reduce((sum, imageId) => sum + (guessesByImageId.get(imageId) ?? 0), 0) };
  }).sort((a, b) => {
    const sort = direction === "asc" ? a[metricKey] - b[metricKey] : b[metricKey] - a[metricKey];
    return sort || new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime();
  }).slice(0, limit);
}

export async function GET(request: Request) {
  try { const s=await getCloudflareReadSession(request); if(!s)return Response.json({error:"Přihlášení je vyžadováno."},{status:401}); if(!await env.DB.prepare("SELECT 1 FROM user_profiles WHERE user_id=? AND account_status='active' LIMIT 1").bind(s.user.id).first())return Response.json({error:"Účet není aktivní."},{status:403}); const url=new URL(request.url); const action=url.searchParams.get("action");
    if(action==="images") { const rows=await env.DB.prepare("SELECT id, public_url, real_age_years, avg_guessed_age, aw_age_image, taken_at, photo_category, include_in_global_aw FROM images WHERE uploader_user_id=? AND COALESCE(hidden_by_admin,0)=0 ORDER BY taken_at ASC,id ASC").bind(s.user.id).all<Record<string,unknown>>(); const ids=rows.results.map(row=>Number(row.id)).filter(Number.isFinite); const tags=ids.length?await env.DB.prepare(`SELECT image_id,tag FROM image_tags WHERE image_id IN (${ids.map(()=>"?").join(",")})`).bind(...ids).all<Record<string,unknown>>():{results:[] as Record<string,unknown>[]}; const tagsById:Record<string,string[]>={}; for(const row of tags.results){const id=String(row.image_id);(tagsById[id]??=[]).push(String(row.tag));} return Response.json({images:rows.results.map(row=>({...row,include_in_global_aw:Number(row.include_in_global_aw)===1,tags:tagsById[String(row.id)]??[]}))}); }
    if(action==="tag-options") { const [images,tags,challenges]=await Promise.all([env.DB.prepare("SELECT id,photo_category FROM images WHERE uploader_user_id=? AND COALESCE(hidden_by_admin,0)=0").bind(s.user.id).all<Record<string,unknown>>(),env.DB.prepare("SELECT t.image_id,t.tag FROM image_tags t JOIN images i ON i.id=t.image_id WHERE i.uploader_user_id=? AND COALESCE(i.hidden_by_admin,0)=0").bind(s.user.id).all<Record<string,unknown>>(),env.DB.prepare("SELECT title,challenge_tag FROM aw_challenges WHERE owner_user_id=? AND challenge_tag IS NOT NULL").bind(s.user.id).all<Record<string,unknown>>()]); return Response.json({images:images.results,tags:tags.results,challenges:challenges.results}); }
    if(action==="aw-current") { const metrics=await getCurrentAwMetrics(env.DB,s.user.id);return Response.json({current:{real_age:metrics.realAge,aw_age:metrics.awAge,aw_score_norm_pct:metrics.awScoreNormPct,avg_accuracy_pct:metrics.avgAccuracyPct,aw_delta_years:metrics.realAge!==null&&metrics.awAge!==null?metrics.awAge-metrics.realAge:null,aw_delta_pct:metrics.realAge!==null&&metrics.realAge>0&&metrics.awAge!==null?((metrics.awAge-metrics.realAge)/metrics.realAge)*100:null}}); }
    if(action==="history") { const view=url.searchParams.get("view"); const start=view==="1m"?"date('now','-1 month')":"date('now','-1 year')";const rows=await env.DB.prepare(`SELECT snapshot_date,aw_age,aw_score_norm_pct,avg_accuracy_pct,power_score FROM aw_user_stats_history WHERE user_id=? AND snapshot_date>=${start} ORDER BY snapshot_date ASC`).bind(s.user.id).all<Record<string,unknown>>();return Response.json({rows:rows.results}); }
    if (action === "photo-gaps") {
      return Response.json({ summary: await getPhotoGaps(env.DB, s.user.id) }, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (action === "trajectory" || action === "trajectory-photos") {
      const tags = [...new Set(url.searchParams.getAll("tag").map((tag) => tag.trim()).filter(Boolean))];
      if (tags.length > 50 || tags.some((tag) => tag.length > 100)) {
        return Response.json({ error: "Filtr tagů není platný." }, { status: 400 });
      }
      const filters = { tags, includeExperimental: url.searchParams.get("experimental") === "1" };
      if (action === "trajectory-photos") {
        const day = url.searchParams.get("date") ?? "";
        const date = new Date(`${day}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime()) ||
            date.toISOString().slice(0, 10) !== day || date > new Date()) {
          return Response.json({ error: "Datum bodu není platné." }, { status: 400 });
        }
        return Response.json({ photos: await getHistoricalAwPointPhotos(env.DB, s.user.id, date, filters) }, {
          headers: { "Cache-Control": "private, no-store" },
        });
      }
      const view = url.searchParams.get("view");
      if (view !== "50d" && view !== "1y" && view !== "10y" && view !== "life") {
        return Response.json({ error: "Časový interval není platný." }, { status: 400 });
      }
      // Preserve the existing daily snapshot view. Longer ranges must use photo dates,
      // because snapshot history only starts when the account began recording statistics.
      if (view === "50d") {
        const rows = await env.DB.prepare(`SELECT snapshot_date point_date,
          CAST((julianday(snapshot_date)-julianday(p.date_of_birth))/365.2425 AS INTEGER) real_age_at_point,
          aw_age aw_age_at_point,
          (SELECT COUNT(*) FROM images WHERE uploader_user_id=p.user_id AND taken_at<=h.snapshot_date) images_used
          FROM aw_user_stats_history h JOIN user_profiles p ON p.user_id=h.user_id
          WHERE h.user_id=? AND h.snapshot_date>=date('now','-49 days') ORDER BY h.snapshot_date ASC`)
          .bind(s.user.id).all<Record<string, unknown>>();
        return Response.json({ rows: rows.results });
      }
      return Response.json({ rows: await getHistoricalAwTrajectory(env.DB, s.user.id, view, filters) });
    }
    if(action==="generation-perception") { const rows=await env.DB.prepare(`WITH own_images AS (SELECT id FROM images WHERE uploader_user_id=? AND COALESCE(hidden_by_admin,0)=0), guesses_with_birth_year AS (SELECT g.guesser_user_id,g.guessed_age,CAST(substr(p.date_of_birth,1,4) AS INTEGER) birth_year FROM age_guesses g JOIN own_images i ON i.id=g.image_id JOIN user_profiles p ON p.user_id=g.guesser_user_id WHERE p.date_of_birth IS NOT NULL) SELECT CASE WHEN birth_year BETWEEN 1928 AND 1945 THEN 'Tichá generace' WHEN birth_year BETWEEN 1946 AND 1964 THEN 'Boomers' WHEN birth_year BETWEEN 1965 AND 1980 THEN 'Generace X' WHEN birth_year BETWEEN 1981 AND 1996 THEN 'Generace Y (Milleniálové)' WHEN birth_year BETWEEN 1997 AND 2012 THEN 'Generace Z' END generation,COUNT(DISTINCT guesser_user_id) guesser_count,COUNT(*) tips_count,AVG(guessed_age) avg_guessed_age FROM guesses_with_birth_year WHERE birth_year BETWEEN 1928 AND 2012 GROUP BY generation ORDER BY MIN(birth_year) ASC`).bind(s.user.id).all<Record<string,unknown>>();return Response.json({rows:rows.results}); }
    if(action==="hot-messages") { const [counts,recentGuesses,images,power,referral,photoGaps]=await Promise.all([
      env.DB.prepare(`SELECT COUNT(*)>0 has_given_tip,SUM(CASE WHEN created_at>=datetime('now','start of day') THEN 1 ELSE 0 END) tips_given_today,SUM(CASE WHEN created_at>=datetime('now','-30 days') THEN 1 ELSE 0 END) tips_given_30d FROM age_guesses WHERE guesser_user_id=?`).bind(s.user.id).first<Record<string,unknown>>(),
      env.DB.prepare("SELECT created_at FROM age_guesses WHERE guesser_user_id=? AND created_at>=datetime('now','-90 days') ORDER BY created_at DESC LIMIT 500").bind(s.user.id).all<Record<string,unknown>>(),
      env.DB.prepare("SELECT id,created_at,guesses_count FROM images WHERE uploader_user_id=? AND COALESCE(hidden_by_suspension,0)=0 AND COALESCE(hidden_by_admin,0)=0 LIMIT 1000").bind(s.user.id).all<Record<string,unknown>>(),
      env.DB.prepare("SELECT power_score FROM aw_user_stats_history WHERE user_id=? ORDER BY snapshot_date DESC LIMIT 1").bind(s.user.id).first<Record<string,unknown>>(),
      env.DB.prepare("SELECT 1 active FROM referrals WHERE referrer_user_id=? AND activated_at IS NOT NULL AND bonus_expires_at>CURRENT_TIMESTAMP LIMIT 1").bind(s.user.id).first<Record<string,unknown>>(),
      getPhotoGaps(env.DB,s.user.id).catch(() => null),
    ]); const imageIds=images.results.map(row=>Number(row.id)).filter(Number.isInteger);const received=imageIds.length?await env.DB.prepare(`SELECT COUNT(*) count FROM age_guesses WHERE image_id IN (${imageIds.map(()=>"?").join(",")}) AND created_at>=datetime('now','-30 days')`).bind(...imageIds).first<{count:number}>():{count:0};return Response.json({photoGaps,hasGivenTip:Number(counts?.has_given_tip)===1,tipsGivenToday:Number(counts?.tips_given_today??0),tipsGiven30d:Number(counts?.tips_given_30d??0),recentGuessRows:recentGuesses.results,ownImages:images.results,tipsReceived30d:Number(received?.count??0),powerScore:Number(power?.power_score??0),referralBonusActive:Boolean(referral?.active)}); }
    if(action==="credits") { const [viewer,guessStats,uploads,rejected,bonus]=await Promise.all([
      env.DB.prepare("SELECT allow_age_visible FROM user_profiles WHERE user_id=? AND account_status='active' LIMIT 1").bind(s.user.id).first<{allow_age_visible:number}>(),
      env.DB.prepare(`SELECT COUNT(CASE WHEN COALESCE(g.is_anonymous,0)=0 THEN 1 END) public_guesses,COUNT(CASE WHEN COALESCE(g.is_anonymous,0)=1 THEN 1 END) anonymous_guesses,COALESCE(AVG(100.0*(1.0-MIN(1.0,ABS(g.guessed_age-i.real_age_years)*1.0/MAX(i.real_age_years-16,116-i.real_age_years)))),0) accuracy_pct,COUNT(DISTINCT date(g.created_at)) active_days FROM age_guesses g JOIN images i ON i.id=g.image_id WHERE g.guesser_user_id=? AND g.created_at>=datetime('now','-90 days') AND i.real_age_years BETWEEN 16 AND 116`).bind(s.user.id).first<Record<string,unknown>>(),
      env.DB.prepare("SELECT COUNT(*) count FROM images WHERE uploader_user_id=? AND created_at>=datetime('now','-90 days')").bind(s.user.id).first<{count:number}>(),
      env.DB.prepare("SELECT COUNT(*) count FROM image_moderation_events WHERE uploader_user_id=? AND event_type='rejected_and_deleted' AND created_at>=datetime('now','-360 days')").bind(s.user.id).first<{count:number}>(),
      env.DB.prepare(`SELECT COALESCE(SUM(latest.power_score*0.1),0) bonus FROM (SELECT r.referred_user_id,(SELECT h.power_score FROM aw_user_stats_history h WHERE h.user_id=r.referred_user_id ORDER BY h.snapshot_date DESC LIMIT 1) power_score FROM referrals r WHERE r.referrer_user_id=? AND r.activated_at IS NOT NULL AND r.bonus_expires_at>CURRENT_TIMESTAMP ORDER BY COALESCE((SELECT h.power_score FROM aw_user_stats_history h WHERE h.user_id=r.referred_user_id ORDER BY h.snapshot_date DESC LIMIT 1),0) DESC LIMIT 10) latest`).bind(s.user.id).first<{bonus:number}>(),
    ]); if(!viewer)return Response.json({error:"Účet není aktivní."},{status:403});const publicGuesses=Number(guessStats?.public_guesses??0),anonymousGuesses=Number(guessStats?.anonymous_guesses??0),accuracy=Math.max(0,Math.min(100,Number(guessStats?.accuracy_pct??0))),activeDays=Math.max(0,Number(guessStats?.active_days??0)),a=(accuracy/100)*(0.4*publicGuesses+0.15*anonymousGuesses),c=(viewer.allow_age_visible===1?0.7:0.15)*a*activeDays/Math.max(1,90-activeDays),r=Number(uploads?.count??0)*3,t=Number(rejected?.count??0)*-100,b=Number(bonus?.bonus??0),p=a+c+r+t+b;return Response.json({breakdown:{p_score:p,a_score:a,c_score:c,r_score:r,t_score:t,b_score:b}}); }
    if(action==="power-breakdown") { const [guesses,uploads90d,uploads30d,rejected]=await Promise.all([env.DB.prepare("SELECT g.image_id,g.guessed_age,g.is_anonymous,g.created_at,i.real_age_years FROM age_guesses g JOIN images i ON i.id=g.image_id WHERE g.guesser_user_id=? AND g.created_at>=datetime('now','-90 days') ORDER BY g.created_at DESC LIMIT 2000").bind(s.user.id).all<Record<string,unknown>>(),env.DB.prepare("SELECT COUNT(*) count FROM images WHERE uploader_user_id=? AND created_at>=datetime('now','-90 days')").bind(s.user.id).first<{count:number}>(),env.DB.prepare("SELECT COUNT(*) count FROM images WHERE uploader_user_id=? AND created_at>=datetime('now','-30 days')").bind(s.user.id).first<{count:number}>(),env.DB.prepare("SELECT COUNT(*) count FROM image_moderation_events WHERE uploader_user_id=? AND event_type='rejected_and_deleted' AND created_at>=datetime('now','-360 days')").bind(s.user.id).first<{count:number}>(),]);return Response.json({guessRows:guesses.results,uploads90d:Number(uploads90d?.count??0),uploads30d:Number(uploads30d?.count??0),rejectedPhotos360d:Number(rejected?.count??0)}); }
    if(action==="top-posts") { const metric=url.searchParams.get("metric"); const direction=url.searchParams.get("direction"); if(metric!=="views"&&metric!=="comments"&&metric!=="likes"&&metric!=="guesses")return Response.json({error:"Metrika příspěvků není platná."},{status:400}); if(direction!=="asc"&&direction!=="desc")return Response.json({error:"Řazení příspěvků není platné."},{status:400}); const requestedLimit=Number(url.searchParams.get("limit")??10); const limit=Number.isFinite(requestedLimit)?Math.max(1,Math.min(Math.trunc(requestedLimit),50)):10; return Response.json({rows:await getTopPosts(s.user.id,metric,direction,limit)}); }
    const row=await env.DB.prepare(`SELECT CAST((julianday('now')-julianday(p.date_of_birth))/365.2425 AS INTEGER) realAgeUser,h.aw_age awAgeUser,h.aw_score_norm_pct awScoreNormPct,h.avg_accuracy_pct avgAccuracyPct,(SELECT COUNT(*) FROM posts WHERE author_user_id=p.user_id) postsCount,(SELECT COUNT(*) FROM images WHERE uploader_user_id=p.user_id AND COALESCE(hidden_by_admin,0)=0) imagesCount,(SELECT COUNT(*) FROM albums WHERE owner_user_id=p.user_id) albumsCount,(SELECT COUNT(*) FROM age_guesses WHERE guesser_user_id=p.user_id) guessesMadeCount,(SELECT COUNT(*) FROM age_guesses g JOIN images i ON i.id=g.image_id WHERE i.uploader_user_id=p.user_id) guessesReceivedCount FROM user_profiles p LEFT JOIN aw_user_stats_history h ON h.user_id=p.user_id WHERE p.user_id=? ORDER BY h.snapshot_date DESC LIMIT 1`).bind(s.user.id).first();
    return Response.json({stats:row??{}});
  }catch(e){return Response.json({error:e instanceof CloudflareAuthUnavailableError?e.message:"Statistiky se nepodařilo načíst."},{status:e instanceof CloudflareAuthUnavailableError?503:500});}
}
