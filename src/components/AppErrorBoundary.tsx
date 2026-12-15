"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * The app had no error boundary anywhere, so any client-side exception — a
 * chunk that fails to parse, a bad localStorage value, one bad prop — produced
 * the production default: a nearly blank white page with no explanation. This
 * turns that into something a person can act on (and send to us).
 */
export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Never swallow a crash silently — this is the only record of it.
    console.error("A2E Flow error boundary:", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-bg p-6 text-center">
          <p className="text-sm font-semibold">Something went wrong loading this screen.</p>
          <p className="max-w-md break-words text-xs text-mute">{this.state.error.message}</p>
          <button
            onClick={() => window.location.reload()}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
          >
            Reload the page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
