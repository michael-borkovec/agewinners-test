/**
 * File: app/page.tsx
 *
 * Purpose:
 * - Feed page
 * - Sticky header with modal filter + refresh icon
 * - Show individual photos in batches of eight
 * - Load the next batch automatically after eight successful guesses
 */

"use client";

import { useIntroductoryGuessMode } from "@/components/auth/IntroductoryGuessMode";
import { NAVIGATION_ICONS } from "@/lib/navigation-icons";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PostCard } from "@/components/PostCard";
import type { UiPost } from "@/types/ui";
import { createAgeGuess } from "@/lib/api/ageGuesses";
import { getFeedPosts, hideFeedImage, PHOTO_TAG_LABELS, type PredefinedPhotoTag, unhideFeedImage } from "@/lib/api/posts";
import { SectionHeaderFilter, type FilterOption } from "@/components/SectionHeaderFilter";
import { useAuth } from "@/components/auth/AuthContext";
import { getPostRevealDelayDays } from "@/lib/api/appSettings";

const ALL_TAGS = Object.keys(PHOTO_TAG_LABELS) as PredefinedPhotoTag[];
const FEED_HIDDEN_MODE_OPTIONS: FilterOption[] = [
  { key: "exclude", label: "Nezobrazovat skryté fotky" },
  { key: "include", label: "Zobrazit vše (i skryté fotky)" },
  { key: "only", label: "Zobrazit pouze skryté fotky" },
];
const FEED_BATCH_SIZE = 8;

