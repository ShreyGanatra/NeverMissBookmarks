"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const [cookie, setCookie] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function handleConnect(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cookie: cookie.trim() }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to connect");
        return;
      }

      router.push("/dashboard");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-16">
      <div className="max-w-xl w-full text-center space-y-8">
        <div>
          <h1 className="text-4xl font-bold tracking-tight mb-3">
            NeverMissBookmarks
          </h1>
          <p className="text-muted text-lg">
            Never miss a saved LinkedIn post again. Fetch, organize, and
            revisit your bookmarked posts in one place.
          </p>
        </div>

        <form onSubmit={handleConnect} className="space-y-4">
          <div className="bg-card border border-card-border rounded-lg p-6 text-left space-y-4">
            <h2 className="font-semibold text-lg">Connect your LinkedIn</h2>

            <div className="text-sm text-muted space-y-2">
              <p className="font-medium text-foreground">
                How to get your LinkedIn cookie:
              </p>
              <ol className="list-decimal list-inside space-y-1">
                <li>Open LinkedIn in your browser and sign in</li>
                <li>
                  Open DevTools (F12 or Ctrl+Shift+I)
                </li>
                <li>
                  Go to <strong>Application</strong> tab &rarr;{" "}
                  <strong>Cookies</strong> &rarr;{" "}
                  <strong>linkedin.com</strong>
                </li>
                <li>
                  Find the cookie named <code className="bg-accent px-1.5 py-0.5 rounded text-xs font-mono">li_at</code> and copy its value
                </li>
                <li>Paste it below</li>
              </ol>
            </div>

            <div>
              <label
                htmlFor="cookie"
                className="block text-sm font-medium mb-1.5"
              >
                li_at cookie value
              </label>
              <textarea
                id="cookie"
                value={cookie}
                onChange={(e) => setCookie(e.target.value)}
                placeholder="Paste your li_at cookie value here..."
                rows={3}
                className="w-full px-3 py-2 rounded-md border border-card-border bg-background text-foreground text-sm font-mono focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                required
              />
            </div>

            {error && (
              <p className="text-red-500 text-sm">{error}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !cookie.trim()}
            className="w-full py-3 px-6 bg-primary text-white font-medium rounded-lg hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {loading ? "Connecting..." : "Connect LinkedIn"}
          </button>
        </form>

        <p className="text-xs text-muted">
          Your cookie is stored securely on the server and is only used to
          fetch your saved posts. We never access your password.
        </p>
      </div>
    </div>
  );
}
