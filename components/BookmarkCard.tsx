"use client";

import { useState } from "react";

interface BookmarkCardProps {
  text: string | null;
  authorName: string | null;
  authorHeadline: string | null;
  authorProfileImage: string | null;
  postUrl: string | null;
  postUrn: string;
}

export default function BookmarkCard({
  text,
  authorName,
  authorHeadline,
  authorProfileImage,
  postUrl,
  postUrn,
}: BookmarkCardProps) {
  const [expanded, setExpanded] = useState(false);

  const displayText = text || "No text available";
  const isLong = displayText.length > 280;
  const shownText =
    isLong && !expanded ? displayText.slice(0, 280) + "..." : displayText;

  // Extract post creation date from LinkedIn's Snowflake-like activity URN ID
  let formattedDate = "";
  const idMatch = postUrn.match(/(\d+)$/);
  if (idMatch) {
    try {
      const id = BigInt(idMatch[1]);
      const timestampMs = Number(id >> BigInt(22));
      const date = new Date(timestampMs);
      if (date.getFullYear() >= 2010 && date.getFullYear() <= 2030) {
        formattedDate = date.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
      }
    } catch {
      // ignore
    }
  }

  return (
    <div className="bg-card border border-card-border rounded-lg p-5 flex flex-col gap-3 hover:shadow-sm transition-shadow">
      {/* Author info */}
      <div className="flex items-center gap-3">
        {authorProfileImage ? (
          <img
            src={authorProfileImage}
            alt={authorName || "Author"}
            className="w-10 h-10 rounded-full object-cover bg-accent"
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-accent flex items-center justify-center text-muted font-medium text-sm">
            {authorName?.charAt(0)?.toUpperCase() || "?"}
          </div>
        )}
        <div className="min-w-0">
          <p className="font-medium text-sm truncate">
            {authorName || "Unknown author"}
          </p>
          {authorHeadline && (
            <p className="text-xs text-muted truncate">{authorHeadline}</p>
          )}
        </div>
      </div>

      {/* Post text */}
      <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
        {shownText}
        {isLong && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-primary hover:underline ml-1 text-xs cursor-pointer"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between pt-1 border-t border-card-border">
        {formattedDate ? (
          <span className="text-xs text-muted">Posted {formattedDate}</span>
        ) : (
          <span />
        )}
        {postUrl && (
          <a
            href={postUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary hover:underline"
          >
            View on LinkedIn &rarr;
          </a>
        )}
      </div>
    </div>
  );
}
