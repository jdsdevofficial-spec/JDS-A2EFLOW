"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { ContactLinks } from "../ContactLinks";

/** Compact public navigation with a clear low-friction demo action. */
export function LandingHeader({ authEnabled }: { authEnabled: boolean }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("");
  const headerRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeMobileNav = () => setMobileOpen(false);

  useEffect(() => {
    const syncHash = () => setActiveSection(window.location.hash.slice(1));
    syncHash();
    window.addEventListener("hashchange", syncHash);
    const sections = ["tutorial", "demo", "drive-showcases", "templates"]
      .map((id) => document.getElementById(id))
      .filter((section): section is HTMLElement => !!section);
    if (typeof IntersectionObserver === "undefined" || sections.length === 0) {
      return () => window.removeEventListener("hashchange", syncHash);
    }
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible) setActiveSection((visible.target as HTMLElement).id);
    }, { rootMargin: "-18% 0px -68% 0px", threshold: 0 });
    sections.forEach((section) => observer.observe(section));
    return () => {
      window.removeEventListener("hashchange", syncHash);
      observer.disconnect();
    };
  }, []);

  const sectionLink = (id: string, label: string) => (
    <a
      href={`#${id}`}
      aria-current={activeSection === id ? "location" : undefined}
      onClick={() => setActiveSection(id)}
      className={`transition hover:text-ink ${activeSection === id ? "font-semibold text-ink after:ml-1 after:inline-block after:h-1 after:w-1 after:rounded-full after:bg-accent after:align-middle" : ""}`}
    >{label}</a>
  );

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMobileOpen(false);
      menuButtonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setMobileOpen(false);
    };
    const onResize = () => {
      if (window.innerWidth >= 768) setMobileOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
    };
  }, [mobileOpen]);

  return (
    <header ref={headerRef} className="a2e-public-header fixed inset-x-0 top-0 z-40">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold text-ink" aria-label="A2E Flow home" onClick={closeMobileNav}>
          <svg width="23" height="23" viewBox="0 0 64 64" aria-hidden>
            <rect width="64" height="64" rx="14" fill="#171b24" />
            <rect x="12" y="14" width="18" height="14" rx="4" fill="#8b5cf6" />
            <rect x="34" y="36" width="18" height="14" rx="4" fill="#34d399" />
            <path d="M30 21 C40 21 24 43 34 43" stroke="#8b5cf6" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          </svg>
          A2EFlow
        </Link>

        <nav aria-label="Main navigation" className="hidden items-center gap-5 text-[11px] text-mute md:flex">
          {sectionLink("tutorial", "Workflow tour")}
          {sectionLink("demo", "Demo")}
          {sectionLink("drive-showcases", "Showcases")}
          {sectionLink("templates", "Workflows")}
          <Link href="/models" className="transition hover:text-ink">Models</Link>
          <Link href="/pricing" className="inline-flex items-center gap-1.5 transition hover:text-ink"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Live rates</Link>
        </nav>

        <div className="flex-1" />
        {authEnabled && <Link href="/login" className="hidden text-[10px] font-medium text-mute transition hover:text-ink sm:block">Sign in</Link>}
        <Link href="/demo" className="rounded-lg bg-accent px-3.5 py-2 text-[10px] font-semibold text-white shadow-[0_6px_24px_-6px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 sm:px-4 sm:text-[11px]" onClick={closeMobileNav}>Try the demo <span aria-hidden>→</span></Link>
        <button
          ref={menuButtonRef}
          type="button"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-panel/80 text-ink transition hover:border-accent/40 hover:bg-panel2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:hidden"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-controls="a2e-mobile-navigation"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((open) => !open)}
        >
          {mobileOpen ? <X size={17} aria-hidden="true" /> : <Menu size={17} aria-hidden="true" />}
        </button>
        <ContactLinks className="hidden items-center whitespace-nowrap text-[11px] xl:flex" />
      </div>

      {mobileOpen && (
        <nav id="a2e-mobile-navigation" aria-label="Mobile navigation" className="absolute inset-x-3 top-[calc(100%+0.5rem)] z-50 rounded-xl border border-line bg-panel p-2 shadow-2xl md:hidden">
          {[ ["tutorial", "Workflow tour"], ["demo", "Demo"], ["drive-showcases", "Showcases"], ["templates", "Workflows"] ].map(([id, label]) => (
            <a key={id} href={`#${id}`} aria-current={activeSection === id ? "location" : undefined} onClick={() => { setActiveSection(id); closeMobileNav(); }} className={`block rounded-lg px-3 py-2.5 text-sm transition hover:bg-panel2 ${activeSection === id ? "bg-panel2 font-semibold text-ink" : "text-ink"}`}>{label}</a>
          ))}
          <Link href="/models" onClick={closeMobileNav} className="block rounded-lg px-3 py-2.5 text-sm text-ink transition hover:bg-panel2">Models</Link>
          <Link href="/pricing" onClick={closeMobileNav} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-ink transition hover:bg-panel2"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Live rates</Link>
          {authEnabled && <Link href="/login" onClick={closeMobileNav} className="mt-1 block rounded-lg border-t border-line px-3 py-3 text-sm font-semibold text-accent transition hover:bg-panel2">Sign in</Link>}
        </nav>
      )}
    </header>
  );
}
