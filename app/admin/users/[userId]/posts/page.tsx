/**
 * File: app/admin/users/[userId]/posts/page.tsx
 *
 * Purpose:
 * - Read-only admin view of posts created by one selected user.
 * - Reuses PostCard rendering while disabling owner edit/delete actions.
 * - Mirrors /my-posts tag filtering and created-date / real-age sorting.
 * - Helps administrators review user content without impersonation.
 */

"use client";

import { eventDate } from "@/lib/utils/timeFormat";
import { NAVIGATION_ICONS } from "@/lib/navigation-icons";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { PostCard } from "@/components/PostCard";
import { SectionHeaderFilter } from "@/components/SectionHeaderFilter";
import { normalizeImageTags, PHOTO_TAG_LABELS, type PredefinedPhotoTag } from "@/lib/api/posts";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";
import type { UiPost, UiPostImage } from "@/types/ui";

type AdminPostsResponse = {
  user: {
    user_id: string;
    display_name: string | null;
    avatar_url: string | null;
  };
  posts: UiPost[];
  limit: number;
  offset: number;
};

const PAGE_SIZE = 30;
const ALL_TAGS = Object.keys(PHOTO_TAG_LABELS) as PredefinedPhotoTag[];

const TEXT = {
  title: "Moje posty",
  back: "Zpět do adminu",
  tags: "Tagy",
  sortTitle: "Řazení",
  sortByCreated: "Datum vytvoření postu",
  sortByRealAge: "Skutečný věk na fotce",
  loadError: "Posty se nepodařilo načíst.",
  loading: "Načítám posty...",
  loadingMore: "Načítám...",
  loadMore: "Načíst další",
  emptyAll: "Tento uživatel zatím nemá žádné posty.",
  emptyFiltered: "V této filtraci není žádný post.",
  untitled: "Bez názvu",
  tooltipCreated: "Vytvořeno",
} as const;

type AdminPostsSortMode = "created_at" | "real_age";

const SORT_OPTIONS: { key: AdminPostsSortMode; label: string }[] = [
  { key: "created_at", label: TEXT.sortByCreated },
  { key: "real_age", label: TEXT.sortByRealAge },
];

type TaggedPostImage = UiPostImage & {
  photo_category?: string | null;
  tags?: string[] | null;
};

type TaggedPost = UiPost & {
  images: TaggedPostImage[];
};

type TimelinePhotoItem = {
  key: string;
  post: UiPost;
  sourceTitle: string;
  sourceTooltip: string;
  realAge: number | null;
  createdAtMs: number;
};

function isAdminPostsSortMode(value: string): value is AdminPostsSortMode {
  return SORT_OPTIONS.some((option) => option.key === value);
}

function getPostTimestamp(post: UiPost): number {
  const raw = post.createdAt ?? post.time ?? "";
  const time = raw ? new Date(raw).getTime() : 0;
  return Number.isFinite(time) ? time : 0;
}

function getRealAgeValue(image: UiPostImage): number | null {
  const value = Number((image as { real_age_years?: unknown }).real_age_years);
  return Number.isFinite(value) ? value : null;
}

