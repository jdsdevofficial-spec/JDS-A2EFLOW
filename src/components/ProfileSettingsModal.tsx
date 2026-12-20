"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, CheckCircle2, CircleHelp, Eye, EyeOff, KeyRound, Loader2, LogIn, LogOut, Mail, Save, ShieldCheck, UserRound, XCircle } from "lucide-react";
import { browserSupabaseConfigured, createClient } from "@/lib/supabase/client";
import { A2E_BASE, acknowledgeApiHost, apiGatewayLabel, DEFAULT_BASE, isTrustedHost, keyStorageMode, parseHost, readStoredKey, testKey, wipeLocalWorkspace } from "@/lib/api";
import { useStore } from "@/lib/store";
import { Btn, Modal, cx } from "@/components/ui";

export const PROFILE_NAME_STORAGE_KEY = "a2e-flow:profile-name";

function ProfileApiAccess() {
  const S = useStore.getState;
  const currentBase = useStore((state) => state.baseUrl);
  const [baseUrl, setBaseUrl] = useState(currentBase);
  const [token, setToken] = useState(() => readStoredKey(currentBase));
  const [remember, setRemember] = useState(() => keyStorageMode(currentBase) !== "session");
  const [showToken, setShowToken] = useState(false);
  const [trustCustomHost, setTrustCustomHost] = useState(false);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "ok" | "error"; message?: string }>({ kind: "idle" });
  const gatewayLabel = apiGatewayLabel(baseUrl);
  const host = parseHost(baseUrl);
  const blocked = !host || (gatewayLabel === "Custom API" && !isTrustedHost(baseUrl) && !trustCustomHost);

  useEffect(() => {
    setBaseUrl(currentBase);
    setToken(readStoredKey(currentBase));
    setRemember(keyStorageMode(currentBase) !== "session");
    setTrustCustomHost(false);
    setStatus({ kind: "idle" });
  }, [currentBase]);

  const chooseBase = (nextBase: string) => {
    if (nextBase === "custom") {
      const existingCustom = apiGatewayLabel(baseUrl) === "Custom API" ? baseUrl : "";
      setBaseUrl(existingCustom);
      setToken(existingCustom ? readStoredKey(existingCustom) : "");
      setRemember(existingCustom ? keyStorageMode(existingCustom) !== "session" : true);
    } else {
      setBaseUrl(nextBase);
      setToken(readStoredKey(nextBase));
      setRemember(keyStorageMode(nextBase) !== "session");
    }
    setTrustCustomHost(false);
    setStatus({ kind: "idle" });
  };

  const changeCustomBase = (nextBase: string) => {
    const oldOrigin = parseHost(baseUrl) ? new URL(baseUrl).origin : null;
    const nextOrigin = parseHost(nextBase) ? new URL(nextBase).origin : null;
    setBaseUrl(nextBase);
    if (nextOrigin && nextOrigin !== oldOrigin) {
      setToken(readStoredKey(nextBase));
      setRemember(keyStorageMode(nextBase) !== "session");
    }
    setTrustCustomHost(false);
    setStatus({ kind: "idle" });
  };

  const saveToken = () => {
    if (!token.trim() || blocked) return false;
    if (gatewayLabel === "Custom API" && !isTrustedHost(baseUrl) && !acknowledgeApiHost(baseUrl)) {
      setStatus({ kind: "error", message: "Could not save host approval in browser storage." });
      return false;
    }
    if (!S().setApi(token, baseUrl, remember)) {
      setStatus({ kind: "error", message: "Finish or stop active runs before changing API credentials." });
      return false;
    }
    setStatus({ kind: "ok", message: `${gatewayLabel} token saved ${remember ? "on this device" : "for this session"}.` });
    return true;
  };

  const testToken = async () => {
    if (!saveToken()) return;
    setStatus({ kind: "busy", message: "Testing API token…" });
    try {
      await testKey();
      setStatus({ kind: "ok", message: "Connected — API token is valid." });
    } catch (error) {
      setStatus({ kind: "error", message: error instanceof Error ? error.message : "Could not verify this token." });
    }
  };

  return <section aria-labelledby="profile-api-heading" className="space-y-3 rounded-2xl border border-line bg-panel2/40 p-4">
    <div className="flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-accent/20 bg-accent/10 text-accent"><KeyRound size={16} /></span><div><h3 id="profile-api-heading" className="text-xs font-semibold text-ink">API access</h3><p className="mt-0.5 text-[10px] leading-relaxed text-mute">Add the token used for generation. It stays in this browser and is sent directly to the selected API.</p></div></div>
    <label className="block text-[10px] font-medium text-mute">API host<select aria-label="API host" value={gatewayLabel === "Custom API" ? "custom" : baseUrl} onChange={(event) => chooseBase(event.target.value)} className="a2e-field mt-1 !h-9 text-xs"><option value={DEFAULT_BASE}>Cheap.dev</option><option value={A2E_BASE}>A2E.ai API</option><option value="custom">Custom API host…</option></select></label>
    {gatewayLabel === "Custom API" && <div><label className="block text-[10px] font-medium text-mute">API base URL<input aria-label="Custom API base URL" type="url" inputMode="url" autoComplete="url" placeholder="https://api.example.com" value={baseUrl} onChange={(event) => changeCustomBase(event.target.value)} className="a2e-field mt-1 font-mono text-xs" /></label><p className="mt-1 text-[9px] leading-relaxed text-mute">The host must support the same API endpoints and request format as Cheap.dev/A2E.</p></div>}
    {gatewayLabel === "Custom API" && !host && <p className="text-[9px] text-red-300">Enter a valid absolute API URL.</p>}
    {gatewayLabel === "Custom API" && host && <p className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2 text-[9px] leading-relaxed text-amber-200">This token will be sent to <span className="font-mono">{host}</span>. Only continue if you trust this host.{!isTrustedHost(baseUrl) && <label className="mt-1.5 flex items-start gap-2"><input type="checkbox" checked={trustCustomHost} onChange={(event) => setTrustCustomHost(event.target.checked)} className="mt-0.5" /><span>I trust this API host with my token.</span></label>}</p>}
    <div><label htmlFor="profile-api-token" className="mb-1 block text-[10px] font-medium text-mute">API token</label><div className="relative"><input id="profile-api-token" aria-label="API token" type={showToken ? "text" : "password"} autoComplete="off" spellCheck={false} placeholder="Paste your API token" value={token} onChange={(event) => { setToken(event.target.value); setStatus({ kind: "idle" }); }} className="a2e-field !h-10 !pr-10 font-mono text-xs" /><button type="button" aria-label={showToken ? "Hide API token" : "Show API token"} aria-pressed={showToken} onClick={() => setShowToken((value) => !value)} className="a2e-icon-btn absolute right-2 top-1/2 -translate-y-1/2 text-mute hover:text-ink">{showToken ? <EyeOff size={15} /> : <Eye size={15} />}</button></div>{gatewayLabel === "Cheap.dev" && <a href="https://cheap.dev/account/token" target="_blank" rel="noreferrer" className="mt-1 inline-block text-[9px] text-mute underline hover:text-ink">Get a Cheap.dev token</a>}</div>
    <label className="flex items-center gap-2 text-[10px] text-mute"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="accent-violet-500" />Remember on this device</label>
    {status.kind !== "idle" && <div role={status.kind === "error" ? "alert" : "status"} className={cx("flex items-start gap-2 rounded-lg border p-2 text-[10px]", status.kind === "ok" && "border-emerald-500/25 bg-emerald-500/5 text-emerald-300", status.kind === "error" && "border-red-500/25 bg-red-500/5 text-red-300", status.kind === "busy" && "border-line text-mute")}>{status.kind === "busy" ? <Loader2 size={13} className="animate-spin" /> : status.kind === "ok" ? <CheckCircle2 size={13} /> : status.kind === "error" ? <XCircle size={13} /> : null}<span>{status.message}</span></div>}
    <div className="flex flex-wrap justify-end gap-2">{baseUrl === currentBase && keyStorageMode(baseUrl) && <Btn type="button" variant="danger" disabled={status.kind === "busy"} onClick={() => { if (S().setApi("", baseUrl, remember)) { setToken(""); setStatus({ kind: "ok", message: "API token removed from this browser." }); } else setStatus({ kind: "error", message: "Finish or stop active runs before removing this token." }); }}>Forget token</Btn>}<Btn type="button" variant="subtle" disabled={!token.trim() || blocked || status.kind === "busy"} onClick={() => void testToken()}>{status.kind === "busy" ? "Testing…" : "Test"}</Btn><Btn type="button" variant="primary" disabled={!token.trim() || blocked || status.kind === "busy"} onClick={saveToken}><Check size={13} /> Save token</Btn></div>
    {gatewayLabel === "A2E.ai" && <p className="text-[9px] leading-relaxed text-mute">A2E API access requires an eligible A2E plan. Usage is billed by the selected provider.</p>}
  </section>;
}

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
  const [nameError, setNameError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const authEnabled = browserSupabaseConfigured();

  const saveName = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextName = draft.trim().replace(/\s+/g, " ");
    if (!nextName) {
      setNameError(true);
      setMessage("");
      return;
    }
    setNameError(false);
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

        <ProfileApiAccess />

        <form onSubmit={saveName} className="space-y-4">
          <div>
            <label htmlFor="profile-display-name" className="mb-1.5 block text-[10px] font-semibold uppercase tracking-[.12em] text-mute">Display name</label>
            <input
              id="profile-display-name"
              autoComplete="nickname"
              maxLength={40}
              value={draft}
              onChange={(event) => { setDraft(event.target.value); setMessage(""); setNameError(false); }}
              aria-invalid={nameError || undefined}
              aria-describedby={nameError ? "profile-display-name-error" : "profile-display-name-help"}
              className="a2e-field !h-10 !px-3 text-xs"
              placeholder="How should we address you?"
            />
            <p id="profile-display-name-help" className="mt-1.5 text-[10px] leading-4 text-mute">Used in your dashboard greeting. This preference is saved in this browser only.</p>
            {nameError && <p id="profile-display-name-error" role="alert" className="mt-1 text-[10px] text-danger">Enter a display name before saving.</p>}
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
