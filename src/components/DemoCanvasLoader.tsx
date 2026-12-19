"use client";

import dynamic from "next/dynamic";
import { Component, useEffect, useState, type ReactNode } from "react";

/**
 * The demo canvas's loading experience: staged progress while the canvas chunk
 * arrives, a Retry control if it stalls, and an error boundary with a
 * lightweight sample fallback if the import fails. Kept out of the page file so
 * it can be tested directly (a page may only export its route contract).
 */

/** Timed loading stages — a long first load reads as progress, not a promise. */
export const LOADING_STAGES = [
  { afterMs: 0, text: "Loading the demo canvas…" },
  { afterMs: 4_000, text: "Still loading — unpacking the node library and model catalog…" },
  { afterMs: 12_000, text: "Taking longer than usual — check your connection, or retry below." },
];

export function DemoLoading({ onRetry }: { onRetry: () => void }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setElapsed((e) => e + 500), 500);
    return () => window.clearInterval(t);
  }, []);
  const stage = [...LOADING_STAGES].reverse().find((s) => elapsed >= s.afterMs) ?? LOADING_STAGES[0];
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex h-full w-full flex-col items-center justify-center gap-3 bg-bg px-6 text-center"
    >
      <div className="flex items-end gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-2 w-2 animate-bounce rounded-full bg-accent"
            style={{ animationDelay: `${i * 160}ms` }}
          />
        ))}
      </div>
      <p className="max-w-sm text-sm text-mute">{stage.text}</p>
      {elapsed >= 8_000 && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink transition hover:border-ink"
        >
          Retry loading
        </button>
      )}
    </div>
  );
}

/**
 * Lightweight sample fallback: if the canvas chunk fails to load, the visitor
 * still sees the real product (its screenshot), an explanation, and a Retry —
 * never a dead spinner or a blank frame.
 */
export function DemoFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- showcase still, no next/image runtime on this route */}
      <img
        src="/showcase/canvas-hero.png"
        alt="The A2E Flow canvas"
        className="max-h-56 w-auto max-w-md rounded-2xl border border-line object-cover"
      />
      <p className="text-sm font-semibold text-ink">The demo canvas could not finish loading.</p>
      <p className="max-w-sm text-xs text-mute">
        Your connection may have dropped mid-load. Retry — or head back to the landing page and try
        again in a moment.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
        >
          Retry loading
        </button>
        {/* Plain anchor on purpose: after a failed chunk a full reload is the
            recovery, and the fallback must render even outside the Next
            runtime (error-boundary tests, a half-initialized route). */}
        <a
          href="/"
          className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink transition hover:border-ink"
        >
          Back to landing
        </a>
      </div>
    </div>
  );
}

/** Catches a failed canvas chunk (and any render crash) with a retryable fallback. */
export class DemoBoundary extends Component<
  { onRetry: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    // Never swallow a failed load silently — the only record of it.
    console.error("Demo canvas failed to load:", error);
  }
  render() {
    if (this.state.failed) return <DemoFallback onRetry={this.props.onRetry} />;
    return this.props.children;
  }
}

/** Fresh dynamic component per attempt: React.lazy caches a rejected import,
 *  so retrying the same one would replay the failure forever. */
function makeCanvasApp(onRetry: () => void) {
  return dynamic(() => import("@/App"), {
    ssr: false,
    loading: () => <DemoLoading onRetry={onRetry} />,
  });
}

export function DemoCanvas() {
  const [attempt, setAttempt] = useState(0);
  const [App, setApp] = useState(() => makeCanvasApp(() => retry()));
  function retry() {
    setAttempt((a) => a + 1);
    setApp(makeCanvasApp(() => retry()));
  }
  // key on attempt: a retry remounts the whole boundary tree fresh.
  return (
    <DemoBoundary key={attempt} onRetry={retry}>
      <App />
    </DemoBoundary>
  );
}
