/** Return authenticated user's current aggregate statistics from D1. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";
export const runtime = "edge";
export async function GET(request: Request) {
  try { const s=await getCloudflareSession(request); if(!s)return Response.json({error:"Přihlášení je vyžadováno."},{status:401});
    const row=await env.DB.prepare(`SELECT CAST((julianday('now')-julianday(p.date_of_birth))/365.2425 AS INTEGER) realAgeUser,h.aw_age awAgeUser,h.aw_score_norm_pct awScoreNormPct,h.avg_accuracy_pct avgAccuracyPct,(SELECT COUNT(*) FROM posts WHERE author_user_id=p.user_id) postsCount,(SELECT COUNT(*) FROM images WHERE uploader_user_id=p.user_id AND COALESCE(hidden_by_admin,0)=0) imagesCount,(SELECT COUNT(*) FROM albums WHERE owner_user_id=p.user_id) albumsCount,(SELECT COUNT(*) FROM age_guesses WHERE guesser_user_id=p.user_id) guessesMadeCount,(SELECT COUNT(*) FROM age_guesses g JOIN images i ON i.id=g.image_id WHERE i.uploader_user_id=p.user_id) guessesReceivedCount FROM user_profiles p LEFT JOIN aw_user_stats_history h ON h.user_id=p.user_id WHERE p.user_id=? ORDER BY h.snapshot_date DESC LIMIT 1`).bind(s.user.id).first();
    return Response.json({stats:row??{}});
  }catch(e){return Response.json({error:e instanceof CloudflareAuthUnavailableError?e.message:"Statistiky se nepodařilo načíst."},{status:e instanceof CloudflareAuthUnavailableError?503:500});}
}
