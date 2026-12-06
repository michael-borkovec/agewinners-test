/** Authenticated D1 activity history, grouped in the user's Europe/Prague calendar. */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";
type View = "50d" | "1y" | "life";
type Bucket = { bucketStart: string; loginTimes: string[]; loginCount: number; photosCount: number; tipsCount: number; postsCount: number; commentsCount: number; imageLikesGiven: number; commentLikesGiven: number; imageLikesReceived: number; commentLikesReceived: number };
const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit" });
const timeFormatter = new Intl.DateTimeFormat("cs-CZ", { timeZone: "Europe/Prague", hour: "2-digit", minute: "2-digit", hour12: false });
function dateAt(value: unknown) { const date = new Date(String(value)); return Number.isNaN(date.getTime()) ? null : date; }
function day(value: unknown) { const parts = formatter.formatToParts(dateAt(value) ?? new Date(0)); const take = (kind: string) => parts.find((part) => part.type === kind)?.value ?? ""; return `${take("year")}-${take("month")}-${take("day")}`; }
function weekStart(value: unknown) { const date = dateAt(value); if (!date) return ""; const local = new Date(`${day(date)}T12:00:00Z`); local.setUTCDate(local.getUTCDate() - ((local.getUTCDay() + 6) % 7)); return local.toISOString().slice(0, 10); }
function bucket(value: unknown, view: View) { const date = dateAt(value); if (!date) return ""; return view === "50d" ? day(date) : view === "1y" ? weekStart(date) : `${day(date).slice(0, 4)}-01-01`; }
function rowFor(map: Map<string, Bucket>, key: string) { let row = map.get(key); if (!row) { row = { bucketStart: key, loginTimes: [], loginCount: 0, photosCount: 0, tipsCount: 0, postsCount: 0, commentsCount: 0, imageLikesGiven: 0, commentLikesGiven: 0, imageLikesReceived: 0, commentLikesReceived: 0 }; map.set(key, row); } return row; }

export async function POST(request: Request) {
  try { const session = await getCloudflareSession(request); if (!session) return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 }); const sessionId = (session as { session?: { id?: string } }).session?.id ?? session.user.id; await env.DB.prepare("INSERT OR IGNORE INTO user_login_events (user_id, session_id) VALUES (?, ?)").bind(session.user.id, sessionId).run(); return Response.json({ recorded: true }); }
  catch (error) { if (error instanceof CloudflareAuthUnavailableError) return Response.json({ error: error.message }, { status: 503 }); return Response.json({ error: "Přihlášení se nepodařilo zaznamenat." }, { status: 500 }); }
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request); if (!session) return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401 });
    const value = new URL(request.url).searchParams.get("view"); const view: View = value === "1y" || value === "life" ? value : "50d";
    const since = view === "50d" ? "datetime('now','-49 days')" : view === "1y" ? "datetime('now','-1 year')" : "'0001-01-01'";
    const userId = session.user.id;
    const [logins, images, guesses, posts, comments, likesGiven, likesReceived] = await Promise.all([
      env.DB.prepare(`SELECT logged_in_at created_at FROM user_login_events WHERE user_id=? AND logged_in_at >= ${since}`).bind(userId).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT created_at FROM images WHERE uploader_user_id=? AND created_at >= ${since}`).bind(userId).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT created_at FROM age_guesses WHERE guesser_user_id=? AND created_at >= ${since}`).bind(userId).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT created_at FROM posts WHERE author_user_id=? AND created_at >= ${since}`).bind(userId).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT created_at FROM comments WHERE author_user_id=? AND is_deleted=0 AND created_at >= ${since}`).bind(userId).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT created_at FROM image_likes WHERE user_id=? AND created_at >= ${since}`).bind(userId).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT like_row.created_at FROM image_likes like_row JOIN images image ON image.id=like_row.image_id WHERE image.uploader_user_id=? AND like_row.created_at >= ${since}`).bind(userId).all<Record<string, unknown>>(),
    ]);
    const groups = new Map<string, Bucket>(); const add = (rows: Record<string, unknown>[], field: keyof Bucket) => rows.forEach((row) => { const key = bucket(row.created_at, view); if (key) (rowFor(groups, key)[field] as number)++; });
    logins.results.forEach((row) => { const key = bucket(row.created_at, view); if (!key) return; const out = rowFor(groups, key); out.loginCount++; if (view === "50d") out.loginTimes.push(timeFormatter.format(dateAt(row.created_at)!)); });
    add(images.results, "photosCount"); add(guesses.results, "tipsCount"); add(posts.results, "postsCount"); add(comments.results, "commentsCount"); add(likesGiven.results, "imageLikesGiven"); add(likesReceived.results, "imageLikesReceived");
    return Response.json({ rows: [...groups.values()].map((item) => ({ ...item, loginTimes: item.loginTimes.sort() })).sort((a, b) => b.bucketStart.localeCompare(a.bucketStart)) });
  } catch (error) { if (error instanceof CloudflareAuthUnavailableError) return Response.json({ error: error.message }, { status: 503 }); return Response.json({ error: "Historii aktivity se nepodařilo načíst." }, { status: 500 }); }
}