export default function FeedPage() {
  const { userId: currentUserId, isLoggedIn, isPrivilegedViewer, isDemoSession } = useAuth();
  const introductoryMode = useIntroductoryGuessMode();
  const showIntroductoryHints = !isDemoSession && (introductoryMode ? introductoryMode.preference?.enabled === true : true);
  const authLoading = !isLoggedIn && !currentUserId;
  const [filterTags, setFilterTags] = useState<PredefinedPhotoTag[]>([]);
  const [hiddenMode, setHiddenMode] = useState<"exclude" | "include" | "only">("exclude");
  const filterOptions = useMemo(() => ALL_TAGS.map((tag) => ({ key: tag, label: PHOTO_TAG_LABELS[tag] })), []);

  const [posts, setPosts] = useState<UiPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [guessedInCurrentBatch, setGuessedInCurrentBatch] = useState(0);
  const [savedGuessImageId, setSavedGuessImageId] = useState<number | null>(null);
  const [revealDelayDays, setRevealDelayDays] = useState<number | null>(null);
  const hasSavedGuess = savedGuessImageId !== null;

  useEffect(() => {
    if (!hasSavedGuess || isDemoSession) return;
    let active = true;
    void getPostRevealDelayDays().then((days) => {
      if (active) setRevealDelayDays(days);
    });
    return () => { active = false; };
  }, [hasSavedGuess, isDemoSession]);

  const refreshScheduledRef = useRef(false);
  const guessedImageIdsInBatchRef = useRef<Set<number>>(new Set());
  const superUserGuessedByPostRef = useRef<Record<number, number[]>>({});
  const scrollToTopAfterLoadRef = useRef(false);
  const currentFeedImageIdsRef = useRef<Set<number>>(new Set());
  const postsRef = useRef<UiPost[]>([]);
  const feedContentRef = useRef<HTMLDivElement>(null);
  const pendingGuessFocus = useRef(false);

  const focusFirstGuess = useCallback(() => {
    const content = feedContentRef.current;
    if (!content) return;
    const firstGuess = content.querySelector<HTMLElement>("[data-untipped-photo]");
    const target = firstGuess ?? content;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: firstGuess ? "center" : "start" });
  }, []);

  useEffect(() => {
    pendingGuessFocus.current = window.location.hash === "#tipovani";
  }, []);

  useEffect(() => {
    function handleFocusRequest() {
      if (loading) pendingGuessFocus.current = true;
      else focusFirstGuess();
    }

    window.addEventListener("aw:focus-feed-guess", handleFocusRequest);
    if (!loading && pendingGuessFocus.current) {
      pendingGuessFocus.current = false;
      focusFirstGuess();
    }
    return () => window.removeEventListener("aw:focus-feed-guess", handleFocusRequest);
  }, [loading, focusFirstGuess]);

  const clearAllFeedTimers = useCallback(() => {
    refreshScheduledRef.current = false;
  }, []);

  const loadFeed = useCallback(async (options?: { excludeCurrentImages?: boolean }) => {
    if (!currentUserId || authLoading) return;

    setLoading(true);
    setErr(null);
    const excludedImageIds = options?.excludeCurrentImages ? Array.from(currentFeedImageIdsRef.current) : [];

    try {
      const fetchBatch = async (excludeImageIds: number[]) => {
        const requestedLimit = Math.min(50, FEED_BATCH_SIZE + excludeImageIds.length);
        return getFeedPosts({
          currentUserId,
          isPrivilegedViewer,
          categories: filterTags.length === 0 ? [] : filterTags,
          limit: requestedLimit,
          offset: 0,
          excludeFullyGuessed: true,
          hiddenMode,
          excludeImageIds,
        });
      };

      let nextPosts = ((await fetchBatch(excludedImageIds)) as UiPost[]).slice(0, FEED_BATCH_SIZE);
      if (nextPosts.length === 0 && excludedImageIds.length > 0) {
        nextPosts = ((await fetchBatch([])) as UiPost[]).slice(0, FEED_BATCH_SIZE);
      }
      guessedImageIdsInBatchRef.current = new Set();
      currentFeedImageIdsRef.current = new Set(
        nextPosts.map((post) => Number(post.images?.[0]?.id ?? 0)).filter((imageId) => imageId > 0)
      );
      postsRef.current = nextPosts;
      setGuessedInCurrentBatch(0);
      superUserGuessedByPostRef.current = {};
      setPosts(nextPosts);

      if (scrollToTopAfterLoadRef.current && typeof window !== "undefined") {
        scrollToTopAfterLoadRef.current = false;
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
      }
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : "Feed se nepodařilo načíst.");
    } finally {
      refreshScheduledRef.current = false;
      setLoading(false);
    }
  }, [authLoading, currentUserId, filterTags, hiddenMode, isPrivilegedViewer]);

  const handleManualRefresh = useCallback(async () => {
    scrollToTopAfterLoadRef.current = true;
    await loadFeed({ excludeCurrentImages: true });
  }, [loadFeed]);

  useEffect(() => {
    if (currentUserId && !authLoading) {
      void loadFeed();
    }
  }, [authLoading, currentUserId, loadFeed]);

  useEffect(() => {
    return () => {
      clearAllFeedTimers();
    };
  }, [clearAllFeedTimers]);

  function scheduleNextFeedBatch() {
    if (refreshScheduledRef.current) return;
    refreshScheduledRef.current = true;
    superUserGuessedByPostRef.current = {};
    void loadFeed({ excludeCurrentImages: true });
  }

  const [demoTip, setDemoTip] = useState<number|null>(null);

  async function handleGuess(imageId: number, age: number) {
    if (isDemoSession) {
      setDemoTip(age);
      return {ok:true as const,guessId:0,guessedAge:age};
    }
    const result = await createAgeGuess({ imageId, guessedAge: age });
    if (!result?.ok) return result;
    setSavedGuessImageId(imageId);
    window.dispatchEvent(new Event("aw-hot-message-refresh"));
    const confirmedAge = Number(result.guessedAge ?? age);

    const target = postsRef.current.find((post) => Number(post.images?.[0]?.id) === imageId) ?? null;
    setPosts((prev) => {
      const nextPosts = prev.map((post) =>
        (post.images ?? []).some((image) => Number(image.id) === imageId)
          ? {
              ...post,
              images: (post.images ?? []).map((image) =>
                Number(image.id) === imageId ? { ...image, viewerGuessedAge: confirmedAge } : image
              ),
            }
          : post
      );
      postsRef.current = nextPosts;
      return nextPosts;
    });

    const guessedImageIds = guessedImageIdsInBatchRef.current;
    if (!guessedImageIds.has(imageId)) {
      guessedImageIds.add(imageId);
      setGuessedInCurrentBatch(Math.min(guessedImageIds.size, FEED_BATCH_SIZE));
    }

    if (isPrivilegedViewer && target) {
      const sourcePostId = Number(target.sourcePostId ?? target.id ?? 0);
      const existingGuessed = new Set<number>(
        postsRef.current
          .filter((post) => Number(post.sourcePostId ?? post.id) === sourcePostId)
          .map((post) => (post.images?.[0]?.viewerGuessedAge != null ? Number(post.images?.[0]?.id ?? 0) : 0))
          .filter((id) => id > 0)
      );
      const localGuessed = new Set<number>(superUserGuessedByPostRef.current[sourcePostId] ?? []);

      existingGuessed.forEach((id) => localGuessed.add(id));
      localGuessed.add(imageId);
      superUserGuessedByPostRef.current[sourcePostId] = Array.from(localGuessed);

    }

    if (guessedImageIds.size >= FEED_BATCH_SIZE) {
      scheduleNextFeedBatch();
    }

    return result;
  }

  async function handleToggleHiddenImage(imageId: number) {
    if (!currentUserId) throw new Error("Pro skrytí fotky se prosím přihlas.");

    const target = posts.find((post) => Number(post.images?.[0]?.id) === imageId) ?? null;
    const isHidden = Boolean(target?.isHiddenByViewer);

    if (isHidden) {
      await unhideFeedImage({ imageId, currentUserId });
      await loadFeed();
      return;
    }

    await hideFeedImage({ imageId, currentUserId });
    setPosts((prev) => {
      const nextPosts = prev.filter((post) => Number(post.images?.[0]?.id) !== imageId);
      currentFeedImageIdsRef.current = new Set(
        nextPosts.map((post) => Number(post.images?.[0]?.id ?? 0)).filter((nextImageId) => nextImageId > 0)
      );
      postsRef.current = nextPosts;
      return nextPosts;
    });
  }

  if (authLoading) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="rounded-xl border bg-white p-6">
          <div className="text-slate-600">Načítám…</div>
        </div>
      </div>
    );
  }

  if (!currentUserId) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <div className="rounded-xl border bg-white p-6">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={NAVIGATION_ICONS.feed} alt="" className="h-[2.1em] w-[2.1em] shrink-0" />
            <h1 className="text-[1.625rem] font-semibold leading-tight">Tipování</h1>
          </div>
          <p className="mt-2 text-slate-600">Pro zobrazení feedu se prosím přihlas.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      {demoTip !== null && <p role="status" className="mb-3 rounded-xl bg-emerald-50 px-4 py-2 text-emerald-950">Zkušební tip: {demoTip} let. Tip se neuložil.</p>}
      <SectionHeaderFilter
        title="Tipování"
        iconPath={NAVIGATION_ICONS.feed}
        helpText={"Feed načítá sadu 8 fotek ostatních uživatelů. Počet v hlavičce průběžně ukazuje, kolik fotek z aktuální osmičky už máš odtipováno; hotové fotografie mají jemně zelené pozadí.\n\nPo úspěšném odtipování všech 8 fotek se automaticky načte nová sada dalších 8 fotek. Novou sadu můžeš kdykoliv načíst také ručně ikonou Obnovit; filtr přitom zůstane zachovaný.\n\nTvoje vlastní ani běžně už tipované fotky se ve feedu nezobrazují. Každý tip pomáhá zpřesňovat AW výsledek ostatních a dává prostor i novým nebo méně tipovaným fotkám."}
        helpKey="feed"
        helpModalTitle="Nápověda - Tipování"
        helpModalOverlayClassName="z-[140]"
        storageKey="aw:filter:feed"
        options={filterOptions}
        mainTitle="Tagy"
        value={filterTags}
        onChange={(next) => setFilterTags(next as PredefinedPhotoTag[])}
        selectTitle="Skryté fotky"
        selectOptions={FEED_HIDDEN_MODE_OPTIONS}
        selectValue={hiddenMode}
        onSelectChange={(next) => setHiddenMode((next as "exclude" | "include" | "only") || "exclude")}
        onRefresh={handleManualRefresh}
        refreshActiveIconPath="/ui/refresh-rot.gif"
        refreshActiveDurationMs={5000}
        statusText={`${guessedInCurrentBatch} z ${FEED_BATCH_SIZE} odtipováno`}
        headerTooltip="Po odtipování všech 8 fotek se automaticky načte nová sada. Novou sadu můžeš načíst i ikonou Obnovit."
      />

      <div id="tipovani" ref={feedContentRef} tabIndex={-1} className="scroll-mt-40 px-1 pb-4 sm:px-4">
        {loading ? <p className="text-slate-600">Načítám…</p> : null}
        {err ? <p className="text-rose-700">{err}</p> : null}
        {!loading && !err && posts.length === 0 ? <p className="text-slate-600">V této filtraci zatím nic není.</p> : null}

        <div className="space-y-4">
          {posts.map((post) => (
            <PostCard
              key={post.feedCardId ?? `${post.id}-${String(post.images?.[0]?.id ?? "x")}`}
              post={post}
              currentUserId={currentUserId}
              isSuperUser={isPrivilegedViewer}
              forceInlineGuess
              guideFeedGuess={!isDemoSession}
              feedGuessFeedback={showIntroductoryHints && savedGuessImageId === Number(post.images?.[0]?.id) ? (
                <div role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
                  <p className="font-semibold">Tip uložen.</p>
                  <p className="mt-1">
                    Příspěvek najdeš v sekci <Link href="/my-tips" className="font-semibold underline underline-offset-2">Moje tipy</Link> po otipování fotek uživatele v tomto příspěvku.
                    {" "}{isPrivilegedViewer ? "Výsledky tam uvidíš hned po dokončení." : (
                      revealDelayDays === null ? "Výsledky se odhalí po uplynutí čekací doby od posledního tipu v příspěvku."
                        : `Výsledky se odhalí ${revealDelayDays === 1 ? "po 1 dni" : `po ${revealDelayDays} dnech`} od posledního tipu v příspěvku.`
                    )}
                  </p>
                </div>
              ) : null}
              hideViewerMetadata={!isPrivilegedViewer}
              hideTimestamps
              showPostMenu={false}
              framelessImages
              highlightGuessed={post.images?.some((image) => image.viewerGuessedAge != null)}
              hideChallengeTags
              imageTileClassName="awFeedTile w-full"
              onAgeGuess={handleGuess}
              onHideImage={handleToggleHiddenImage}
              onPostChanged={async () => {}}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
