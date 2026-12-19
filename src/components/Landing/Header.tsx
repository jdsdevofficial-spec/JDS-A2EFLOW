import Link from "next/link";
import { ContactLinks } from "../ContactLinks";

/** Compact public navigation with a clear low-friction demo action. */
export function LandingHeader({ authEnabled }: { authEnabled: boolean }) {
  return (
    <header className="a2e-public-header fixed inset-x-0 top-0 z-40">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold text-ink" aria-label="A2E Flow home">
          <svg width="23" height="23" viewBox="0 0 64 64" aria-hidden>
            <rect width="64" height="64" rx="14" fill="#171b24" />
            <rect x="12" y="14" width="18" height="14" rx="4" fill="#8b5cf6" />
            <rect x="34" y="36" width="18" height="14" rx="4" fill="#34d399" />
            <path d="M30 21 C40 21 24 43 34 43" stroke="#8b5cf6" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </svg>
          A2E Flow
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-5 text-[11px] text-mute md:flex">
          <a href="#tutorial" className="transition hover:text-ink">Workflow tour</a>
          <a href="#demo" className="transition hover:text-ink">Demo</a>
          <a href="#templates" className="transition hover:text-ink">Workflows</a>
          <Link href="/models" className="transition hover:text-ink">Models</Link>
          <Link href="/pricing" className="inline-flex items-center gap-1.5 transition hover:text-ink"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Live rates</Link>
        </nav>

        <div className="flex-1" />
        {authEnabled && <Link href="/login" className="hidden text-[10px] font-medium text-mute transition hover:text-ink sm:block">Sign in</Link>}
        <Link href="/demo" className="rounded-lg bg-accent px-3.5 py-2 text-[10px] font-semibold text-white shadow-[0_6px_24px_-6px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 sm:px-4 sm:text-[11px]">Try the demo <span aria-hidden>→</span></Link>
        <ContactLinks className="hidden items-center whitespace-nowrap text-[11px] xl:flex" />
      </div>
    </header>
  );
}
