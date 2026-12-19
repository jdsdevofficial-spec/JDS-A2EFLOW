"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleHelp, LogIn, LogOut, Mail, Save, ShieldCheck, UserRound } from "lucide-react";
import { browserSupabaseConfigured, createClient } from "@/lib/supabase/client";
import { wipeLocalWorkspace } from "@/lib/api";
import { Btn, Modal } from "@/components/ui";

export const PROFILE_NAME_STORAGE_KEY = "a2e-flow:profile-name";

export function ProfileSettingsModal({
  name,
  email,
  onClose,
  onSaveName,
}: {
  name: string;
  email: string | null;
  onClose: () => void;
  onSaveName: (name: string) => void;
}) {
  const [draft, setDraft] = useState(name);
  const [message, setMessage] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const authEnabled = browserSupabaseConfigured();

  const saveName = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextName = draft.trim().replace(/\s+/g, " ");
    if (!nextName) {
      setMessage("Enter a display name before saving.");
      return;
    }
    try {
      localStorage.setItem(PROFILE_NAME_STORAGE_KEY, nextName);
    } catch {
      setMessage("Your browser could not save this preference. Check its storage settings and try again.");
      return;
    }
    onSaveName(nextName);
    setDraft(nextName);
    setMessage("Display name saved on this device.");
  };

  const signOut = async () => {
    setSigningOut(true);
    setSignOutError("");
    try {
      if (authEnabled) {
        const supabase = createClient();
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      }
      wipeLocalWorkspace();
      window.location.assign("/");
    } catch (error) {
      setSigningOut(false);
      setSignOutError(error instanceof Error ? error.message : "Could not sign out. Please try again.");
    }
  };

  return (
    <Modal title="Profile settings" width={560} onClose={onClose}>
      <div className="space-y-5 p-4 sm:p-6">
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-panel2/55 p-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-400 to-fuchsia-600 text-lg font-semibold text-white shadow-[0_10px_30px_-12px_rgba(139,92,246,.8)]">{name.trim().charAt(0).toUpperCase() || "C"}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{name}</p>
            <p className="mt-0.5 text-[10px] text-mute">{email ? "Connected account" : "Local workspace"}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/20 bg-ok-soft px-2.5 py-1.5 text-[9px] font-semibold text-ok"><ShieldCheck size={12} />Private</span>
        </div>

        <form onSubmit={saveName} className="space-y-4">
          <div>
            <label htmlFor="profile-display-name" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[.12em] text-mute">Display name</label>
            <input
              id="profile-display-name"
              autoComplete="nickname"
              maxLength={40}
              value={draft}
              onChange={(event) => { setDraft(event.target.value); setMessage(""); }}
              className="a2e-field !h-10 !px-3 text-xs"
              placeholder="How should we address you?"
            />
            <p className="mt-1.5 text-[10px] leading-4 text-mute">Used in your dashboard greeting. This preference is saved in this browser only.</p>
          </div>
          <div>
            <label htmlFor="profile-email" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[.12em] text-mute">Account email</label>
            <div className="relative">
              <Mail size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
              <input id="profile-email" value={email ?? "No account connected"} readOnly className="a2e-field !h-10 !bg-panel2/50 !pl-9 text-xs text-mute" />
            </div>
            <p className="mt-1.5 text-[10px] leading-4 text-mute">Email is managed by your sign-in provider and can’t be changed here.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p aria-live="polite" className={`min-h-4 text-[10px] ${message.startsWith("Display name saved") ? "text-ok" : "text-mute"}`}>{message}</p>
            <Btn type="submit" variant="primary"><Save size={13} /> Save profile</Btn>
          </div>
        </form>

        <div className="rounded-xl border border-info/15 bg-info-soft/40 p-3.5">
          <div className="flex items-start gap-2.5">
            <ShieldCheck size={15} className="mt-0.5 shrink-0 text-info" />
            <div>
              <p className="text-[11px] font-semibold text-ink">Your creative workspace stays yours</p>
              <p className="mt-1 text-[10px] leading-[1.65] text-mute">API credentials stay in this browser. Sign out clears this browser’s local workflow and API-key data; provider usage is billed separately.</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <Link href="/support" onClick={onClose} className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-[11px] font-medium text-mute transition hover:bg-panel2 hover:text-ink"><CircleHelp size={14} /> Help &amp; support</Link>
          {email ? (
            <Btn type="button" variant="danger" disabled={signingOut} onClick={signOut}><LogOut size={13} />{signingOut ? "Signing out…" : "Sign out"}</Btn>
          ) : authEnabled ? (
            <Link href="/login" onClick={onClose} className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-[10px] font-semibold text-ink transition hover:bg-panel2"><LogIn size={13} /> Sign in</Link>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[10px] text-mute"><UserRound size={13} /> No sign-in required</span>
          )}
        </div>
        {signOutError && <p role="alert" className="-mt-3 text-right text-[10px] text-danger">{signOutError}</p>}
      </div>
    </Modal>
  );
}
