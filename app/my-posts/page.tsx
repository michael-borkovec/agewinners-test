/**
 * File: app/my-posts/page.tsx
 *
 * Purpose:
 * - Shows the signed-in user's own posts and photos.
 * - Supports tag filtering, refresh, and alternate photo timeline sorting.
 */

"use client";

import { eventDate } from "@/lib/utils/timeFormat";
import { NAVIGATION_ICONS } from "@/lib/navigation-icons";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { NewPostForm } from "@/components/NewPostForm";
import { PostCard } from "@/components/PostCard";
import SoftEmptyState from "@/components/SoftEmptyState";
import { getMyPosts, normalizeImageTags, PHOTO_TAG_LABELS, type PredefinedPhotoTag } from "@/lib/api/posts";
import type { UiPost, UiPostImage } from "@/types/ui";
import { useAuth } from "@/components/auth/AuthContext";
import { SectionHeaderFilter } from "@/components/SectionHeaderFilter";
import AwButton from "@/components/AwButton";

const TEXT = {
  myPosts: "Moje posty",
  articleHint: "Chceš vidět jen své články? V Inspiraci vyber Moje články.",
  checkingLogin: "Ov\u011b\u0159uji p\u0159ihl\u00e1\u0161en\u00ed...",
  loadError: "Moje posty se nepoda\u0159ilo na\u010d\u00edst.",
  help:
    "V Moje posty nahr\u00e1v\u00e1\u0161, upravuje\u0161 a kontroluje\u0161 vlastn\u00ed p\u0159\u00edsp\u011bvky a fotky.\n\nFiltr z\u00fa\u017e\u00ed zobrazen\u00ed podle tag\u016f fotek. Refresh na\u010dte aktu\u00e1ln\u00ed stav po vytvo\u0159en\u00ed, \u00faprav\u00e1ch nebo smaz\u00e1n\u00ed obsahu.\n\nDob\u0159e popsan\u00e9 fotky se l\u00e9pe filtruj\u00ed, sn\u00e1z se pou\u017e\u00edvaj\u00ed ve v\u00fdzv\u00e1ch a pozd\u011bji d\u00e1vaj\u00ed p\u0159ehledn\u011bj\u0161\u00ed statistiky.",
  helpTitle: "N\u00e1pov\u011bda - Moje posty",
  tags: "Tagy",
  sortTitle: "\u0158azen\u00ed",
  sortByCreated: "Datum vytvo\u0159en\u00ed postu",
  sortByRealAge: "Skute\u010dn\u00fd v\u011bk na fotce",
  loading: "Na\u010d\u00edt\u00e1m...",
  emptyAllTitle: "Zat\u00edm tu nem\u00e1\u0161 \u017e\u00e1dn\u00fd post",
  emptyFilteredTitle: "V t\u00e9to filtraci nen\u00ed \u017e\u00e1dn\u00fd post",
  emptyAllText:
    "A\u017e vytvo\u0159\u00ed\u0161 prvn\u00ed p\u0159\u00edsp\u011bvek s fotkami, objev\u00ed se tady a bude\u0161 ho moci d\u00e1l upravovat, \u0159adit i pou\u017e\u00edvat ve v\u00fdzv\u00e1ch.",
  emptyFilteredText:
    "Zkus zm\u011bnit vybran\u00e9 tagy nebo filtr vymazat, aby se znovu uk\u00e1zaly v\u0161echny tvoje p\u0159\u00edsp\u011bvky.",
  untitled: "Bez n\u00e1zvu",
  tooltipCreated: "Vytvo\u0159eno",
} as const;

const ALL_TAGS = Object.keys(PHOTO_TAG_LABELS) as PredefinedPhotoTag[];
const POSTS_PAGE_SIZE = 12;
type MyPostsSortMode = "created_at" | "real_age";

