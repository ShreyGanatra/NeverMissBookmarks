"use client";

import { useRouter } from "next/navigation";

interface NavbarProps {
  userName?: string | null;
}

export default function Navbar({ userName }: NavbarProps) {
  const router = useRouter();

  async function handleDisconnect() {
    await fetch("/api/auth/disconnect", { method: "POST" });
    router.push("/");
  }

  return (
    <nav className="border-b border-card-border bg-card">
      <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
        <a href="/dashboard" className="font-bold text-lg">
          NeverMissBookmarks
        </a>

        <div className="flex items-center gap-4">
          {userName && (
            <span className="text-sm text-muted">{userName}</span>
          )}
          <button
            onClick={handleDisconnect}
            className="text-sm text-muted hover:text-foreground transition-colors cursor-pointer"
          >
            Disconnect
          </button>
        </div>
      </div>
    </nav>
  );
}
