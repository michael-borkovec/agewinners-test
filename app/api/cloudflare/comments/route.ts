/**
 * Serve and mutate comments through the isolated Cloudflare D1 backend.
 * Visibility and ownership are evaluated on the server for every request.
 */
import { env } from "cloudflare:workers";
import { CloudflareAuthUnavailableError, getCloudflareReadSession, getCloudflareSession } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";

type TargetType = "post" | "image" | "story";
type Target = { postId: number; imageId: number | null; storyId: number | null; postOwnerId: string; imageOwnerId: string | null; imageVisibility: string | null; postVisibility: string };
type Viewer = { user_id: string; super_user: number; role: string | null; account_status: string };

const fail = (error: string, status: number) => Response.json({ error }, { status });
const asId = (value: unknown) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};
const isTargetType = (value: unknown): value is TargetType => value === "post" || value === "image" || value === "story";
const isPrivileged = (viewer: Viewer) => viewer.super_user === 1 || viewer.role === "moderator" || viewer.role === "admin";

async function loadViewer(userId: string) {
  return env.DB.prepare("SELECT user_id, super_user, role, account_status FROM user_profiles WHERE user_id=?").bind(userId).first<Viewer>();
}

async function loadTarget(targetType: TargetType, targetId: number): Promise<Target | null> {
  if (targetType === "post") {
    return env.DB.prepare("SELECT id postId, author_user_id postOwnerId, visibility postVisibility, NULL imageId, NULL storyId, NULL imageOwnerId, NULL imageVisibility FROM posts WHERE id=? AND COALESCE(hidden_by_suspension,0)=0").bind(targetId).first<Target>();
  }
  if (targetType === "image") {
    return env.DB.prepare("SELECT p.id postId, p.author_user_id postOwnerId, p.visibility postVisibility, i.id imageId, NULL storyId, i.uploader_user_id imageOwnerId, i.visibility imageVisibility FROM images i JOIN post_images pi ON pi.image_id=i.id JOIN posts p ON p.id=pi.post_id WHERE i.id=? AND COALESCE(i.hidden_by_admin,0)=0 AND COALESCE(i.hidden_by_suspension,0)=0 AND COALESCE(p.hidden_by_suspension,0)=0 LIMIT 1").bind(targetId).first<Target>();
  }
  return env.DB.prepare("SELECT p.id postId, p.author_user_id postOwnerId, p.visibility postVisibility, NULL imageId, s.id storyId, NULL imageOwnerId, NULL imageVisibility FROM post_stories s JOIN posts p ON p.id=s.post_id WHERE s.id=? AND COALESCE(s.hidden_by_moderation,0)=0 AND COALESCE(s.hidden_by_suspension,0)=0 AND COALESCE(p.hidden_by_suspension,0)=0").bind(targetId).first<Target>();
}

async function connected(viewerId: string, ownerId: string) {
  if (viewerId === ownerId) return true;
  return Boolean(await env.DB.prepare("SELECT 1 FROM connections WHERE status='accepted' AND ((user_id_a=? AND user_id_b=?) OR (user_id_a=? AND user_id_b=?)) LIMIT 1").bind(viewerId, ownerId, ownerId, viewerId).first());
}

async function layerAllowed(viewerId: string, visibility: string | null, ownerId: string, privileged: boolean) {
  if (privileged || viewerId === ownerId || visibility === "everyone") return true;
  return visibility === "contacts" && connected(viewerId, ownerId);
}

async function ensureReadable(viewerId: string, targetType: TargetType, targetId: number): Promise<{ target: Target; viewer: Viewer }> {
  const [viewer, target] = await Promise.all([loadViewer(viewerId), loadTarget(targetType, targetId)]);
  if (!viewer || viewer.account_status !== "active") throw new Response("Účet není aktivní.", { status: 403 });
  if (!target) throw new Response("Obsah nebyl nalezen.", { status: 404 });
  const privileged = isPrivileged(viewer);
  const postAllowed = await layerAllowed(viewerId, target.postVisibility, target.postOwnerId, privileged);
  const imageAllowed = !target.imageId || await layerAllowed(viewerId, target.imageVisibility, target.imageOwnerId ?? target.postOwnerId, privileged);
  const albums = await env.DB.prepare("SELECT a.owner_user_id, a.visibility FROM post_albums pa JOIN albums a ON a.id=pa.album_id WHERE pa.post_id=?").bind(target.postId).all<{ owner_user_id: string; visibility: string }>();
  const albumAllowed = (await Promise.all(albums.results.map((album) => layerAllowed(viewerId, album.visibility, album.owner_user_id, privileged)))).every(Boolean);
  if (!privileged && (!postAllowed || !imageAllowed || !albumAllowed)) throw new Response("K tomuto obsahu nemáš přístup.", { status: 403 });
  if(!privileged && target.postOwnerId!==viewerId) {
    const blocked=await env.DB.prepare("SELECT 1 FROM blocked_users WHERE (blocker_user_id=? AND blocked_user_id=?) OR (blocked_user_id=? AND blocker_user_id=?)").bind(viewerId,target.postOwnerId,viewerId,target.postOwnerId).first();
    if(blocked)throw new Response("Obsah není dostupný.",{status:403});
    const clock=await env.DB.prepare("SELECT opens FROM aw_post_clock WHERE post_id=? AND viewer=?").bind(target.postId,viewerId).first<{opens:number}>();
    if(!clock || clock.opens*1000>Date.now())throw new Response("Komentáře se zpřístupní po odhalení postu.",{status:403});
  }
  return { target, viewer };
}

