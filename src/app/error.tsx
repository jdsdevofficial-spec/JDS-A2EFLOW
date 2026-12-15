"use client";

import { useEffect } from "react";

/** Route-level error page — never a raw error.message dump. */
export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  // The UI stays friendly, but the error must not vanish silently — this is
  // the only place a production crash is ever visible to anyone.
  useEffect(() => {
    console.error("A2E Flow route error:", error);
  }, [error]);
  return (
    <main className="a2e-public-shell flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="max-w-sm text-sm text-mute">
        The page hit an unexpected error. Your work is saved in this browser — try
        again, and if it keeps happening, sign out and back in.
      </p>
      <button
        onClick={() => reset()}
        className="rounded-xl bg-accent px-6 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
      >
        Try again
      </button>
    </main>
  );
}
