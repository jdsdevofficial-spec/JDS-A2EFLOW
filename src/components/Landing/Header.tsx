import Link from "next/link";
import { ContactLinks } from "../ContactLinks";

/**
 * Sticky site header — the page had no nav at all. Anchors point at the
 * landing sections; the CTA is access-aware.
 */
export function LandingHeader({ authEnabled }: { authEnabled: boolean }) {
  return (
    <header className="a2e-public-header fixed inset-x-0 top-0 z-40">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-4 px-6">
        <Link href="/" className="flex items-center gap-2 text-sm font-semibold text-ink">
          <svg width="22" height="22" viewBox="0 0 64 64" aria-hidden>
            <rect width="64" height="64" rx="14" fill="#171b24" />
            <rect x="12" y="14" width="18" height="14" rx="4" fill="#8b5cf6" />
            <rect x="34" y="36" width="18" height="14" rx="4" fill="#34d399" />
            <path d="M30 21 C40 21 24 43 34 43" stroke="#8b5cf6" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </svg>
          A2E Flow
        </Link>

        <nav className="hidden items-center gap-5 text-xs text-mute sm:flex">
          <a href="#demo" className="hover:text-ink">Demo</a>
          <a href="#how" className="hover:text-ink">How it works</a>
          <a href="#features" className="hover:text-ink">Features</a>
          <a href="#templates" className="hover:text-ink">Templates</a>
          <a href="#pricing" className="hover:text-ink">API costs</a>
          <a href="#faq" className="hover:text-ink">FAQ</a>
        </nav>

        <div className="flex-1" />

        {authEnabled && (
          <Link href="/login" className="text-xs font-medium text-mute hover:text-ink">
            Sign in
          </Link>
        )}
        <Link
          href="/dashboard"
          className="rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white shadow-[0_6px_24px_-6px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0"
        >
          {authEnabled ? "Sign in to dashboard" : "Open dashboard"}
        </Link>
        <ContactLinks className="hidden items-center whitespace-nowrap text-[11px] md:flex" />
      </div>
    </header>
  );
}
