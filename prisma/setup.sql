-- Create User table
CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT NOT NULL,
  "linkedinCookie" TEXT NOT NULL,
  "linkedinName" TEXT,
  "linkedinEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- Create Bookmark table
CREATE TABLE IF NOT EXISTS "Bookmark" (
  "id" TEXT NOT NULL,
  "postUrn" TEXT NOT NULL,
  "text" TEXT,
  "authorName" TEXT,
  "authorHeadline" TEXT,
  "authorProfileImage" TEXT,
  "postUrl" TEXT,
  "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userId" TEXT NOT NULL,

  CONSTRAINT "Bookmark_pkey" PRIMARY KEY ("id")
);

-- Create unique index on postUrn
CREATE UNIQUE INDEX IF NOT EXISTS "Bookmark_postUrn_key" ON "Bookmark"("postUrn");

-- Create index on userId
CREATE INDEX IF NOT EXISTS "Bookmark_userId_idx" ON "Bookmark"("userId");

-- Add foreign key
ALTER TABLE "Bookmark" ADD CONSTRAINT "Bookmark_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