function formatTooltipDate(value?: string | null): string {
  if (!value) return "";
  const date = eventDate(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("cs-CZ", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function imageMatchesFilter(image: TaggedPostImage, filterTags: PredefinedPhotoTag[]): boolean {
  if (filterTags.length === 0) return true;
  const imageTags = normalizeImageTags([...(Array.isArray(image.tags) ? image.tags : []), image.photo_category]);
  return imageTags.some((tag) => filterTags.includes(tag as PredefinedPhotoTag));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function ownNameCandidates(post: UiPost): string[] {
  const author = String((post as { author?: unknown }).author ?? "").trim();
  if (!author) return [];

  const withoutAiPrefix = author.replace(/^AI\s+/iu, "").trim();
  const beforeDash = withoutAiPrefix.split(/\s+-\s+/u)[0]?.trim() ?? "";
  const firstName = beforeDash.split(/\s+/u)[0]?.trim() ?? "";
  const candidates = [beforeDash, firstName, withoutAiPrefix, author].filter((value) => value.length > 1);

  return Array.from(new Set(candidates)).sort((a, b) => b.length - a.length);
}

function stripOwnNameFromTitle(title: string, post: UiPost): string {
  const original = title.trim();
  if (!original) return "";

  for (const candidate of ownNameCandidates(post)) {
    const pattern = new RegExp(`^${escapeRegExp(candidate)}(?=\\s|:|-|\\u2013|\\u2014|$)`, "iu");
    const next = original.replace(pattern, "").replace(/^\s*[:\-\u2013\u2014]\s*/u, "").trim();
    if (next !== original) return next || original;
  }

  return original;
}

function displayTitleForPost(post: UiPost): string {
  return stripOwnNameFromTitle(String(post.title ?? ""), post);
}

function buildPostTooltip(post: UiPost, displayTitle?: string): string {
  const title = String(displayTitle ?? post.title ?? "").trim();
  const text = String(post.text ?? "").trim();
  const created = formatTooltipDate(post.createdAt ?? post.time ?? null);
  const lines = [title ? `Post: ${title}` : "", created ? `${TEXT.tooltipCreated}: ${created}` : "", text].filter(Boolean);

  return lines.join("\n");
}

export default function AdminUserPostsPage() {
  const params = useParams<{ userId: string }>();
  const userId = String(params?.userId ?? "");
  const [user, setUser] = useState<AdminPostsResponse["user"] | null>(null);
  const [posts, setPosts] = useState<UiPost[]>([]);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [filterTags, setFilterTags] = useState<PredefinedPhotoTag[]>([]);
  const [sortMode, setSortMode] = useState<AdminPostsSortMode>("created_at");

  const filterOptions = useMemo(() => ALL_TAGS.map((tag) => ({ key: tag, label: PHOTO_TAG_LABELS[tag] })), []);

  const load = useCallback(
    async (nextOffset: number, mode: "replace" | "append") => {
      if (!userId) return;
      if (mode === "replace") setLoading(true);
      else setLoadingMore(true);
      setError(null);

      try {
        const qs = new URLSearchParams();
        qs.set("limit", String(PAGE_SIZE));
        qs.set("offset", String(nextOffset));
        const endpoint = isCloudflareBackend
          ? `/api/cloudflare/admin?action=user-posts&userId=${encodeURIComponent(userId)}&${qs.toString()}`
          : `/api/admin/users/${encodeURIComponent(userId)}/posts?${qs.toString()}`;
        const res = await fetch(endpoint, {
          cache: "no-store",
        });
        const data = (await res.json().catch(() => ({}))) as Partial<AdminPostsResponse> & { error?: string };
        if (!res.ok) throw new Error(data.error ?? TEXT.loadError);

        const nextPosts = Array.isArray(data.posts) ? data.posts : [];
        setUser(data.user ?? null);
        setPosts((current) => (mode === "append" ? [...current, ...nextPosts] : nextPosts));
        setOffset(nextOffset);
        setHasMore(nextPosts.length === PAGE_SIZE);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : TEXT.loadError);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    void load(0, "replace");
  }, [load]);

  const title = user?.display_name || user?.user_id || "Uživatel";
  const subtitle = (
    <>
      Read-only pohled na posty uživatele <span className="font-semibold text-slate-900">{title}</span>.
    </>
  );

  const visiblePosts = useMemo(() => {
    if (filterTags.length === 0) return posts;
    return posts.filter((post) => ((post as TaggedPost).images ?? []).some((image) => imageMatchesFilter(image, filterTags)));
  }, [filterTags, posts]);

  const sortedPosts = useMemo(() => [...visiblePosts].sort((a, b) => getPostTimestamp(b) - getPostTimestamp(a)), [visiblePosts]);

  const timelineItems = useMemo<TimelinePhotoItem[]>(() => {
    const items = visiblePosts.flatMap((post) => {
      const createdAtMs = getPostTimestamp(post);
      const sourceTitle = displayTitleForPost(post) || TEXT.untitled;
      const sourceTooltip = buildPostTooltip(post, sourceTitle) || sourceTitle;

      return ((post as TaggedPost).images ?? [])
        .filter((image) => imageMatchesFilter(image, filterTags))
        .map((image, index) => ({
          key: `${post.id}-${image.id ?? index}`,
          post: {
            ...post,
            title: "",
            text: "",
            images: [image],
          },
          sourceTitle,
          sourceTooltip,
          realAge: getRealAgeValue(image),
          createdAtMs,
        }));
    });

    return items.sort((a, b) => {
      if (a.realAge == null && b.realAge == null) return b.createdAtMs - a.createdAtMs;
      if (a.realAge == null) return 1;
      if (b.realAge == null) return -1;
      return a.realAge - b.realAge || b.createdAtMs - a.createdAtMs;
    });
  }, [filterTags, visiblePosts]);

  const isTimelineMode = sortMode === "real_age";
  const visibleItemCount = isTimelineMode ? timelineItems.length : sortedPosts.length;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-2 px-4">
          <Link href="/admin" className="text-sm font-semibold text-blue-950 hover:underline">
            {TEXT.back}
          </Link>
        </div>

        <SectionHeaderFilter
          title={TEXT.title}
          subtitle={subtitle}
          iconPath={NAVIGATION_ICONS.posts}
          storageKey={`aw:filter:admin-user-posts:${userId}`}
          options={filterOptions}
          mainTitle={TEXT.tags}
          value={filterTags}
          onChange={(next) => setFilterTags(next as PredefinedPhotoTag[])}
          selectTitle={TEXT.sortTitle}
          selectOptions={SORT_OPTIONS}
          selectValue={sortMode}
          onSelectChange={(value) => setSortMode(isAdminPostsSortMode(value) ? value : "created_at")}
          onRefresh={() => load(0, "replace")}
          refreshActiveIconPath="/ui/refresh-rot.gif"
          refreshActiveDurationMs={5000}
        />

        {error ? <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">{TEXT.loading}</div>
        ) : posts.length === 0 || visibleItemCount === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            {posts.length === 0 ? TEXT.emptyAll : TEXT.emptyFiltered}
          </div>
        ) : (
          <div className="space-y-5">
            {isTimelineMode
              ? timelineItems.map((item) => (
                  <PostCard
                    key={item.key}
                    post={item.post}
                    currentUserId={null}
                    isSuperUser
                    readOnly
                    showPostMenu={false}
                    hideViewerMetadata={false}
                    renderCaptionAboveImage
                    hideAlbumBadge={false}
                    hideAuthorName
                    borderlessCard={false}
                    imageContextTitle={item.sourceTitle}
                    imageContextTooltip={item.sourceTooltip}
                    imageTileClassName="mx-auto w-full max-w-[65%]"
                  />
                ))
              : sortedPosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    currentUserId={null}
                    isSuperUser
                    readOnly
                    showPostMenu={false}
                    hideViewerMetadata={false}
                    renderCaptionAboveImage
                    hideAlbumBadge={false}
                    hideAuthorName
                    borderlessCard={false}
                    postTitleOverride={displayTitleForPost(post)}
                    imageTileClassName={(post.images ?? []).length === 1 ? "mx-auto w-full max-w-[65%]" : undefined}
                  />
                ))}
          </div>
        )}

        {!loading && hasMore ? (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={() => void load(offset + PAGE_SIZE, "append")}
              disabled={loadingMore}
              className="rounded-xl bg-blue-950 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900 disabled:opacity-60"
            >
              {loadingMore ? TEXT.loadingMore : TEXT.loadMore}
            </button>
          </div>
        ) : null}
      </div>
    </main>
  );
}
