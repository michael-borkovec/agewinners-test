/**
 * File purpose
 * - Hydrate server-authorized D1 feed candidates into privacy-safe post cards.
 * - Keep author identity and content concealed until the viewer is privileged.
 * - Related APIs, components, or modules
 *   - lib/cloudflare/feed-repository.ts
 *   - app/api/cloudflare/feed/cards/route.ts
 *   - components/PostCard.tsx
 */

import type { CloudflareFeedCandidate } from "@/lib/cloudflare/feed-repository";

export type CloudflareFeedCardImage = {
  id: number;
  url: string;
  publicUrl: string;
  publicUrlMedium: string | null;
  publicUrlThumb: string | null;
  comment: null;
  tags: string[];
  contentRevealed: boolean;
  viewerGuessedAge: number | null;
};

export type CloudflareFeedCard = {
  id: number;
  feedCardId: string;
  sourcePostId: number;
  sourcePostImageIds: number[];
  authorUserId: string;
  author: string;
  authorAvatarUrl: string | null;
  identityRevealed: boolean;
  contentRevealed: boolean;
  title: string;
  text: string;
  createdAt: string;
  isHiddenByViewer: boolean;
  images: CloudflareFeedCardImage[];
};

type CardRow = {
  post_id: number;
  image_id: number;
  author_user_id: string;
  created_at: string;
  image_url: string;
  image_url_medium: string | null;
  image_url_thumb: string | null;
  photo_category: string;
  tag_list: string | null;
  hidden_by_viewer: number;
  privileged: number;
  display_name: string;
  avatar_url: string | null;
  title: string | null;
  text: string;
};

function tags(row: CardRow): string[] {
  const fromTable = String(row.tag_list ?? "")
    .split("\u001f")
    .map((tag) => tag.trim())
    .filter(Boolean);
  return [...new Set([...fromTable, row.photo_category].filter(Boolean))].slice(0, 12);
}

/** Hydrates only candidates created by the authorization-aware feed repository. */
export async function hydrateCloudflareFeedCards(
  database: D1Database,
  trustedUserId: string,
  candidates: CloudflareFeedCandidate[],
): Promise<CloudflareFeedCard[]> {
  if (candidates.length === 0) return [];

  // Bind one bounded list of authorized pairs, even for the 50-card limit.
  const pairs = JSON.stringify(candidates.map(({ postId, imageId }) => [postId, imageId]));
  const result = await database.prepare(
    `WITH viewer AS (
      SELECT CASE WHEN super_user = 1 OR role IN ('moderator', 'admin') THEN 1 ELSE 0 END AS privileged
      FROM user_profiles WHERE user_id = ? AND account_status = 'active' LIMIT 1
    )
    SELECT
      post.id AS post_id, image.id AS image_id, post.author_user_id, post.created_at,
      image.public_url AS image_url, image.public_url_medium AS image_url_medium,
      image.public_url_thumb AS image_url_thumb, image.photo_category,
      GROUP_CONCAT(image_tag.tag, char(31)) AS tag_list,
      CASE WHEN hidden_post.post_id IS NOT NULL OR hidden_image.image_id IS NOT NULL THEN 1 ELSE 0 END AS hidden_by_viewer,
      viewer.privileged, author.display_name, author.avatar_url, post.title, post.text
    FROM viewer
    CROSS JOIN json_each(?) pair
    CROSS JOIN post_images membership
      ON membership.post_id = json_extract(pair.value, '$[0]')
      AND membership.image_id = json_extract(pair.value, '$[1]')
    CROSS JOIN posts post ON post.id = membership.post_id
    CROSS JOIN images image ON image.id = membership.image_id
    JOIN user_profiles author ON author.user_id = post.author_user_id
    LEFT JOIN image_tags image_tag ON image_tag.image_id = image.id
    LEFT JOIN hidden_posts hidden_post ON hidden_post.user_id = ? AND hidden_post.post_id = post.id
    LEFT JOIN hidden_images hidden_image ON hidden_image.user_id = ? AND hidden_image.image_id = image.id
    GROUP BY post.id, image.id`,
  ).bind(trustedUserId, pairs, trustedUserId, trustedUserId).all<CardRow>();

  const byPair = new Map(result.results.map((row) => [`${row.post_id}:${row.image_id}`, row]));
  return candidates.flatMap((candidate) => {
    const row = byPair.get(`${candidate.postId}:${candidate.imageId}`);
    if (!row) return [];
    const privileged = row.privileged === 1;
    return [{
      id: row.post_id,
      feedCardId: `feed:${row.post_id}:${row.image_id}`,
      sourcePostId: row.post_id,
      sourcePostImageIds: [row.image_id],
      authorUserId: privileged ? row.author_user_id : "",
      author: privileged ? row.display_name : "Anonymní uživatel",
      authorAvatarUrl: privileged ? row.avatar_url : null,
      identityRevealed: privileged,
      contentRevealed: privileged,
      title: privileged ? row.title ?? "" : "",
      text: privileged ? row.text : "",
      createdAt: row.created_at,
      isHiddenByViewer: row.hidden_by_viewer === 1,
      images: [{
        id: row.image_id,
        url: row.image_url_thumb ?? row.image_url_medium ?? row.image_url,
        publicUrl: row.image_url,
        publicUrlMedium: row.image_url_medium,
        publicUrlThumb: row.image_url_thumb,
        comment: null,
        tags: tags(row),
        contentRevealed: privileged,
        viewerGuessedAge: null,
      }],
    }];
  });
}

