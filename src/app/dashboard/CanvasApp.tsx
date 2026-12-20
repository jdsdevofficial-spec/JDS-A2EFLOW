"use client";

import dynamic from "next/dynamic";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { setBrowserSupabaseConfig, type PublicSupabaseConfig } from "@/lib/supabase/client";

/**
 * The canvas touches `window`/`localStorage` at module scope (it restores the
 * last session before first paint), so it cannot be server-rendered. `ssr:
 * false` keeps the import itself lazy as well — the chunk is fetched only after
 * the server has already decided the visitor is allowed to see it.
 */
const App = dynamic(() => import("@/App"), {
  ssr: false,
  loading: () => (
    <div className="flex h-screen h-dvh w-full flex-col items-center justify-center gap-8 bg-bg">
      {/* Branded skeleton — pulsing node outlines on a wire, so the wait reads
          as intentional, not as a crash. */}
      <div className="flex items-center gap-4">
        {[46, 64, 52].map((w, i) => (
          <div key={i} className="flex items-center gap-4">
            <div
              className="h-14 animate-pulse rounded-2xl border border-line bg-panel"
              style={{ width: w * 2.4, animationDelay: `${i * 180}ms` }}
            />
            {i < 2 && <div className="h-px w-8 animate-pulse bg-line" style={{ animationDelay: `${i * 180 + 90}ms` }} />}
          </div>
        ))}
      </div>
      <div className="text-sm text-mute">Loading canvas…</div>
    </div>
  ),
});

export function CanvasApp({ supabaseConfig = null }: { supabaseConfig?: PublicSupabaseConfig | null }) {
  if (typeof window !== "undefined") {
    setBrowserSupabaseConfig(supabaseConfig);
  }
  return (
    <AppErrorBoundary>
      <App supabaseConfig={supabaseConfig} />
    </AppErrorBoundary>
  );
}