const SORT_OPTIONS: { key: MyPostsSortMode; label: string }[] = [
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

function isMyPostsSortMode(value: string): value is MyPostsSortMode {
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
    const pattern = new RegExp(`^${escapeRegExp(candidate)}(?=\\s|:|-|–|—|$)`, "iu");
    const next = original.replace(pattern, "").replace(/^\s*[:\-–—]\s*/u, "").trim();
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
  const lines = [
    title ? `Post: ${title}` : "",
    created ? `${TEXT.tooltipCreated}: ${created}` : "",
    text,
  ].filter(Boolean);

  return lines.join("\n");
}

export default function MyPostsPage() {
  const { userId } = useAuth();
  const searchParams = useSearchParams();
  const focusImageId = Number(searchParams.get("focusImage") ?? 0) || null;

  const [posts, setPosts] = useState<UiPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filterTags, setFilterTags] = useState<PredefinedPhotoTag[]>([]);
  const [sortMode, setSortMode] = useState<MyPostsSortMode>("created_at");

  const filterOptions = useMemo(() => ALL_TAGS.map((tag) => ({ key: tag, label: PHOTO_TAG_LABELS[tag] })), []);

  async function reload() {
    if (!userId) return;
    setLoading(true);
    setErr(null);
    try {
      const data = await getMyPosts({ currentUserId: userId, limit: POSTS_PAGE_SIZE, offset: 0 });
      setPosts(data as unknown as UiPost[]);
      setHasMore(data.length === POSTS_PAGE_SIZE);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : TEXT.loadError);
    } finally {
      setLoading(false);
    }
  }

  async function loadMore() {
    if (!userId || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const data = await getMyPosts({ currentUserId: userId, limit: POSTS_PAGE_SIZE, offset: posts.length });
      setPosts((current) => [...current, ...(data as unknown as UiPost[])]);
      setHasMore(data.length === POSTS_PAGE_SIZE);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : TEXT.loadError);
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    if (!userId) return;
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const visiblePosts = useMemo(() => {
    if (filterTags.length === 0) return posts;
    return posts.filter((post) => ((post as TaggedPost).images ?? []).some((image) => imageMatchesFilter(image, filterTags)));
  }, [filterTags, posts]);

  const sortedPosts = useMemo(
    () => [...visiblePosts].sort((a, b) => getPostTimestamp(b) - getPostTimestamp(a)),
    [visiblePosts]
  );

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

  const [editingPost, setEditingPost] = useState<boolean | null>(null);
  const showEditor = editingPost ?? (!loading && !err && !posts.length && !filterTags.length);
  const isTimelineMode = sortMode === "real_age";
  const isEmpty = isTimelineMode ? timelineItems.length === 0 : sortedPosts.length === 0;

  if (!userId) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="rounded-xl border bg-white p-6">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={NAVIGATION_ICONS.posts} alt="" className="h-[2.1em] w-[2.1em] shrink-0" />
            <h1 className="text-[1.625rem] font-semibold leading-tight">{TEXT.myPosts}</h1>
          </div>
          <p className="mt-2 text-slate-600">{TEXT.checkingLogin}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <SectionHeaderFilter
        primaryAction={<button type="button" className="aw-add-post" aria-expanded={showEditor} aria-controls="post-editor"
          aria-label={showEditor ? "Sbalit editor" : "Přidat post"} onClick={() => {
            setEditingPost(!showEditor);
            if (!showEditor) requestAnimationFrame(() => document.getElementById("post-editor")?.scrollIntoView({block:"start"}));
          }}>
          <span aria-hidden="true">{showEditor ? "−" : "+"}</span><span>{showEditor ? "Sbalit editor" : "Přidat post"}</span>
        </button>}
        title={TEXT.myPosts}
        headerTooltip={TEXT.articleHint}
        iconPath={NAVIGATION_ICONS.posts}
        helpText={TEXT.help}
        helpKey="my-posts"
        helpModalTitle={TEXT.helpTitle}
        storageKey="aw:filter:my-posts"
        options={filterOptions}
        mainTitle={TEXT.tags}
        value={filterTags}
        onChange={(next) => setFilterTags(next as PredefinedPhotoTag[])}
        selectTitle={TEXT.sortTitle}
        selectOptions={SORT_OPTIONS}
        selectValue={sortMode}
        onSelectChange={(value) => setSortMode(isMyPostsSortMode(value) ? value : "created_at")}
        onRefresh={reload}
        refreshActiveIconPath="/ui/refresh-rot.gif"
        refreshActiveDurationMs={5000}
      />

      <div className="p-4 pt-0">
        <div className={showEditor ? "mb-4" : ""}>
          <div id="post-editor" hidden={!showEditor}><NewPostForm onCreated={async () => { setEditingPost(false); window.dispatchEvent(new Event("aw-hot-message-refresh")); await reload(); }} /></div>
        </div>

        {loading ? <p className="text-slate-600">{TEXT.loading}</p> : null}
        {err ? <p className="text-rose-700">{err}</p> : null}

        {!loading && !err && isEmpty ? (
          <SoftEmptyState
            title={filterTags.length === 0 ? TEXT.emptyAllTitle : TEXT.emptyFilteredTitle}
            text={filterTags.length === 0 ? TEXT.emptyAllText : TEXT.emptyFilteredText}
          />
        ) : null}

        <div className="space-y-4">
          {isTimelineMode
            ? timelineItems.map((item) => (
                <PostCard
                  key={item.key}
                  post={item.post}
                  currentUserId={userId}
                  hideAlbumBadge
                  hideAuthorName
                  hideTimestamps
                  borderlessCard
                  renderCaptionAboveImage
                  enableOwnerComments
                  showPostMenu={false}
                  focusImageId={focusImageId}
                  imageContextTitle={item.sourceTitle}
                  imageContextTooltip={item.sourceTooltip}
                  onPostDeleted={() => reload()}
                  onImageRemovedFromPost={() => reload()}
                  onPostChanged={() => reload()}
                  imageTileClassName="mx-auto w-full max-w-[65%]"
                />
              ))
            : sortedPosts.map((post) => (
                <div key={String(post.id)}>
                <PostCard
                  post={post}
                  currentUserId={userId}
                  hideAuthorName
                  borderlessCard
                  renderCaptionAboveImage
                  enableOwnerComments
                  focusImageId={focusImageId}
                  postTitleOverride={displayTitleForPost(post)}
                  onPostDeleted={() => reload()}
                  onImageRemovedFromPost={() => reload()}
                  onPostChanged={() => reload()}
                  imageTileClassName={(post.images ?? []).length === 1 ? "mx-auto w-full max-w-[65%]" : undefined}
                />
                <a className="inline-block px-4 py-3 font-semibold text-emerald-700" href={"/inspirace?post="+post.id}>Napsat příběh k postu →</a></div>
              ))}
        </div>

        {!loading && !err && hasMore ? (
          <div className="mt-6 flex justify-center">
            <AwButton type="button" variant="secondary" onClick={() => void loadMore()} disabled={loadingMore} className="min-h-11 px-6">
              {loadingMore ? "Načítám další…" : "Načíst další posty"}
            </AwButton>
          </div>
        ) : null}
      </div>
    </div>
  );
}