type OwnPostRow = {
  post_id: number; created_at: string; title: string | null; text: string;
  image_id: number | null; public_url: string | null; public_url_medium: string | null;
  public_url_thumb: string | null; photo_category: string | null; comment: string | null;
  real_age_years: number | null; aw_age_image: number | null; avg_guessed_age: number | null;
  guesses_count: number | null;
};

/** Lists only the authenticated owner’s posts, including owner-only image statistics. */
export async function listCloudflareOwnPosts(database: D1Database, trustedUserId: string, limit: number, offset: number) {
  const safeLimit = Math.max(1, Math.min(50, Math.trunc(limit)));
  const safeOffset = Math.max(0, Math.trunc(offset));
  const postRows = await database.prepare(
    `SELECT id FROM posts WHERE author_user_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
  ).bind(trustedUserId, safeLimit, safeOffset).all<{ id: number }>();
  const postIds = postRows.results.map((row) => row.id);
  if (postIds.length === 0) return [];
  const placeholders = postIds.map(() => "?").join(", ");
  const rows = await database.prepare(
    `SELECT post.id AS post_id, post.created_at, post.title, post.text,
      image.id AS image_id, image.public_url, image.public_url_medium, image.public_url_thumb,
      image.photo_category, image.comment, image.real_age_years, image.aw_age_image,
      image.avg_guessed_age, image.guesses_count
     FROM posts post LEFT JOIN post_images membership ON membership.post_id = post.id
     LEFT JOIN images image ON image.id = membership.image_id
     WHERE post.author_user_id = ? AND post.id IN (${placeholders})
     ORDER BY post.created_at DESC, post.id DESC, membership.sort_order ASC, membership.created_at ASC`,
  ).bind(trustedUserId, ...postIds).all<OwnPostRow>();
  const imageIds = rows.results.flatMap((row) => row.image_id ? [row.image_id] : []);
  const tagsByImage = new Map<number, string[]>();
  if (imageIds.length > 0) {
    const tagRows = await database.prepare(`SELECT image_id, tag FROM image_tags WHERE image_id IN (${imageIds.map(() => "?").join(", ")})`)
      .bind(...imageIds).all<{ image_id: number; tag: string }>();
    for (const row of tagRows.results) tagsByImage.set(row.image_id, [...(tagsByImage.get(row.image_id) ?? []), row.tag]);
  }
  const result = new Map<number, Record<string, unknown>>();
  for (const row of rows.results) {
    const post = result.get(row.post_id) ?? { id: row.post_id, sourcePostId: row.post_id, authorUserId: trustedUserId, author: "", authorAvatarUrl: null, createdAt: row.created_at, title: row.title ?? "", text: row.text, identityRevealed: true, contentRevealed: true, images: [] };
    if (row.image_id) (post.images as unknown[]).push({ id: row.image_id, url: row.public_url_thumb ?? row.public_url_medium ?? row.public_url, publicUrl: row.public_url, publicUrlMedium: row.public_url_medium, publicUrlThumb: row.public_url_thumb, photo_category: row.photo_category, comment: row.comment, real_age_years: row.real_age_years, aw_age_image: row.aw_age_image, avg_guessed_age: row.avg_guessed_age, guesses_count: row.guesses_count, tags: [...new Set([...(tagsByImage.get(row.image_id) ?? []), row.photo_category].filter(Boolean))] });
    result.set(row.post_id, post);
  }
  return postIds.flatMap((id) => result.get(id) ? [result.get(id)] : []);
}
