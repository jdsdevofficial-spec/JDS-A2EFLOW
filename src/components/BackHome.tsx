import Link from "next/link";

/** Shared, responsive navigation for standalone public and help pages. */
export function BackHome({ label = "Back to home" }: { label?: string }) {
  return (
    <header className="a2e-public-header sticky top-0 z-40">
      <nav aria-label="Main navigation" className="a2e-public-header-inner flex items-center gap-3 px-5">
        <Link href="/" className="flex min-w-0 items-center gap-2.5 text-sm font-semibold text-ink transition hover:text-accent">
          <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden>
            <rect width="64" height="64" rx="16" fill="var(--c-panel2)" />
            <rect x="12" y="14" width="18" height="14" rx="4" fill="var(--c-accent)" />
            <rect x="34" y="36" width="18" height="14" rx="4" fill="#34d399" />
            <path d="M30 21 C40 21 24 43 34 43" stroke="var(--c-accent)" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </svg>
          <span>A2E Flow</span>
        </Link>
        <span className="hidden text-mute/50 sm:inline" aria-hidden>／</span>
        <span className="hidden truncate text-xs text-mute sm:inline">{label}</span>
        <div className="flex-1" />
        <Link
          href="/dashboard"
          className="inline-flex h-9 items-center justify-center rounded-lg bg-accent px-3.5 text-xs font-semibold text-white shadow-[0_6px_22px_-8px_var(--c-accent)] transition hover:-translate-y-px hover:brightness-110 active:translate-y-0"
        >
          Sign in to canvas
        </Link>
      </nav>
    </header>
  );
}
