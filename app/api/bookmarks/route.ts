import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const PAGE_SIZE = 20;

export async function GET(request: NextRequest) {
  try {
    const userId = request.cookies.get("session_user_id")?.value;

    if (!userId) {
      return NextResponse.json(
        { error: "Not authenticated" },
        { status: 401 }
      );
    }

    const cursor = request.nextUrl.searchParams.get("cursor");

    const bookmarks = await prisma.bookmark.findMany({
      where: { userId },
      orderBy: [{ savedAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE + 1, // fetch one extra to check if there are more
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const hasMore = bookmarks.length > PAGE_SIZE;
    const results = hasMore ? bookmarks.slice(0, PAGE_SIZE) : bookmarks;
    const nextCursor = hasMore ? results[results.length - 1].id : null;

    // When no more DB pages, check if LinkedIn has more posts to fetch
    let hasMoreFromLinkedIn = false;
    if (!hasMore) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { hasMoreLinkedIn: true },
      });
      hasMoreFromLinkedIn = user?.hasMoreLinkedIn ?? false;
    }

    return NextResponse.json({
      bookmarks: results,
      nextCursor,
      hasMore,
      hasMoreFromLinkedIn,
    });
  } catch (error) {
    console.error("Get bookmarks error:", error);
    return NextResponse.json(
      { error: "Failed to fetch bookmarks" },
      { status: 500 }
    );
  }
}
