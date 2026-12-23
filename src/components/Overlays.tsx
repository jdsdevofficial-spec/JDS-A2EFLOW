import { useEffect, useMemo, useRef, useState } from "react";
import { useReactFlow } from "@xyflow/react";
import { AlertTriangle, Check, CheckCircle2, Eye, EyeOff, ExternalLink, FileDown, FolderOpen, History, Info, KeyRound, ListOrdered, Loader2, Save, Search, Sparkles, Trash2, X, XCircle } from "lucide-react";
import { KIND_COLORS, library, retryCloudSync, saveStatus, subworkflowLibrary, subscribeSaveStatus, useStore } from "../lib/store";
import { resetSize, resetWorkflow } from "../lib/reset";
import { acknowledgeApiHost, A2E_BASE, apiGatewayLabel, auth, DEFAULT_BASE, isCheapDevBaseUrl, keyStorageMode, POOLED_API_TOKEN, readStoredKey, testKey, isTrustedHost, parseHost } from "../lib/api";
import { TEMPLATES } from "../lib/templates";
import { ALL_ITEMS } from "./Sidebar";
import { MODELS } from "../lib/registry";
import { useAddNode } from "./Canvas";
import { Btn, EmptyState, IconBtn, Modal, cx, Kbd } from "./ui";
import { createDryRunPlan } from "../lib/dryRun";
import { viability } from "../lib/dormant";
import { diffRunSnapshots, snapshotDeltaCount } from "../lib/runSnapshots";
import { getDef } from "../lib/registry";
import { exactModelName } from "../lib/modelName";
import { formatUsd } from "../lib/usdPricing";
import { ResultView } from "./MediaView";
import { deleteKeyProfile, exportKeyProfilesJson, importKeyProfilesJson, replaceKeyProfiles, saveKeyProfile, type ApiKeyProfile } from "../lib/keyProfiles";
import { useKeyProfiles } from "./useKeyProfiles";
import { decryptKeyVault, encryptKeyVault } from "../lib/keyVaultCrypto";
import { pullCredentialVault, pushCredentialVault, syncEnabled } from "../lib/sync";
import { motionDuration } from "../lib/motion";

