import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fetchSavedPosts } from "@/lib/linkedin";

export async function POST(request: NextRequest) {
  try {
    const userId = request.cookies.get("session_user_id")?.value;

    if (!userId) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      );
    }

    // Check if this is a "continue" request to fetch more from LinkedIn
    const isContinue = request.nextUrl.searchParams.get("continue") === "true";

    let startToken: string | null = null;
    let startOffset = 0;

    if (isContinue && user.lastPaginationToken) {
      startToken = user.lastPaginationToken;
      // Count existing bookmarks to calculate the offset
      const existingCount = await prisma.bookmark.count({
        where: { userId },
      });
      startOffset = existingCount;
    }

    // Fetch saved posts from LinkedIn (1 page at a time for fast response)
    let result;
    try {
      result = await fetchSavedPosts(user.linkedinCookie, {
        maxPages: 1,
        startToken,
        startOffset,
      });
    } catch (error) {
      console.error("LinkedIn fetch error:", error);
      return NextResponse.json(
        { error: "Failed to fetch from LinkedIn. Your cookie may have expired." },
        { status: 502 }
      );
    }

    const { posts: savedPosts, paginationToken, hasMore } = result;

    // Upsert bookmarks into database
    // LinkedIn returns posts in save-order (most recently saved first).
    // Since LinkedIn doesn't expose save timestamps, we derive them from
    // the return order: index 0 = most recently saved = highest savedAt.
    let newCount = 0;
    const now = new Date();
    // For continue requests, offset the savedAt so new posts sort after existing ones
    const baseOffset = isContinue ? startOffset : 0;

    for (let i = 0; i < savedPosts.length; i++) {
      const post = savedPosts[i];
      const positionBasedSavedAt = new Date(now.getTime() - (baseOffset + i) * 1000);

      const existing = await prisma.bookmark.findUnique({
        where: { postUrn: post.postUrn },
        select: { id: true },
      });

      await prisma.bookmark.upsert({
        where: { postUrn: post.postUrn },
        update: {
          text: post.text,
          authorName: post.authorName,
          authorHeadline: post.authorHeadline,
          authorProfileImage: post.authorProfileImage,
          postUrl: post.postUrl,
          savedAt: positionBasedSavedAt,
          syncedAt: now,
          userId: user.id,
        },
        create: {
          postUrn: post.postUrn,
          text: post.text,
          authorName: post.authorName,
          authorHeadline: post.authorHeadline,
          authorProfileImage: post.authorProfileImage,
          postUrl: post.postUrl,
          savedAt: positionBasedSavedAt,
          syncedAt: now,
          userId: user.id,
        },
      });

      if (!existing) {
        newCount++;
      }
    }

    // Save pagination state for future "continue" syncs
    await prisma.user.update({
      where: { id: userId },
      data: {
        lastPaginationToken: paginationToken,
        hasMoreLinkedIn: hasMore,
      },
    });

    const totalCount = await prisma.bookmark.count({
      where: { userId },
    });

    return NextResponse.json({
      success: true,
      newCount,
      totalCount,
      fetchedCount: savedPosts.length,
      hasMoreLinkedIn: hasMore,
    });
  } catch (error) {
    console.error("Sync error:", error);
    return NextResponse.json(
      { error: "Sync failed. Please try again." },
      { status: 500 }
    );
  }
}
