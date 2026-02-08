import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateCookie } from "@/lib/linkedin";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { cookie } = body as { cookie?: string };

    if (!cookie || typeof cookie !== "string" || cookie.trim().length === 0) {
      return NextResponse.json(
        { error: "LinkedIn cookie (li_at) is required" },
        { status: 400 }
      );
    }

    const liAtCookie = cookie.trim();

    // Validate the cookie against LinkedIn
    let profile;
    try {
      profile = await validateCookie(liAtCookie);
    } catch {
      return NextResponse.json(
        { error: "Invalid or expired LinkedIn cookie. Please check and try again." },
        { status: 401 }
      );
    }

    // Create or update user
    // Find existing user by cookie, or create new one
    let user = await prisma.user.findFirst({
      where: { linkedinCookie: liAtCookie },
    });

    if (!user) {
      user = await prisma.user.create({
        data: {
          linkedinCookie: liAtCookie,
          linkedinName: profile.name,
          linkedinEmail: profile.email,
        },
      });
    } else {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          linkedinName: profile.name,
          linkedinEmail: profile.email,
        },
      });
    }

    // Set session cookie with userId
    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.linkedinName,
      },
    });

    response.cookies.set("session_user_id", user.id, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30, // 30 days
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Connect error:", error);
    return NextResponse.json(
      { error: "Failed to connect. Please try again." },
      { status: 500 }
    );
  }
}