function commentFields() {
  return "id, author_user_id, body, created_at, updated_at, post_id, image_id, story_id, parent_comment_id, target_type, author_snapshot_display_name, author_snapshot_avatar_url";
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const url = new URL(request.url);
    const targetType = url.searchParams.get("targetType");
    const targetId = asId(url.searchParams.get("targetId"));
    if (!isTargetType(targetType) || !targetId) return fail("Cíl komentářů není platný.", 400);
    const { target } = await ensureReadable(session.user.id, targetType, targetId);
    const column = targetType === "post" ? "post_id" : targetType === "image" ? "image_id" : "story_id";
    const rows = await env.DB.prepare(`SELECT ${commentFields()} FROM comments WHERE ${column}=? AND target_type=? AND COALESCE(is_deleted,0)=0 AND COALESCE(is_hidden_by_moderation,0)=0 AND COALESCE(hidden_by_suspension,0)=0 ORDER BY created_at ASC, id ASC`).bind(targetId, targetType).all();
    return Response.json({ comments: rows.results, postId: target.postId });
  } catch (cause) {
    if (cause instanceof Response) return cause;
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_comments_read_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Komentáře se nepodařilo načíst.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const body = await request.json() as { targetType?: unknown; targetId?: unknown; body?: unknown; parentCommentId?: unknown };
    const targetId = asId(body.targetId);
    if (!isTargetType(body.targetType) || !targetId) return fail("Cíl komentáře není platný.", 400);
    const text = typeof body.body === "string" ? body.body.trim() : "";
    if (!text || text.length > 1000) return fail("Komentář musí mít 1 až 1000 znaků.", 400);
    const parentId = body.parentCommentId == null ? null : asId(body.parentCommentId);
    if (body.parentCommentId != null && !parentId) return fail("Nadřazený komentář není platný.", 400);
    const { target } = await ensureReadable(session.user.id, body.targetType, targetId);
    if (parentId) {
      const parent = await env.DB.prepare("SELECT post_id, image_id, story_id, target_type FROM comments WHERE id=? AND COALESCE(is_deleted,0)=0 AND COALESCE(is_hidden_by_moderation,0)=0 AND COALESCE(hidden_by_suspension,0)=0").bind(parentId).first<{ post_id: number; image_id: number | null; story_id: number | null; target_type: string }>();
      const correctTarget = parent?.target_type === body.targetType && parent.post_id === target.postId && (body.targetType !== "image" || parent.image_id === target.imageId) && (body.targetType !== "story" || parent.story_id === target.storyId);
      if (!correctTarget) return fail("Na tento komentář nelze odpovědět u jiného obsahu.", 400);
    }
    const profile = await env.DB.prepare("SELECT display_name, avatar_url FROM user_profiles WHERE user_id=?").bind(session.user.id).first<{ display_name: string | null; avatar_url: string | null }>();
    const comment = await env.DB.prepare(`INSERT INTO comments (author_user_id,post_id,image_id,story_id,parent_comment_id,target_type,body,author_snapshot_display_name,author_snapshot_avatar_url) VALUES (?,?,?,?,?,?,?,?,?) RETURNING ${commentFields()}`).bind(session.user.id, target.postId, target.imageId, target.storyId, parentId, body.targetType, text, profile?.display_name ?? null, profile?.avatar_url ?? null).first();
    return Response.json({ comment }, { status: 201 });
  } catch (cause) {
    if (cause instanceof Response) return cause;
    if (cause instanceof SyntaxError) return fail("Požadavek nemá platný formát.", 400);
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_comment_create_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Komentář se nepodařilo uložit.", 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const body = await request.json() as { commentId?: unknown };
    const commentId = asId(body.commentId);
    if (!commentId) return fail("Komentář není platný.", 400);
    const comment = await env.DB.prepare("SELECT c.author_user_id,c.post_id,c.image_id,p.author_user_id post_owner_id,i.uploader_user_id image_owner_id FROM comments c JOIN posts p ON p.id=c.post_id LEFT JOIN images i ON i.id=c.image_id WHERE c.id=? AND COALESCE(c.is_deleted,0)=0").bind(commentId).first<{ author_user_id: string; post_owner_id: string; image_owner_id: string | null }>();
    if (!comment) return fail("Komentář nebyl nalezen.", 404);
    const mayDelete = comment.author_user_id === session.user.id || comment.post_owner_id === session.user.id || comment.image_owner_id === session.user.id;
    if (!mayDelete) return fail("Komentář nemůžeš smazat.", 403);
    await env.DB.prepare("UPDATE comments SET is_deleted=1, body='[smazáno autorem]', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(commentId).run();
    return Response.json({ ok: true });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError) return fail(cause.message, 503);
    console.error(JSON.stringify({ message: "cloudflare_comment_delete_failed", error: cause instanceof Error ? cause.message : "Unknown error" }));
    return fail("Komentář se nepodařilo smazat.", 500);
  }
}
