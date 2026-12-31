/** D1 access policy shared by article reads, photos and interactions. */
import { env } from "cloudflare:workers";
import { getCloudflareSession, getCloudflareDemoSession, getCloudflareDemoPersona } from "./runtime-auth";
import { isCloudflareAccountActive } from "./profile-repository";
import { day, disclosure, masked, type Article } from "../inspiration";
export const db = env.DB;
export async function viewer(request: Request) {
  const id = (await getCloudflareSession(request))?.user.id;
  return id && (await isCloudflareAccountActive(db, id)) ? id : "";
}
export async function delay() {
  const days = await db
    .prepare(
      "SELECT int_value FROM app_runtime_settings WHERE setting_key='post_reveal_delay_days'",
    )
    .first<number>("int_value");
  return Math.max(1, Number(days ?? 10));
}
export type Row = Omit<Article, "topics" | "guesses" | "comments"> & {
  ai_author: number;
  owner: string;
  submitted: number | null;
  topics: string;
  guesses: string;
  display_name: string;
};
export const contact =
  "EXISTS(SELECT 1 FROM connections WHERE status='accepted' AND ((user_id_a=a.owner AND user_id_b=?1) OR (user_id_b=a.owner AND user_id_a=?1)))";
export const select = `SELECT a.*,p.is_ai_test_user ai_author,p.display_name,g.submitted,g.reveal,g.guesses,g.reminder,x.saved,x.liked,
 (SELECT count(*) FROM inspiration_activity WHERE article=a.id AND liked=1) likes,
 EXISTS(SELECT 1 FROM inspiration_media WHERE article=a.id AND slot=0) cover,
 (SELECT count(*) FROM inspiration_media WHERE article=a.id AND slot>0) count
 FROM inspiration a JOIN user_profiles p ON p.user_id=a.owner AND p.account_status='active'
 LEFT JOIN inspiration_answers g ON g.article=a.id AND g.viewer=?1
 LEFT JOIN inspiration_activity x ON x.article=a.id AND x.viewer=?1
 WHERE NOT EXISTS(SELECT 1 FROM blocked_users b WHERE (b.blocker_user_id=?1 AND b.blocked_user_id=a.owner) OR (b.blocked_user_id=?1 AND b.blocker_user_id=a.owner)) AND NOT EXISTS(SELECT 1 FROM inspiration_media m JOIN images i ON i.id=m.image_id WHERE m.article=a.id AND (i.hidden_by_admin=1 OR i.hidden_by_suspension=1)) AND (a.scope='public' OR (?1<>'' AND (a.owner=?1 OR a.scope='members' OR (a.scope='contacts' AND ${contact}))))`;
export function find(me: string, id: string) {
  return db
    .prepare(select + " AND a.id=?2")
    .bind(me, id)
    .first<Row>();
}
/** No access through a selected persona's own answers, posts or member privileges. */
export async function demoStoryAccess(request: Request, row: Row) {
  if (row.ai_author !== 1 || row.scope !== "public" || !row.count ||
    (row.mode !== "gate" && row.mode !== "mask")) return false;
  if (!await getCloudflareDemoSession(request)) return false;
  const persona = await getCloudflareDemoPersona(request);
  if (!persona) return false;
  const blocked = await db.prepare(
    "SELECT 1 FROM blocked_users WHERE (blocker_user_id=?1 AND blocked_user_id=?2) OR (blocker_user_id=?2 AND blocked_user_id=?1) LIMIT 1"
  ).bind(persona.id, row.owner).first();
  return !blocked;
}
export async function present(
  row: Row,
  me: string,
  detail: boolean,
): Promise<Article> {
  const {
    id,
    title,
    intro,
    scope,
    mode,
    alias,
    timing,
    created,
    count,
    reveal,
    liked,
    saved,
    likes,
    reminder,
  } = row;
  const own = row.owner === me;
  const { open, identified } = disclosure(row, own, Date.now());
  const visible =
    own && row.scope === "draft"
      ? row.body
      : open
        ? row.body.replace(/\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/g, "$1")
        : mode === "gate"
          ? ""
          : masked(row.body);
  const fragments =
    detail && mode === "mask" && !open
      ? row.body
          .split(/(\[\[[\s\S]*?\]\])/g)
          .map((text, index) => ({
            text: masked(text),
            locked: index % 2 === 1,
          }))
      : undefined;
  const ages =
    detail && open && count
      ? (
          await db
            .prepare(
              "SELECT real_age_years age FROM inspiration_media m JOIN images i ON i.id=m.image_id WHERE article=? AND slot>0 ORDER BY slot",
            )
            .bind(id)
            .all<{ age: number }>()
        ).results.map((x) => x.age)
      : [];
  const comments =
    detail && open && me
      ? (
          await db
            .prepare(
              "SELECT p.display_name name,c.body FROM inspiration_comments c JOIN user_profiles p ON p.user_id=c.viewer AND p.account_status='active' WHERE article=? ORDER BY c.id DESC LIMIT 50",
            )
            .bind(id)
            .all<{ name: string; body: string }>()
        ).results
      : [];
  // A normal post is never unlocked by a story guess. Link only after all of its own tips mature.
  let linked = null;
  if (row.linked && me && open && detail) {
    const cutoff = Date.now();
    linked = await db
      .prepare(
        `SELECT MIN(pi2.image_id) id FROM posts p JOIN post_images pi2 ON pi2.post_id=p.id WHERE p.id=? AND p.author_user_id=? AND p.visibility='everyone' AND coalesce(p.hidden_by_suspension,0)=0
 AND NOT EXISTS(SELECT 1 FROM post_albums WHERE post_id=p.id)
 AND NOT EXISTS(SELECT 1 FROM post_images pi JOIN images i ON i.id=pi.image_id WHERE pi.post_id=p.id AND
 (i.visibility!='everyone' OR coalesce(i.hidden_by_admin,0)=1 OR coalesce(i.hidden_by_suspension,0)=1 OR
 NOT EXISTS(SELECT 1 FROM aw_post_clock k WHERE k.post_id=p.id AND k.viewer=? AND k.opens*1000<=?)))`,
      )
      .bind(row.linked, row.owner, me, cutoff)
      .first<number>("id");
  }
  return {
    taken:
      own && detail
        ? (
            await db
              .prepare(
                "SELECT taken FROM inspiration_media WHERE article=? AND slot>0 ORDER BY slot",
              )
              .bind(id)
              .all<{ taken: string }>()
          ).results.map((x) => x.taken)
        : [],
    id,
    title,
    intro,
    body: detail ? visible : "",
    fragments,
    locks: mode === "mask" ? (row.body.match(/\[\[/g) || []).length : 0,
    minutes: Math.max(1, Math.ceil(row.body.trim().split(/\s+/).length / 210)),
    topics: JSON.parse(row.topics),
    scope,
    mode,
    alias,
    timing,
    created,
    own,
    open,
    cover: Boolean(row.cover),
    count,
    ages,
    guesses: JSON.parse(row.guesses || "[]"),
    reveal,
    liked,
    saved,
    likes,
    linked,
    draftPost: own && detail && scope === "draft" ? row.linked : undefined,
    comments,
    reminder,
    author: identified ? row.display_name : alias,
    profile: identified && me ? row.owner : null,
  };
}
