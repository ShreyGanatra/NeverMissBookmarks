"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import BookmarkCard from "@/components/BookmarkCard";

interface Bookmark {
  id: string;
  postUrn: string;
  text: string | null;
  authorName: string | null;
  authorHeadline: string | null;
  authorProfileImage: string | null;
  postUrl: string | null;
  savedAt: string;
  syncedAt: string;
}

interface User {
  id: string;
  linkedinName: string | null;
  linkedinEmail: string | null;
}

export default function Dashboard() {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [hasMoreFromLinkedIn, setHasMoreFromLinkedIn] = useState(false);
  const nextCursorRef = useRef<string | null>(null);
  const lastBookmarkIdRef = useRef<string | null>(null);
  const loadingMoreRef = useRef(false);
  const prefetchingRef = useRef(false);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const router = useRouter();

  const fetchBookmarks = useCallback(async (cursor?: string) => {
    try {
      const url = cursor ? `/api/bookmarks?cursor=${cursor}` : "/api/bookmarks";
      const res = await fetch(url);
      if (res.status === 401) {
        router.push("/");
        return;
      }
      const data = await res.json();
      const fetched = data.bookmarks || [];
      nextCursorRef.current = data.nextCursor || null;
      setHasMore(data.hasMore || false);
      setHasMoreFromLinkedIn(data.hasMoreFromLinkedIn || false);

      if (fetched.length > 0) {
        lastBookmarkIdRef.current = fetched[fetched.length - 1].id;
      }

      if (cursor) {
        setBookmarks((prev) => [...prev, ...fetched]);
      } else {
        setBookmarks(fetched);
      }
    } catch {
      console.error("Failed to fetch bookmarks");
    }
  }, [router]);

  // Background prefetch: fetch 1 page from LinkedIn into DB so the next scroll is instant.
  // Fires when DB is exhausted but LinkedIn has more, and we're not already loading/prefetching.
  useEffect(() => {
    if (loading || hasMore || !hasMoreFromLinkedIn || loadingMore || prefetchingRef.current) return;
    if (bookmarks.length === 0) return;

    prefetchingRef.current = true;

    fetch("/api/bookmarks/sync?continue=true", { method: "POST" })
      .then((res) => res.json())
      .then((data) => {
        prefetchingRef.current = false;
        const moreFromLinkedIn = data.hasMoreLinkedIn ?? false;
        setHasMoreFromLinkedIn(moreFromLinkedIn);

        if (data.newCount > 0 && lastBookmarkIdRef.current) {
          // Prefetched data is now in DB. Point cursor at last displayed bookmark
          // so loadMore fetches the new data from DB (instant).
          nextCursorRef.current = lastBookmarkIdRef.current;
          setHasMore(true);
        }
      })
      .catch(() => {
        prefetchingRef.current = false;
      });
  }, [loading, hasMore, hasMoreFromLinkedIn, loadingMore, bookmarks.length]);

  const syncMoreFromLinkedIn = useCallback(async () => {
    try {
      const res = await fetch("/api/bookmarks/sync?continue=true", { method: "POST" });
      if (!res.ok) return;
      const data = await res.json();
      setHasMoreFromLinkedIn(data.hasMoreLinkedIn ?? false);
      // Load the newly synced data from DB
      if (lastBookmarkIdRef.current) {
        await fetchBookmarks(lastBookmarkIdRef.current);
      } else {
        await fetchBookmarks();
      }
    } catch {
      console.error("Failed to sync more from LinkedIn");
    }
  }, [fetchBookmarks]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);

    if (nextCursorRef.current) {
      // DB has more pages (either from normal pagination or from prefetch)
      await fetchBookmarks(nextCursorRef.current);
    } else if (hasMoreFromLinkedIn) {
      // Prefetch hasn't finished yet — do a live sync-continue as fallback
      await syncMoreFromLinkedIn();
    }

    loadingMoreRef.current = false;
    setLoadingMore(false);
  }, [fetchBookmarks, syncMoreFromLinkedIn, hasMoreFromLinkedIn]);

  const canLoadMore = hasMore || hasMoreFromLinkedIn;

  // Use a callback ref so the observer is set up when the sentinel mounts/unmounts
  const sentinelRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      if (!node || !canLoadMore) return;

      observerRef.current = new IntersectionObserver(
        (entries) => {
          if (entries[0].isIntersecting) {
            loadMore();
          }
        },
        { rootMargin: "200px" }
      );
      observerRef.current.observe(node);
    },
    [canLoadMore, loadMore]
  );

  useEffect(() => {
    async function init() {
      // Check auth
      const meRes = await fetch("/api/auth/me");
      const meData = await meRes.json();

      if (!meData.user) {
        router.push("/");
        return;
      }

      setUser(meData.user);
      await fetchBookmarks();
      setLoading(false);
    }

    init();
  }, [router, fetchBookmarks]);

  async function handleSync() {
    setSyncing(true);
    setSyncMessage("");

    try {
      const res = await fetch("/api/bookmarks/sync", { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        setSyncMessage(data.error || "Sync failed");
        return;
      }

      setSyncMessage(
        `Synced! Found ${data.fetchedCount} posts (${data.newCount} new). Total: ${data.totalCount}`
      );

      // Reset and reload from first page
      nextCursorRef.current = null;
      await fetchBookmarks();
    } catch {
      setSyncMessage("Sync failed. Please try again.");
    } finally {
      setSyncing(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="max-w-6xl mx-auto px-4 py-12">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...Array(6)].map((_, i) => (
              <div
                key={i}
                className="bg-card border border-card-border rounded-lg p-5 animate-pulse"
              >
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-10 h-10 rounded-full bg-accent" />
                  <div className="space-y-1.5">
                    <div className="w-32 h-3 bg-accent rounded" />
                    <div className="w-24 h-2.5 bg-accent rounded" />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="w-full h-3 bg-accent rounded" />
                  <div className="w-full h-3 bg-accent rounded" />
                  <div className="w-2/3 h-3 bg-accent rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Navbar userName={user?.linkedinName} />

      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold">Your Saved Posts</h1>
            <p className="text-sm text-muted mt-1">
              {bookmarks.length} bookmark{bookmarks.length !== 1 ? "s" : ""}
            </p>
          </div>

          <button
            onClick={handleSync}
            disabled={syncing}
            className="px-5 py-2.5 bg-primary text-white font-medium rounded-lg hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer text-sm"
          >
            {syncing ? "Syncing..." : "Sync Now"}
          </button>
        </div>

        {syncMessage && (
          <div className="mb-6 p-3 bg-accent border border-card-border rounded-lg text-sm">
            {syncMessage}
          </div>
        )}

        {/* Bookmarks grid */}
        {bookmarks.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-muted text-lg mb-2">No bookmarks yet</p>
            <p className="text-muted text-sm">
              Click &quot;Sync Now&quot; to fetch your saved LinkedIn posts.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {bookmarks.map((bookmark) => (
                <BookmarkCard
                  key={bookmark.id}
                  text={bookmark.text}
                  authorName={bookmark.authorName}
                  authorHeadline={bookmark.authorHeadline}
                  authorProfileImage={bookmark.authorProfileImage}
                  postUrl={bookmark.postUrl}
                  postUrn={bookmark.postUrn}
                />
              ))}
            </div>

            {/* Infinite scroll sentinel */}
            <div ref={sentinelRef} className="py-8 flex flex-col items-center gap-2">
              {loadingMore && (
                <div className="flex items-center gap-2 text-sm text-muted">
                  <div className="w-4 h-4 border-2 border-muted border-t-primary rounded-full animate-spin" />
                  {!hasMore && hasMoreFromLinkedIn
                    ? "Fetching more from LinkedIn..."
                    : "Loading more..."}
                </div>
              )}
              {!loadingMore && canLoadMore && (
                <p className="text-sm text-muted">
                  Scroll down to load more saved posts
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