/* ───────── API key ───────── */
export function ApiKeyModal() {
  const S = useStore.getState;
  const base = useStore((s) => s.baseUrl);
  const [key, setKey] = useState(() => readStoredKey());
  const [url, setUrl] = useState(base);
  const [show, setShow] = useState(false);
  const [ackForeign, setAckForeign] = useState(false);
  // Temporary storage = session-only: the key survives a refresh in this tab
  // but never touches localStorage and is gone when the browser session ends.
  const [persist, setPersist] = useState(() => keyStorageMode(base) !== "session");
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "err"; msg?: string }>({ kind: "idle" });
  const profiles = useKeyProfiles();
  const [profileId, setProfileId] = useState("");
  const [profileName, setProfileName] = useState("");
  const [profileUrl, setProfileUrl] = useState(DEFAULT_BASE);
  const [profileKey, setProfileKey] = useState("");
  const [profileUsdPerCredit, setProfileUsdPerCredit] = useState("");
  const [profileSessionOnly, setProfileSessionOnly] = useState(false);
  const [profileAck, setProfileAck] = useState(false);
  const profileImportRef = useRef<HTMLInputElement>(null);
  const [profileFileMessage, setProfileFileMessage] = useState("");
  const [vaultPassphrase, setVaultPassphrase] = useState("");
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultMessage, setVaultMessage] = useState("");
  const [redeemCode, setRedeemCode] = useState("");
  const [redeemGrant, setRedeemGrant] = useState<{ gateway: "cheapdev" | "a2e"; unit: "usd" | "credits"; budget: number; remaining: number; apiSlot: string } | null>(null);
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemMessage, setRedeemMessage] = useState("");
  useEffect(() => {
    let alive = true;
    void fetch("/api/redeem", { cache: "no-store" }).then(async (response) => {
      const payload = await response.json();
      if (alive && response.ok) setRedeemGrant(payload.grant ?? null);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const activateRedeemGrant = (grant: NonNullable<typeof redeemGrant>) => {
    if (auth.apiKey && auth.apiKey !== POOLED_API_TOKEN) {
      try {
        saveKeyProfile({ name: `${apiGatewayLabel(auth.baseUrl)} personal key`, baseUrl: auth.baseUrl, apiKey: auth.apiKey, storage: keyStorageMode(auth.baseUrl) === "session" ? "session" : "device" });
      } catch {
        setRedeemMessage("Your existing API key could not be backed up as a named profile. Save it securely before switching.");
        return;
      }
    }
    const nextUrl = grant.gateway === "a2e" ? A2E_BASE : DEFAULT_BASE;
    if (!S().setApi(POOLED_API_TOKEN, nextUrl, true)) {
      setRedeemMessage("Stop or finish active tasks before switching to this redeem balance.");
      return;
    }
    setKey(POOLED_API_TOKEN); setUrl(nextUrl); setPersist(true);
    setRedeemMessage(`Congratulations! Your code has been redeemed. Your balance is ${grant.remaining.toLocaleString()} / ${grant.budget.toLocaleString()} ${grant.unit === "usd" ? "USD" : "credits"}.`);
    window.dispatchEvent(new CustomEvent("redeem-balance-updated", { detail: grant }));
    setState({ kind: "idle" });
  };
  const redeem = async () => {
    setRedeemBusy(true); setRedeemMessage("");
    try {
      const response = await fetch("/api/redeem", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: redeemCode }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not redeem that code.");
      const grant = payload.grant;
      setRedeemGrant(grant);
      setRedeemCode("");
      activateRedeemGrant(grant);
    } catch (error: any) { setRedeemMessage(error?.message ?? "Could not redeem that code."); }
    finally { setRedeemBusy(false); }
  };
  // The selected API host is read-only except for the host dropdown.
  const validUrl = parseHost(url) !== null;
  const needsAck = validUrl && !isTrustedHost(url);
  const blocked = !validUrl || (needsAck && !ackForeign);
  const save = () => {
    if (blocked) return false;
    if (needsAck && !acknowledgeApiHost(url)) {
      setState({ kind: "err", msg: "Could not save this host approval in browser storage." });
      return false;
    }
    if (!S().setApi(key, url, persist)) {
      setState({ kind: "err", msg: "Stop or finish active tasks before changing API credentials or gateway." });
      return false;
    }
    return key.trim().length > 0;
  };
  const test = async () => {
    if (blocked || !save()) return;
    setState({ kind: "busy" });
    try {
      await testKey();
      setState({ kind: "ok", msg: "Connected — your key is valid." });
    } catch (e: any) {
      setState({ kind: "err", msg: e.message });
    }
  };
  const gatewayLabel = apiGatewayLabel(url);
  const selectBase = (nextUrl: string) => {
    if (nextUrl === "custom") {
      const existingCustom = apiGatewayLabel(url) === "Custom API" ? url : "";
      setUrl(existingCustom);
      setKey(existingCustom ? readStoredKey(existingCustom) : "");
      setPersist(existingCustom ? keyStorageMode(existingCustom) !== "session" : true);
    } else {
      setUrl(nextUrl);
      setKey(readStoredKey(nextUrl));
      setPersist(keyStorageMode(nextUrl) !== "session");
    }
    setAckForeign(false);
    setState({ kind: "idle" });
  };
  const changeCustomUrl = (nextUrl: string) => {
    const previousOrigin = parseHost(url) ? new URL(url).origin : null;
    const nextOrigin = parseHost(nextUrl) ? new URL(nextUrl).origin : null;
    setUrl(nextUrl);
    if (nextOrigin && nextOrigin !== previousOrigin) {
      setKey(readStoredKey(nextUrl));
      setPersist(keyStorageMode(nextUrl) !== "session");
    }
    setAckForeign(false);
    setState({ kind: "idle" });
  };
  const exportProfiles = () => {
    if (!profiles.some((profile) => profile.storage === "device")) return;
    if (!window.confirm("This JSON backup contains API keys in plaintext. Anyone who gets the file can use those keys. Export it only to a private location.")) return;
    const blob = new Blob([exportKeyProfilesJson()], { type: "application/json" });
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = "a2e-flow-api-key-profiles.json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
    setProfileFileMessage("Device-saved profiles exported. Keep the plaintext JSON file private.");
  };
  const importProfiles = async (file?: File) => {
    if (!file) return;
    try {
      const count = importKeyProfilesJson(await file.text());
      setProfileFileMessage(`Imported ${count} device-saved profile${count === 1 ? "" : "s"}. Matching IDs were updated; custom API hosts still require separate trust approval.`);
    } catch (error: any) {
      setProfileFileMessage(error.message ?? "Could not import that API key backup.");
    } finally {
      if (profileImportRef.current) profileImportRef.current.value = "";
    }
  };
  return (
    <Modal title={key === POOLED_API_TOKEN ? "Redeem access" : `${gatewayLabel} API token`} onClose={() => S().set({ modal: null })} width={420}>
      <div className="space-y-3 p-4">
        <section className="rounded-lg border border-accent/25 bg-accent/5 p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Redeem access code</div>
          {redeemGrant ? <div className="mt-2 flex flex-wrap items-center gap-2">
            <p className="min-w-0 flex-1 text-[10px] leading-relaxed text-mute">{redeemGrant.unit === "usd" ? `${redeemGrant.remaining.toFixed(2)} / ${redeemGrant.budget.toFixed(2)} remaining` : `${redeemGrant.remaining.toLocaleString()} / ${redeemGrant.budget.toLocaleString()} credits remaining`}</p>
            {key !== POOLED_API_TOKEN && <Btn variant="subtle" size="sm" onClick={() => activateRedeemGrant(redeemGrant)}>Use redeem balance</Btn>}
          </div> : <form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); void redeem(); }}>
            <input aria-label="Redeem access code" autoComplete="off" spellCheck={false} className="a2e-field min-w-0 flex-1 font-mono uppercase" placeholder="FLOW-XXXX-XXXX-XXXX-XXXX" value={redeemCode} onChange={(event) => setRedeemCode(event.target.value.toUpperCase())} />
            <Btn variant="subtle" size="sm" type="submit" disabled={redeemBusy || !redeemCode.trim()}>{redeemBusy ? <Loader2 size={12} className="animate-spin" /> : <KeyRound size={12} />} Redeem</Btn>
          </form>}
          {redeemMessage && <p role="status" className={cx("mt-2 text-[10px] leading-relaxed", redeemMessage.startsWith("Congratulations!") ? "text-emerald-300" : "text-mute")}>{redeemMessage}</p>}
          <p className="mt-2 text-[9px] leading-relaxed text-mute">Your redeem balance is applied automatically to eligible requests.</p>
        </section>
        {key === POOLED_API_TOKEN ? <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-[11px] text-emerald-200">Congratulations! Your redeem code is active. Your balance is shown in the top bar.</div> : <>
        <label className="block text-[10px] font-semibold uppercase tracking-wider text-mute">API host
          <select aria-label="API host" value={gatewayLabel === "Custom API" ? "custom" : url} onChange={(event) => selectBase(event.target.value)} disabled={key === POOLED_API_TOKEN} className="a2e-field mt-1 !h-9 text-xs disabled:opacity-60">
            <option value={DEFAULT_BASE}>Cheap.dev · default</option>
            <option value={A2E_BASE}>A2E.ai API</option>
            <option value="custom">Custom API host…</option>
          </select>
        </label>
        {gatewayLabel === "Custom API" && <div><label className="block text-[10px] font-medium text-mute">API base URL<input aria-label="Custom API base URL" type="url" inputMode="url" autoComplete="url" placeholder="https://api.example.com" value={url} onChange={(event) => changeCustomUrl(event.target.value)} className="a2e-field mt-1 font-mono text-xs" /></label><p className="mt-1 text-[9px] leading-relaxed text-mute">The host must support the same API endpoints and request format as Cheap.dev/A2E.</p></div>}
        {gatewayLabel === "Custom API" && !validUrl && <p className="text-[10px] text-red-300">Enter a valid absolute API URL.</p>}
        {needsAck && <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-2 text-[10px] leading-relaxed text-amber-200"><p>This token will be sent to <span className="font-mono">{parseHost(url)}</span>. Only continue if you trust this host.</p><label className="mt-1.5 flex items-start gap-2 text-mute"><input type="checkbox" checked={ackForeign} onChange={(event) => setAckForeign(event.target.checked)} /><span>I understand and trust this API host.</span></label></div>}
        <p className="text-[11px] leading-relaxed text-mute">
          {gatewayLabel === "Cheap.dev" ? <>Use your <a href="https://cheap.dev/account/token" target="_blank" rel="noreferrer" className="text-ink underline">Cheap.dev token</a>. Usage is billed by Cheap.dev.</> : gatewayLabel === "A2E.ai" ? <>Use your A2E.ai token. API access requires an eligible Pro or Ultra plan.</> : <>Use a token issued for your custom API host. Check the host under advanced settings.</>} Your token stays in this browser and is sent directly to the selected API.
        </p>
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-mute">API token</div>
          <div className="relative">
            <input autoFocus aria-label="API token" autoComplete="off" type={show ? "text" : "password"} className="a2e-field !h-10 !pr-10 font-mono" placeholder="Paste your API token" value={key} onChange={(e) => { setKey(e.target.value); setState({ kind: "idle" }); }} onKeyDown={(e) => e.key === "Enter" && void test()} spellCheck={false} />
            <button type="button" aria-label={show ? "Hide API token" : "Show API token"} aria-pressed={show} className="a2e-icon-btn absolute right-2 top-1/2 -translate-y-1/2 text-mute hover:text-ink" onClick={() => setShow(!show)}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          </div>
          <label className="mt-2 flex items-center gap-2 text-[10px] text-mute"><input type="checkbox" className="accent-accent" checked={persist} onChange={(e) => setPersist(e.target.checked)} /><span>Remember on this device</span></label>
        </div>
        {state.kind !== "idle" && (
          <div className={cx("flex items-start gap-2 rounded-lg border p-2.5 text-xs", state.kind === "ok" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-300", state.kind === "err" && "border-red-500/30 bg-red-500/10 text-red-300", state.kind === "busy" && "border-line text-mute")}>
            {state.kind === "busy" ? <Loader2 size={14} className="animate-spin" /> : state.kind === "ok" ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
            {state.kind === "busy" ? "Checking key…" : state.msg}
          </div>
        )}
        <div className="flex items-center gap-2">
          {gatewayLabel !== "Custom API" && <a href={gatewayLabel === "Cheap.dev" ? "https://cheap.dev/model" : "https://a2e.ai/"} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-mute hover:text-ink">{gatewayLabel} {gatewayLabel === "A2E.ai" ? "site" : "API docs"} <ExternalLink size={11} /></a>}
          <span className="flex-1" />
          {keyStorageMode(url) && (
            <Btn
              variant="danger"
              title={`Forget the stored ${gatewayLabel} token on this browser — it is removed from persistent and session storage for this API host`}
              onClick={() => { if (S().setApi("", url)) { setKey(""); setPersist(true); setState({ kind: "idle" }); S().toast(`${gatewayLabel} API token forgotten on this browser`, "ok"); } else setState({ kind: "err", msg: "Stop or finish active tasks before forgetting the active API token." }); }}
            >
              Forget key
            </Btn>
          )}
          <Btn variant="subtle" onClick={() => void test()} disabled={!key.trim() || blocked}>Test</Btn>
          <Btn variant="primary" onClick={() => { if (save()) { S().set({ modal: null }); S().toast(`${gatewayLabel} token saved`, "ok"); } }} disabled={!key.trim() || blocked}><Check size={13} /> Save</Btn>
        </div>
        </>}
        <details className="rounded-lg border border-line bg-field px-3 py-2">
          <summary className="cursor-pointer text-[10px] font-semibold text-mute">Named API key profiles</summary>
          <div className="mt-3">
        <section className="space-y-2 border-t border-line pt-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Named API key profiles</div>
            <p className="mt-1 text-[10px] leading-relaxed text-mute">Keep multiple keys and assign one to each model node in its Inspector. Plaintext keys stay in this browser and are never included in workflow exports or regular cloud saves. You can back up device-saved profiles as a local JSON file, or opt into an encrypted account backup below.</p>
          </div>
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[10px] leading-relaxed text-amber-100">
            JSON exports contain API keys in plaintext. Store the file securely and delete it when no longer needed. Session-only profiles are not exported; imported profiles are saved on this device.
          </div>
          <div className="flex flex-wrap gap-2">
            <input ref={profileImportRef} className="hidden" type="file" accept=".json,application/json" aria-label="Import API key profiles JSON" onChange={(event) => void importProfiles(event.target.files?.[0])} />
            <Btn variant="subtle" size="sm" onClick={exportProfiles} disabled={!profiles.some((profile) => profile.storage === "device")}><FileDown size={12} /> Export local JSON</Btn>
            <Btn variant="subtle" size="sm" onClick={() => profileImportRef.current?.click()}><FolderOpen size={12} /> Import JSON</Btn>
          </div>
          {profileFileMessage && <p role="status" className="text-[10px] leading-relaxed text-mute">{profileFileMessage}</p>}
          {profiles.length > 0 && (
            <div className="space-y-1">
              {profiles.map((profile) => (
                <div key={profile.id} className="flex items-center gap-2 rounded-lg border border-line bg-field px-2.5 py-2">
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setProfileId(profile.id); setProfileName(profile.name); setProfileUrl(profile.baseUrl); setProfileKey(profile.apiKey); setProfileUsdPerCredit(profile.usdPerCredit == null ? "" : String(profile.usdPerCredit)); setProfileSessionOnly(profile.storage === "session"); setProfileAck(false); }}>
                    <span className="block truncate text-[11px] font-semibold text-ink">{profile.name}</span>
                    <span className="block truncate text-[9px] text-mute">{apiGatewayLabel(profile.baseUrl)} · {profile.storage === "session" ? "this session" : "saved on device"}{profile.usdPerCredit ? ` · $${profile.usdPerCredit}/credit` : ""}</span>
                  </button>
                  <button type="button" aria-label={`Delete ${profile.name}`} title="Delete profile" className="rounded p-1 text-mute hover:text-red-300" onClick={() => { deleteKeyProfile(profile.id); if (profileId === profile.id) { setProfileId(""); setProfileName(""); setProfileKey(""); setProfileUsdPerCredit(""); } }}><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <input className="a2e-field" aria-label="Profile name" placeholder="Profile name (e.g. Production)" value={profileName} onChange={(e) => setProfileName(e.target.value)} />
            <input className="a2e-field font-mono" type="url" aria-label="Profile API base URL" placeholder="https://api.example.com" value={profileUrl} onChange={(e) => { setProfileUrl(e.target.value); setProfileId(""); setProfileAck(false); }} />
          </div>
          <div className="flex gap-2 text-[9px] text-mute"><button type="button" className="underline hover:text-ink" onClick={() => { setProfileUrl(DEFAULT_BASE); setProfileAck(false); }}>Use Cheap.dev</button><button type="button" className="underline hover:text-ink" onClick={() => { setProfileUrl(A2E_BASE); setProfileAck(false); }}>Use A2E.ai</button></div>
          <input className="a2e-field font-mono" type="password" aria-label="API key for this profile" placeholder="API key for this profile" value={profileKey} onChange={(e) => setProfileKey(e.target.value)} spellCheck={false} />
          <label className="block space-y-1 text-[10px] text-mute">
            <span>Optional USD value per provider credit</span>
            <input className="a2e-field font-mono" type="number" min="0" step="any" inputMode="decimal" placeholder="e.g. 0.01 USD per credit" value={profileUsdPerCredit} onChange={(e) => setProfileUsdPerCredit(e.target.value)} aria-label="USD per credit for this profile" />
            <span className="block leading-snug">Use your plan or credit-pack cost ÷ credits purchased. This is your own approximate conversion, not an A2E quote; leave blank to show credits only.</span>
          </label>
          <label className="flex items-start gap-2 text-[10px] leading-snug text-mute"><input type="checkbox" className="mt-0.5" checked={!profileSessionOnly} onChange={(e) => setProfileSessionOnly(!e.target.checked)} /><span>Remember this profile on this device. Uncheck to keep it only until the browser session closes.</span></label>
          {!isTrustedHost(profileUrl) && <label className="flex items-start gap-2 text-[10px] leading-snug text-amber-300"><input type="checkbox" className="mt-0.5" checked={profileAck} onChange={(e) => setProfileAck(e.target.checked)} /><span>I trust this custom host with the profile&apos;s API key.</span></label>}
          <div className="flex justify-end gap-2">
            {profileId && <Btn variant="subtle" onClick={() => { setProfileId(""); setProfileName(""); setProfileKey(""); setProfileUsdPerCredit(""); setProfileUrl(DEFAULT_BASE); }}>New profile</Btn>}
            <Btn variant="primary" disabled={!profileName.trim() || !profileKey.trim() || !parseHost(profileUrl) || (profileUsdPerCredit.trim() !== "" && (!Number.isFinite(Number(profileUsdPerCredit)) || Number(profileUsdPerCredit) <= 0)) || (!isTrustedHost(profileUrl) && !profileAck)} onClick={() => {
              if (!isTrustedHost(profileUrl) && !acknowledgeApiHost(profileUrl)) return;
              try {
                saveKeyProfile({ id: profileId || undefined, name: profileName, baseUrl: profileUrl, apiKey: profileKey, usdPerCredit: profileUsdPerCredit.trim() ? Number(profileUsdPerCredit) : undefined, storage: profileSessionOnly ? "session" : "device" });
                setState({ kind: "ok", msg: "API key profile saved. Assign it to a model node in the Inspector." });
                setProfileId(""); setProfileName(""); setProfileKey(""); setProfileUsdPerCredit("");
              } catch (e: any) { setState({ kind: "err", msg: e.message }); }
            }}><Check size={13} /> Save profile</Btn>
          </div>
        </section>
          </div>
        </details>
        <details className="rounded-lg border border-line bg-field px-3 py-2">
          <summary className="cursor-pointer text-[10px] font-semibold text-mute">Encrypted account backup</summary>
          <div className="mt-3 space-y-4">
        <section className="space-y-2 border-t border-line pt-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Optional encrypted account backup</div>
            <p className="mt-1 text-[10px] leading-relaxed text-mute">Back up device-saved profiles to your signed-in account. Keys are encrypted in this browser with your own passphrase before upload; the database stores ciphertext only. Temporary session profiles are excluded. If you lose the passphrase, the backup cannot be recovered.</p>
          </div>
          <input className="a2e-field" type="password" autoComplete="new-password" placeholder="Vault passphrase (12+ characters)" value={vaultPassphrase} onChange={(e) => setVaultPassphrase(e.target.value)} />
          <div className="flex gap-2">
            <Btn variant="subtle" className="flex-1" disabled={vaultBusy || vaultPassphrase.length < 12 || !syncEnabled()} onClick={async () => {
              setVaultBusy(true); setVaultMessage("");
              try {
                const encrypted = await encryptKeyVault(profiles.filter((profile) => profile.storage === "device"), vaultPassphrase);
                const ok = await pushCredentialVault(encrypted);
                setVaultMessage(ok ? "Encrypted key vault saved to your account database." : "Could not save the vault. Sign in and ensure the credential_vault table is installed from supabase/schema.sql.");
              } catch (error: any) { setVaultMessage(error.message ?? "Could not encrypt the key vault."); }
              finally { setVaultBusy(false); }
            }}>{vaultBusy ? "Working…" : "Save encrypted backup"}</Btn>
            <Btn variant="subtle" className="flex-1" disabled={vaultBusy || vaultPassphrase.length < 12 || !syncEnabled()} onClick={async () => {
              setVaultBusy(true); setVaultMessage("");
              try {
                const encrypted = await pullCredentialVault();
                if (!encrypted) throw new Error("No encrypted backup was found. Sign in and check the credential_vault table setup.");
                const restored = await decryptKeyVault(encrypted, vaultPassphrase);
                const merged = new Map<string, Omit<ApiKeyProfile, "storage">>(profiles.filter((profile) => profile.storage === "device").map(({ id, name, baseUrl, apiKey, usdPerCredit }) => [id, { id, name, baseUrl, apiKey, usdPerCredit }]));
                restored.forEach((profile) => merged.set(profile.id, profile));
                replaceKeyProfiles([...merged.values()], "device");
                setVaultMessage(`Unlocked ${restored.length} profile${restored.length === 1 ? "" : "s"} from the encrypted account backup.`);
              } catch (error: any) { setVaultMessage(error.message ?? "Could not restore the key vault."); }
              finally { setVaultBusy(false); }
            }}>{vaultBusy ? "Working…" : "Unlock & restore"}</Btn>
          </div>
          {vaultMessage && <p role="status" className="text-[10px] leading-relaxed text-mute">{vaultMessage}</p>}
        </section>
          </div>
        </details>
      </div>
    </Modal>
  );
}

import { estimateModelUsd } from "../lib/modelSwitch";

/* ───────── Templates ───────── */
export function TemplatesModal() {
  const S = useStore.getState;
  const rf = useReactFlow();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const catalogEntries = useMemo(() => TEMPLATES.map((t) => {
    const wf = t.build();
    let estUsd = 0;
    let pricedCount = 0;
    let modelCount = 0;
    for (const n of wf.nodes) {
      if (n.type !== "model") continue;
      modelCount++;
      const def = getDef(n.data.modelId);
      const est = def && isCheapDevBaseUrl(auth.baseUrl) ? estimateModelUsd(def, n.data.params ?? {}) : null;
      if (est) { estUsd += est.totalUsd; pricedCount++; }
    }
    return { t, category: t.category ?? "Multi-model", estUsd: pricedCount > 0 ? estUsd : null, complete: modelCount > 0 && pricedCount === modelCount, modelCount };
  }), []);
  const categories = useMemo(() => ["All", ...new Set(catalogEntries.map((e) => e.category))], [catalogEntries]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogEntries.filter(({ t, category: cat }) => {
      if (category !== "All" && cat !== category) return false;
      if (!q) return true;
      return [t.name, t.desc, cat, ...t.tags].some((s) => s.toLowerCase().includes(q));
    });
  }, [catalogEntries, category, query]);

  return (
    <Modal title={`Start from a template (${TEMPLATES.length})`} onClose={() => S().set({ modal: null })} width={780}>
      <div className="space-y-3 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="a2e-field !h-8 min-w-[200px] flex-1 text-xs"
            placeholder="Search short drama, UGC ad, motion comic, Wan, Seedance…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="flex flex-wrap gap-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={cx("rounded-full border px-2.5 py-1 text-[10px] font-medium transition", category === cat ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink")}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
        <div className="grid max-h-[60vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
          {!filtered.length ? (
            <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center sm:col-span-2">
              <p className="text-sm font-medium text-ink">No templates match those filters.</p>
              <p className="mt-1 text-xs text-mute">Try another search, or show the full template catalog again.</p>
              <Btn
                type="button"
                size="sm"
                variant="subtle"
                className="mt-3"
                onClick={() => { setQuery(""); setCategory("All"); }}
              >
                Clear search &amp; filters
              </Btn>
            </div>
          ) : filtered.map(({ t, category: cat, estUsd, complete, modelCount }) => (
            <button
              key={t.id}
              onClick={() => {
                if (S().nodes.length && !confirm("Replace the current canvas with this template?")) return;
                if (!S().load(t.build())) return;
                S().set({ modal: null });
                setTimeout(() => rf.fitView({ padding: 0.15, duration: motionDuration(500) }), 80);
              }}
              className="group rounded-xl border border-line bg-panel2 p-4 text-left transition hover:border-accent"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm font-semibold">{t.name}</div>
                {modelCount > 0 && estUsd != null && (
                  <span className="shrink-0 rounded-full border border-ok/35 bg-ok-soft px-2 py-0.5 font-mono text-[9px] font-medium text-ok" title={complete ? "Live USD estimate from Cheap.dev catalog" : "Partial live estimate (some nodes require duration/input probing)"}>
                    {complete ? `≈ ${formatUsd(estUsd)}` : `~${formatUsd(estUsd)}+`}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-mute">{cat}</div>
              <p className="mt-1 text-xs text-mute">{t.desc}</p>
              <div className="mt-3 flex flex-wrap gap-1">{t.tags.map((x) => <span key={x} className="rounded-full bg-accent/15 px-2 py-0.5 text-[10px] font-medium text-accent">{x}</span>)}</div>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/* ───────── Save a reusable selected subgraph ───────── */
export function SaveSubworkflowModal() {
  const S = useStore.getState;
  const nodes = useStore((s) => s.nodes);
  const [name, setName] = useState("");
  const selected = useMemo(() => nodes.filter((node) => node.selected), [nodes]);
  return (
    <Modal title="Save reusable subworkflow" onClose={() => S().set({ modal: null })} width={480}>
      <div className="space-y-3 p-4">
        <p className="text-xs leading-relaxed text-mute">Save {selected.length} selected node{selected.length === 1 ? "" : "s"} and the wires between them. Connections crossing the selection boundary are omitted so the fragment can be inserted safely into another workflow.</p>
        <input autoFocus className="a2e-field" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Character reference setup" onKeyDown={(event) => { if (event.key === "Enter" && S().saveSelectedSubworkflow(name)) S().set({ modal: null }); }} />
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <Btn variant="subtle" onClick={() => S().set({ modal: null })}>Cancel</Btn>
          <Btn variant="primary" disabled={!name.trim() || !selected.length} onClick={() => { if (S().saveSelectedSubworkflow(name)) S().set({ modal: null }); }}><Save size={13} /> Save subworkflow</Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ───────── Workflow library ───────── */
export function LibraryModal() {
  const S = useStore.getState;
  const rf = useReactFlow();
  const [list, setList] = useState(() => library.list());
  const [subflows, setSubflows] = useState(() => subworkflowLibrary.list());
  const [, bump] = useState(0);
  const name = useStore((s) => s.name);
  // Fresh from the account database on every open — saves made on another
  // browser or host show up without a reload — and subscribe to the mirror
  // status so the header/copy claim "your account" only when that is true.
  useEffect(() => {
    void library.hydrate().then(setList);
    return subscribeSaveStatus(() => bump((x) => x + 1));
  }, []);
  const st = saveStatus();
  const inAccount = st.cloud === "saved";
  return (
    <Modal title={inAccount ? "Workflow library (your account)" : "Workflow library (this browser)"} onClose={() => S().set({ modal: null })} width={560}>
      <div className="space-y-4 p-5">
        {!st.ok && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
            <AlertTriangle size={13} className="mt-px shrink-0" />
            <span>{st.message}</span>
          </div>
        )}
        {st.cloud === "failed" && (
          <div className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn-soft px-3 py-2 text-[11px] text-warn">
            <AlertTriangle size={13} className="mt-px shrink-0" />
            <span className="min-w-0 flex-1 break-words">{st.cloudMessage}</span>
            <Btn variant="subtle" size="sm" onClick={() => retryCloudSync()}>Retry sync</Btn>
          </div>
        )}
        <Btn variant="primary" className="w-full" onClick={() => { library.save(S().exportWf()); setList(library.list()); S().toast(`Saved “${name}”`, "ok"); }}><Save size={13} /> Save current as “{name}”</Btn>
        {/* Named saves go to the account database (Supabase `workflows`) and are
            cached in this browser so the library still works offline. The file
            export is the portable copy that needs no account. */}
        <p className="text-[10px] leading-relaxed text-mute">
          {inAccount ? (
            <>Saved workflows live in <span className="font-medium text-ink">your account’s database</span> — open them on any browser or host. They are cached in this browser too, so the library keeps working offline.{" "}<span className="font-medium text-ink">Exporting a file</span> (top bar, download icon) makes a portable copy.</>
          ) : (
            <>Work is saved automatically in this browser. Named saves are kept here until you <span className="font-medium text-ink">sign in (or reconnect)</span> — then they move to your account’s database and open on any browser or host.{" "}<span className="font-medium text-ink">Exporting a file</span> (top bar, download icon) is the backup that needs no account.</>
          )}
        </p>
        <div className="space-y-1.5">
          {Object.values(list).length === 0 && <EmptyState title="No saved workflows yet" description="Save a workflow from the canvas to keep a copy in this library." className="border-0 bg-transparent py-8" />}
          {Object.values(list).map((wf) => (
            <div key={wf.name} className="flex items-center gap-2 rounded-lg border border-line bg-panel2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold">{wf.name}</div>
                <div className="text-[10px] text-mute">{wf.nodes.length} nodes · {wf.edges.length} connections</div>
              </div>
              <Btn variant="subtle" size="sm" onClick={() => { if (!S().load(wf)) return; S().set({ modal: null }); setTimeout(() => rf.fitView({ padding: 0.15, duration: motionDuration(500) }), 80); }}>Open</Btn>
              <IconBtn onClick={() => { library.remove(wf.name); setList(library.list()); }} aria-label={`Delete workflow ${wf.name}`}><Trash2 size={13} /></IconBtn>
            </div>
          ))}
        </div>
        <section className="space-y-2 border-t border-line pt-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-mute">Reusable subworkflows · this browser</div>
          <p className="text-[10px] leading-relaxed text-mute">Subworkflows save selected nodes and their internal wires as an insertable graph fragment. External boundary wires are intentionally omitted; connect the inserted fragment to this canvas as needed.</p>
          {Object.values(subflows).length === 0 && <div className="py-3 text-center text-xs text-mute">Select nodes and save them as a subworkflow from the Inspector.</div>}
          {Object.values(subflows).map((wf) => (
            <div key={wf.name} className="flex items-center gap-2 rounded-lg border border-line bg-panel2 px-3 py-2">
              <div className="min-w-0 flex-1"><div className="truncate text-xs font-semibold">{wf.name}</div><div className="text-[10px] text-mute">{wf.nodes.length} nodes · {wf.edges.length} internal wires</div></div>
              <Btn variant="subtle" size="sm" onClick={() => { S().insertSubworkflow(wf); S().set({ modal: null }); }}>Insert</Btn>
              <IconBtn title={`Delete ${wf.name}`} onClick={() => { subworkflowLibrary.remove(wf.name); setSubflows(subworkflowLibrary.list()); }}><Trash2 size={13} /></IconBtn>
            </div>
          ))}
        </section>
      </div>
    </Modal>
  );
}

/* ───────── Read-only graph execution plan ───────── */
export function WorkflowPlanModal() {
  const S = useStore.getState;
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const runtime = useStore((s) => s.runtime);
  const plan = useMemo(() => {
    const viable = viability(nodes, edges, runtime);
    return createDryRunPlan(nodes, edges, runtime, (id) => viable.get(id) ?? { ok: true });
  }, [nodes, edges, runtime]);
  const modelName = (id: string) => plan.steps.find((step) => step.id === id)?.label ?? nodes.find((node) => node.id === id)?.data.title ?? "Upstream model";
  const copyPlan = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(plan, null, 2));
      S().toast("Dry-run plan copied as JSON", "ok");
    } catch {
      S().toast("Could not copy the plan — check clipboard permissions.", "err");
    }
  };
  /**
   * Select every step this run would touch (ready + cached — blocked steps are
   * not on the path), so the execution path is visible on the canvas instead of
   * only as a list. The modal closes so the selection is what you're looking at.
   */
  const highlightPath = () => {
    const ids = new Set(plan.steps.filter((s) => s.state !== "blocked").map((s) => s.id));
    useStore.setState((state) => ({ nodes: state.nodes.map((n) => ({ ...n, selected: ids.has(n.id) })) }));
    S().set({ modal: null });
    S().toast(`Execution path highlighted — ${ids.size} node${ids.size !== 1 ? "s" : ""} selected`, "ok");
  };
  return (
    <Modal title="Workflow dry-run plan" onClose={() => S().set({ modal: null })} width={760}>
      <div className="space-y-3 p-4">
        <p className="text-xs leading-relaxed text-mute">Read-only execution preview. No requests are sent and no usage is billed. Estimates use matched live USD catalog prices and billing units only. Steps are ordered upstream-first.</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[{ label: "Requests", value: plan.ready }, { label: "Reuse", value: plan.reuse }, { label: "Blocked", value: plan.blocked }, { label: "Estimate (USD)", value: plan.estimatedCost == null ? (plan.unpriced ? `${plan.unpriced} unpriced` : "—") : `≈ ${formatUsd(plan.estimatedCost)}` }].map(({ label, value }) => (
            <div key={String(label)} className="rounded-lg border border-line bg-panel2 px-2.5 py-2">
              <div className="text-[9px] font-semibold uppercase tracking-wider text-mute">{label}</div>
              <div className="mt-0.5 text-sm font-semibold text-ink">{value}</div>
            </div>
          ))}
        </div>
        {plan.cycle && <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-2 text-[11px] text-red-300">A dependency cycle was found. The canvas normally prevents cycles; inspect imported workflow connections.</div>}
        {!plan.steps.length ? (
          <div className="rounded-lg border border-dashed border-line py-8 text-center text-xs text-mute">Add a model node to build an execution plan.</div>
        ) : (
          <div className="max-h-[52vh] space-y-1 overflow-y-auto pr-1">
            {plan.steps.map((step) => (
              <div key={step.id} className="rounded-lg border border-line bg-panel2/60 p-2.5">
                <div className="flex items-start gap-2">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-field font-mono text-[10px] text-mute">{step.index}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs font-semibold text-ink">{step.label}</span>
                      <span className="text-[10px] text-mute">{step.model}</span>
                    </div>
                    {step.dependencies.length > 0 && <div className="mt-1 text-[10px] text-mute">After: {step.dependencies.map(modelName).join(" · ")}</div>}
                    {step.reason && <div className="mt-1 text-[10px] text-amber-300">Blocked: {step.reason}</div>}
                    {step.staleUpstream && <div className="mt-1 text-[10px] text-amber-300">Upstream re-runs — this result is kept and will be stale until you re-run it too.</div>}
                  </div>
                  <span
                    className={cx("shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold uppercase", step.state === "ready" && "border-sky-500/30 bg-sky-500/10 text-sky-300", step.state === "reuse" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-300", step.state === "blocked" && "border-amber-500/30 bg-amber-500/10 text-amber-300")}
                  >
                    {/* The three states a person actually asks about: is it new, is it cached, is it a retry? */}
                    {step.state === "ready" ? (step.prior === "retry" ? "retry" : "new") : step.state === "reuse" ? (step.staleUpstream ? "kept · stale" : "cached") : "blocked"}
                  </span>
                  <button className="shrink-0 text-[10px] text-mute underline hover:text-ink" onClick={() => {
                    useStore.setState((state) => ({ nodes: state.nodes.map((node) => ({ ...node, selected: node.id === step.id })) }));
                    if (window.innerWidth < 860) S().set({ sidebar: false });
                    S().setPanel({ open: true, tab: "inspect" });
                    S().set({ modal: null });
                  }}>Inspect</button>
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
          <Btn variant="subtle" onClick={highlightPath}><Eye size={13} /> Highlight path</Btn>
          <Btn variant="subtle" onClick={() => void copyPlan()}><ListOrdered size={13} /> Copy plan JSON</Btn>
          <Btn onClick={() => S().set({ modal: null })}>Close</Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ───────── Durable run snapshots and graph diffs ───────── */
export function WorkflowRunsModal() {
  const S = useStore.getState;
  const snapshots = useStore((s) => s.runSnapshots);
  const [expanded, setExpanded] = useState<string | null>(null);
  const ordered = useMemo(() => [...snapshots].sort((a, b) => b.startedAt - a.startedAt), [snapshots]);
  const label = (id: string, run: (typeof ordered)[number]) => {
    const node = run.graph.nodes.find((candidate) => candidate.id === id);
    return node?.data.title || node?.data.modelId || node?.type || id;
  };
  return (
    <Modal title="Run history · snapshots & diffs" onClose={() => S().set({ modal: null })} width={760}>
      <div className="space-y-3 p-4">
        <p className="text-xs leading-relaxed text-mute">Each execution records the graph definition used and its per-node outcomes. Consecutive snapshots are diffed by node configuration and connections. The latest 20 are kept with the workflow.</p>
        {!ordered.length ? (
          <EmptyState title="No runs recorded yet" description="Start a model run to create the first snapshot." className="rounded-lg py-8" />
        ) : (
          <div className="max-h-[58vh] space-y-2 overflow-y-auto pr-1">
            {ordered.map((run, index) => {
              const older = ordered[index + 1];
              const diff = older ? diffRunSnapshots(older, run) : null;
              const changes = diff ? snapshotDeltaCount(diff) : 0;
              const outcomes = Object.values(run.outcomes ?? {});
              const assets = outcomes.reduce((count, outcome) => count + outcome.assetIds.length, 0);
              return (
                <article key={run.id} className="rounded-xl border border-line bg-panel2/50 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <History size={14} className="text-mute" />
                    <strong className="text-xs">{new Date(run.startedAt).toLocaleString()}</strong>
                    <span className={cx("rounded-full border px-1.5 py-0.5 text-[9px] uppercase", run.status === "done" && "border-emerald-500/30 text-emerald-300", run.status === "partial" && "border-amber-500/30 text-amber-300", (run.status === "error" || run.status === "interrupted") && "border-red-500/30 text-red-300", run.status === "running" && "border-sky-500/30 text-sky-300")}>{run.status}</span>
                    <span className="text-[10px] text-mute">{run.scope} · {run.nodeIds.length} model nodes · {run.graph.nodes.length} graph nodes</span>
                    <span className="ml-auto text-[10px] text-mute">{assets} lineage-linked assets</span>
                  </div>
                  <div className="mt-1 text-[10px] text-mute">{run.nodeIds.map((id) => {
                    const outcome = run.outcomes?.[id];
                    const partial = outcome?.failedOutputs?.length ? ` (${outcome.failedOutputs.length} of ${outcome.totalOutputs ?? "?"} task outputs failed)` : "";
                    return `${label(id, run)}: ${outcome?.status ?? "pending"}${outcome?.error ? ` (${outcome.error})` : ""}${partial}`;
                  }).join(" · ")}</div>
                  {older && diff && (
                    <div className="mt-2 border-t border-line pt-2">
                      <button className="text-[10px] text-sky-300 underline" onClick={() => setExpanded((value) => value === run.id ? null : run.id)}>
                        {expanded === run.id ? "Hide" : "Show"} diff from previous snapshot · {changes} change{changes === 1 ? "" : "s"}
                      </button>
                      {expanded === run.id && (
                        <div className="mt-1 grid gap-1 text-[10px] text-mute sm:grid-cols-2">
                          <div>Added nodes: {diff.addedNodes.length ? diff.addedNodes.map((id) => label(id, run)).join(", ") : "none"}</div>
                          <div>Removed nodes: {diff.removedNodes.length ? diff.removedNodes.map((id) => label(id, older)).join(", ") : "none"}</div>
                          <div>Changed nodes: {diff.changedNodes.length ? diff.changedNodes.map((id) => label(id, run)).join(", ") : "none"}</div>
                          <div>Connections: +{diff.addedEdges.length} / −{diff.removedEdges.length}</div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
        <div className="flex justify-end border-t border-line pt-3"><Btn onClick={() => S().set({ modal: null })}>Close</Btn></div>
      </div>
    </Modal>
  );
}

/* ───────── Side-by-side model comparison ───────── */
export function CompareModelsModal() {
  const S = useStore.getState;
  const allNodes = useStore((s) => s.nodes);
  const models = useMemo(() => allNodes.filter((node) => node.selected && node.type === "model"), [allNodes]);
  const runtime = useStore((s) => s.runtime);
  return (
    <Modal title="Compare model fan-out" onClose={() => S().set({ modal: null })} width={Math.min(1040, Math.max(520, models.length * 330))}>
      <div className="space-y-3 p-4">
        <p className="text-xs leading-relaxed text-mute">Compare the selected model nodes and their current outputs. Each column keeps its own model settings, status, cost, and lineage; no requests are started from this view.</p>
        {models.length < 2 ? (
          <EmptyState title="Select at least two model nodes" description="Then choose Compare results in the Inspector." className="rounded-lg py-8" />
        ) : (
          <div className="grid max-h-[65vh] gap-2 overflow-auto" style={{ gridTemplateColumns: `repeat(${Math.min(models.length, 3)}, minmax(0, 1fr))` }}>
            {models.map((node) => {
              const def = getDef(node.data.modelId);
              const result = runtime[node.id];
              const name = node.data.title || (def ? exactModelName(def, node.data.params ?? {}) : node.data.modelId);
              const color = node.data.color || (def ? KIND_COLORS[def.kind] : "#8b5cf6");
              return (
                <article key={node.id} className="min-w-0 rounded-xl border border-line bg-panel2/50 p-2.5">
                  <div className="border-b border-line pb-2">
                    <div className="truncate text-xs font-semibold" title={name}>{name}</div>
                    <div className="mt-0.5 text-[10px] text-mute">{def ? exactModelName(def, node.data.params ?? {}) : "Unavailable model"}</div>
                    <div className="mt-1 flex flex-wrap gap-x-2 text-[9px] text-mute"><span>{result?.status ?? "not run"}</span>{typeof result?.quote === "number" && <span>≈ {formatUsd(result.quote)}</span>}{result?.finishedAt && <span>{new Date(result.finishedAt).toLocaleTimeString()}</span>}</div>
                  </div>
                  <div className="min-h-24 py-2">
                    {result?.results?.length ? <ResultView results={result.results} color={color} compact /> : <EmptyState title="No output yet" description="Run this model to see its generated media." className="border-0 bg-transparent py-6" />}
                  </div>
                  {result?.results?.some((asset) => asset.lineage) && (
                    <details className="border-t border-line pt-2 text-[9px] text-mute">
                      <summary className="cursor-pointer">Asset lineage</summary>
                      <div className="mt-1 space-y-1">{result.results.filter((asset) => asset.lineage).map((asset) => <div key={asset.assetId} className="break-all">{asset.assetId} ← {asset.lineage!.parentAssetIds.length ? asset.lineage!.parentAssetIds.join(", ") : "no linked upstream asset"}</div>)}</div>
                    </details>
                  )}
                </article>
              );
            })}
          </div>
        )}
        <div className="flex justify-end border-t border-line pt-3"><Btn onClick={() => S().set({ modal: null })}>Close</Btn></div>
      </div>
    </Modal>
  );
}

/* ───────── Quick add (Ctrl+K / double-click) ───────── */
export function QuickAdd() {
  const S = useStore.getState;
  const pos = useStore((s) => s.quickPos);
  const addNode = useAddNode();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return ALL_ITEMS.filter((x) => !t || x.search.toLowerCase().includes(t)).slice(0, 60);
  }, [q]);
  useEffect(() => setI(0), [q]);
  useEffect(() => { ref.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" }); }, [i]);
  const pick = (n: number) => {
    const it = list[n];
    if (!it) return;
    addNode(it.spec, pos ? { x: pos.x - 150, y: pos.y - 24 } : undefined);
    S().set({ modal: null });
  };
  return (
    <Modal title="Add a node" onClose={() => S().set({ modal: null })} width={520}>
      <div className="border-b border-line">
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" aria-hidden="true" />
          <input
            autoFocus
            aria-label="Search nodes to add"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={list.length > 0}
            aria-controls="quick-add-options"
            aria-activedescendant={list[i] ? `quick-add-option-${i}` : undefined}
            className="h-12 w-full bg-transparent pl-11 pr-4 text-sm outline-none placeholder:text-mute"
            placeholder="Try a model, “kling”, “upscale”…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(list.length - 1, x + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              else if (e.key === "Enter") pick(i);
            }}
          />
        </div>
      </div>
      <div ref={ref} id="quick-add-options" className="max-h-[48vh] overflow-y-auto p-1.5">
        {list.length ? (
          <div role="listbox" aria-label="Matching nodes">
            {list.map((it, n) => (
              <button key={it.key} id={`quick-add-option-${n}`} role="option" aria-selected={n === i} type="button" data-i={n} onMouseEnter={() => setI(n)} onClick={() => pick(n)} className={cx("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left", n === i && "bg-panel2")}>
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ background: `${it.color}24`, color: it.color }}>{it.icon}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium">{it.label}{it.badge && <span className="rounded-full px-1.5 text-[9px] font-semibold" style={{ background: `${it.color}22`, color: it.color }}>{it.badge}</span>}</div>
                  <div className="truncate text-[11px] text-mute">{it.desc}</div>
                </div>
                {n === i && <span aria-hidden="true" className="text-[10px] text-mute">↵</span>}
              </button>
            ))}
          </div>
        ) : (
          <EmptyState title="No matching nodes" description="Try a model name, media type, or utility." className="rounded-lg border-0 bg-transparent py-8" />
        )}
      </div>
    </Modal>
  );
}

/* ───────── Lightbox ───────── */
export function Lightbox() {
  const v = useStore((s) => s.viewer);
  if (!v) return null;
  const close = () => useStore.getState().set({ viewer: null });
  return (
    <Modal title={`${v.type === "image" ? "Image" : "Video"} preview`} onClose={close} width={1600}>
      <div className="flex min-h-[12rem] items-center justify-center bg-black/90 p-2 sm:min-h-[16rem]">
        {/*
          `max-h-full` resolves against a grid/flex track, which is how a 9:16 clip ended up
          taller than the window. These viewport-relative limits keep portrait media and its
          controls in view on small and landscape screens.
        */}
        {v.type === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- dynamic preview media: arbitrary remote/blob URLs with runtime sizing, not LCP candidates
          <img
            src={v.url}
            alt="Enlarged image preview"
            className="max-h-[calc(100dvh-7rem)] max-w-[calc(100vw-3rem)] rounded-lg object-contain shadow-2xl sm:max-h-[calc(100dvh-9rem)] sm:max-w-[calc(100vw-7rem)]"
          />
        ) : (
          <video
            src={v.url}
            aria-label="Video preview"
            controls
            autoPlay
            className="max-h-[calc(100dvh-7rem)] max-w-[calc(100vw-3rem)] rounded-lg sm:max-h-[calc(100dvh-9rem)] sm:max-w-[calc(100vw-7rem)]"
          />
        )}
      </div>
    </Modal>
  );
}

/* ───────── Toasts ───────── */
export function Toasts() {
  const t = useStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed bottom-16 left-1/2 z-[130] flex -translate-x-1/2 flex-col items-center gap-2" aria-relevant="additions text">
      {t.map((x) => (
        <div key={x.id} role={x.kind === "err" ? "alert" : "status"} aria-atomic="true" data-kind={x.kind} className="a2e-pop a2e-toast pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border px-3.5 py-2 text-xs shadow-2xl backdrop-blur">
          {x.kind === "ok" ? <CheckCircle2 size={14} aria-hidden="true" /> : x.kind === "err" ? <XCircle size={14} aria-hidden="true" /> : <Info size={14} aria-hidden="true" />}
          <span className="min-w-0 flex-1 break-words">{x.msg}</span>
          <button type="button" aria-label={`Dismiss notification: ${x.msg}`} className="ml-1 grid h-7 w-7 shrink-0 place-items-center rounded-md opacity-75 transition hover:bg-black/10 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current" onClick={() => useStore.setState((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== x.id) }))}><X size={13} aria-hidden="true" /></button>
        </div>
      ))}
    </div>
  );
}

const SHORTCUTS: [string, string[]][] = [
  ["Add a node", ["Ctrl", "K"]],
  ["Run selected nodes", ["Ctrl", "Enter"]],
  ["Copy · paste · duplicate", ["Ctrl", "C / V / D"]],
  ["Undo · redo", ["Ctrl", "Z / Y"]],
  ["Select all", ["Ctrl", "A"]],
  ["Pan the canvas", ["drag", "empty space"]],
  ["Select · then move", ["click object, then drag"]],
  ["Hand tool · select tool", ["H / V"]],
  ["Fit graph to view", ["F"]],
  ["Delete selection", ["Del"]],
  ["Multi-select", ["Shift / Ctrl", "click"]],
  ["Open this list", ["?"]],
];

/* ───────── Reset ───────── */
/**
 * Clearing media is destructive and there is no server-side copy of a result, so it asks first — and
 * it names exactly what goes and what stays, because the interesting part of this action is the
 * part it does *not* touch: the graph.
 */
export function ResetModal() {
  const S = useStore.getState;
  const size = resetSize();
  return (
    <Modal title="Reset workflow" onClose={() => S().set({ modal: null })} width={520}>
      <div className="space-y-4 p-5">
        <p className="text-xs leading-relaxed text-mute">
          Clears everything this workflow <b className="text-ink">holds</b> and everything it
          <b className="text-ink"> produced</b>. The graph itself is left alone, so you can run it again
          with new prompts without rewiring anything.
        </p>
        <div className="grid gap-2 text-xs sm:grid-cols-2">
          <div className="rounded-lg border border-red-500/25 bg-red-500/5 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-red-300"><Trash2 size={12} /> Removed</div>
            <ul className="space-y-1 text-mute">
              <li>Prompt and parser text</li>
              <li>Every image, video and audio</li>
              <li>Pasted URLs in input ports</li>
              <li>Results and run statuses</li>
            </ul>
          </div>
          <div className="rounded-lg border border-line bg-panel2/60 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-emerald-300"><Check size={12} /> Kept</div>
            <ul className="space-y-1 text-mute">
              <li>Every connection</li>
              <li>Model choice and all settings</li>
              <li>Positions, sizes, colours</li>
              <li>Notes and group frames</li>
            </ul>
          </div>
        </div>
        <p className="text-[11px] text-mute">
          {size
            ? <>This will clear <b className="text-ink">{size}</b> item{size > 1 ? "s" : ""}. Undo (Ctrl Z) brings back the prompts, files and links; a <b className="text-ink">result</b> comes back only by running that node again, since there is no copy of it here.</>
            : "Nothing to clear right now — there are no prompts, files or results."}
        </p>
        <div className="flex items-center gap-2">
          <span className="flex-1" />
          <Btn variant="subtle" onClick={() => S().set({ modal: null })}>Cancel</Btn>
          <Btn variant="danger" disabled={!size} onClick={() => { resetWorkflow(); S().set({ modal: null }); }}>
            <Trash2 size={13} /> Reset workflow
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

export function ShortcutsModal() {
  const S = useStore.getState;
  return (
    <Modal title="Keyboard shortcuts" onClose={() => S().set({ modal: null })} width={440}>
      <div className="p-4">
        <div className="space-y-1">
          {SHORTCUTS.map(([what, keys]) => (
            <div key={what} className="flex items-center justify-between rounded-md px-1.5 py-1.5 text-xs">
              <span className="text-mute">{what}</span>
              <span className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 border-t border-line pt-3 text-[11px] leading-relaxed text-mute">
          Every estimate, cost and request preview is computed locally before anything is sent — press
          <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd> to search the {MODELS.length} models in the current registry; model access varies by API gateway.
        </p>
        <button
          type="button"
          onClick={() => useStore.getState().set({ modal: "tutorial" })}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-md border border-line bg-field px-3 py-2 text-xs text-mute transition hover:text-ink"
        >
          <Sparkles size={13} /> Replay the welcome tour
        </button>
      </div>
    </Modal>
  );
}
