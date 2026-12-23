"use client";

import { useEffect, useRef, useState } from "react";
import { Gauge, LifeBuoy, Link2, LogIn, LogOut, User } from "lucide-react";
import Link from "next/link";
import { browserSupabaseConfigured, createClient } from "../lib/supabase/client";
import { wipeLocalWorkspace } from "../lib/api";
import { IconBtn } from "./ui";

/** Account menu shared by the authenticated canvas and public demo. */
export function AccountMenu() {
  const authEnabled = browserSupabaseConfigured();
  const [email, setEmail] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!authEnabled) return;
    let alive = true;
    const supabase = createClient();
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!alive) return;
      const signedInEmail = data.user?.email ?? null;
      setEmail(signedInEmail);
      if (!signedInEmail) { setIsOwner(false); return; }
      try {
        const response = await fetch("/api/owner/access", { cache: "no-store" });
        const result = await response.json();
        if (alive) setIsOwner(response.ok && result.allowed === true);
      } catch { if (alive) setIsOwner(false); }
    }).catch(() => { if (alive) { setEmail(null); setIsOwner(false); } });
    return () => { alive = false; };
  }, [authEnabled]);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      document.getElementById("account-menu-trigger")?.focus();
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  async function signOut() {
    if (browserSupabaseConfigured()) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    wipeLocalWorkspace();
    window.location.href = "/";
  }

  return (
    <div ref={ref} className="relative">
      <IconBtn id="account-menu-trigger" onClick={() => setOpen((v) => !v)} title={email ?? "Account and sync"} aria-label="Account and sync" aria-expanded={open} aria-controls={open ? "account-sync-menu" : undefined}>
        <User size={15} />
      </IconBtn>
      {open && (
        <div id="account-sync-menu" aria-label="Account and sync options" className="a2e-pop absolute right-0 top-9 z-50 w-56 rounded-lg border border-line bg-panel p-1 shadow-xl">
          <div className="border-b border-line px-2 py-2">
            <div className="text-[10px] uppercase tracking-wide text-mute">{email ? "Signed in as" : authEnabled ? "Canvas access" : "Local mode"}</div>
            <div className="truncate text-xs">{email ?? (authEnabled ? "Sign in for account sync" : "No account required")}</div>
            <div className="mt-1 text-[10px] text-mute">
              {email ? "Account connected" : authEnabled ? "Canvas autosaves here; sign in to sync" : "Canvas autosaves in this browser"}
            </div>
          </div>
          {email && <Link href="/campaigns/seo" onClick={() => setOpen(false)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition hover:bg-panel2"><Link2 size={13} /> SEO backlink campaign</Link>}
          <a href="/support" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition hover:bg-panel2">
            <LifeBuoy size={13} /> Help &amp; support
          </a>
          {isOwner && <Link href="/admin" onClick={() => setOpen(false)} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition hover:bg-panel2"><Gauge size={13} /> Owner dashboard</Link>}
          {email ? (
            <button onClick={signOut} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition hover:bg-panel2">
              <LogOut size={13} /> Sign out
            </button>
          ) : authEnabled ? (
            <Link href="/login" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition hover:bg-panel2">
              <LogIn size={13} /> Sign in to open canvas
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}
