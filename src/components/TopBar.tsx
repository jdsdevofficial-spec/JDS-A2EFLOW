import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ChevronDown, Clapperboard, ClipboardList, Coins, DollarSign, ShieldCheck, Sparkles, Check, Eraser, FileDown, Film, FolderDown, FolderOpen, History, Keyboard, KeyRound, LayoutTemplate, Loader2, MoreHorizontal, PanelLeftOpen, PanelRight, Receipt, Redo2, Square, Undo2, Upload, Wallet } from "lucide-react";
import { saveStatus, subscribeSaveStatus, useStore } from "../lib/store";
import { apiGateway, apiGatewayLabel, auth, clearAccountBalanceCache, POOLED_API_TOKEN, probeAccount, readAccountBalanceCache, saveAccountBalanceCache } from "../lib/api";
import { resetSize } from "../lib/reset";
import { isDemoRoute } from "../lib/demoMode";
import { quoteAll, stopAll } from "../lib/engine";
import { RunScope } from "./RunScope";
import { AccountMenu } from "./AccountMenu";
import { Btn, IconBtn, cx } from "./ui";
import { CaretSafeInput } from "./inputs";
import { parseWorkflow, serializeWorkflow, type WorkflowFormat } from "../lib/workflowFormat";
import { creditsToUsdAtRate, formatEstimate, formatUsd } from "../lib/usdPricing";
import { useKeyProfiles } from "./useKeyProfiles";

type BalanceView = { loading: boolean; balanceUsd?: number; coins?: number; checkedAt?: number; error?: string };
type WalletSummary = { credits: number; seoCredits: number; redeemCredits: number; redeemUsd: number | null; lifetimeSeoEarned: number };

export function TopBar() {
  const backHref = isDemoRoute() ? "/" : "/dashboard";
  const backLabel = isDemoRoute() ? "Exit demo" : "Exit to dashboard";
  const name = useStore((s) => s.name);
  const setName = useStore((s) => s.setName);
  const sidebar = useStore((s) => s.sidebar);
  const panel = useStore((s) => s.panel);
  const theme = useStore((s) => s.settings.theme);
  const keySet = useStore((s) => s.apiKeySet);
  const apiToken = useStore(() => auth.apiKey);
  const pooledAccess = apiToken === POOLED_API_TOKEN;
  const baseUrl = useStore((s) => s.baseUrl);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const running = useStore((s) => Object.values(s.runtime).filter((r) => ["queued", "awaitingApproval", "submitting", "processing", "uploading", "resuming"].includes(r.status)).length);
  const finished = useStore((s) => Object.values(s.runtime).filter((r) => r.status === "done").length);
  const nodes = useStore((s) => s.nodes);
  const runtimes = useStore((s) => s.runtime);
  const keyProfiles = useKeyProfiles();
  const modelNodes = nodes.filter((node) => node.type === "model");
  const models = modelNodes.length;
  const quoteableNodes = modelNodes.filter((node) => !node.data?.apiKeyProfileId || keyProfiles.some((profile) => profile.id === node.data.apiKeyProfileId));
  const priced = quoteableNodes.filter((node) => runtimes[node.id]?.quote != null).length;
  const quoteTotals = quoteableNodes.reduce((totals, node) => {
    const runtime = runtimes[node.id];
    if (runtime?.quoteUnit === "usd") totals.usd += runtime.quote ?? 0;
    if (runtime?.quoteUnit === "credits" && typeof runtime.quote === "number") {
      totals.credits += runtime.quote;
      const profile = keyProfiles.find((item) => item.id === node.data?.apiKeyProfileId);
      totals.creditUsd += creditsToUsdAtRate(runtime.quote, profile?.usdPerCredit) ?? 0;
    }
    return totals;
  }, { usd: 0, credits: 0, creditUsd: 0 });
  const hasEstimate = priced > 0;
  const estimateLabels = [
    quoteTotals.usd + quoteTotals.creditUsd > 0 ? `≈ ${formatUsd(quoteTotals.usd + quoteTotals.creditUsd)}${quoteTotals.creditUsd > 0 ? " (incl. credit equivalent)" : ""}` : "",
    quoteTotals.credits > 0 ? `≈ ${formatEstimate(quoteTotals.credits, "credits")}` : "",
  ].filter(Boolean);
  const estimateText = estimateLabels.join(" + ");
  const quoting = useStore((s) => Object.values(s.runtime).some((r) => r.quoting));
  const file = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const workflowsRef = useRef<HTMLDivElement>(null);
  const workflowsMenuId = useId();
  const moreMenuId = useId();
  const [workflowsOpen, setWorkflowsOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountBalance, setAccountBalance] = useState<BalanceView>(() => ({ ...(apiToken ? readAccountBalanceCache(baseUrl) : null), loading: false }));
  const [walletSummary, setWalletSummary] = useState<WalletSummary | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [walletError, setWalletError] = useState<string | undefined>();
  const balanceRequest = useRef<string | null>(null);
  const lastBalanceCheck = useRef<{ identity: string; at: number } | null>(null);
  const wasRunning = useRef(false);
  // Saving is invisible until it fails — then it is the only thing that matters.
  const [save, setSave] = useState(saveStatus);
  useEffect(() => subscribeSaveStatus(() => setSave({ ...saveStatus() })), []);
  useEffect(() => {
    if (!workflowsOpen) return;
    const onPointer = (e: PointerEvent) => { if (!workflowsRef.current?.contains(e.target as Node)) setWorkflowsOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setWorkflowsOpen(false);
        workflowsRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    };
    const frame = requestAnimationFrame(() => workflowsRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus());
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [workflowsOpen]);
  useEffect(() => {
    if (!moreOpen) return;
    const onPointer = (e: PointerEvent) => { if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        moreRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    };
    const frame = requestAnimationFrame(() => {
      const focusable = Array.from(moreMenuRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled])") ?? [])
        .find((el) => window.getComputedStyle(el).display !== "none");
      focusable?.focus();
    });
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);
  const S = useStore.getState;
  const openLibraryPanel = () => {
    // Below the drawer breakpoint the detail panel covers the canvas (and at
    // phone widths the library is a drawer too), so never leave both open.
    if (window.innerWidth < 1100) S().setPanel({ open: false });
    S().set({ sidebar: true });
  };
  const openRightPanel = (next: { open: boolean; tab?: typeof panel.tab }) => {
    if (window.innerWidth < 1100 && next.open) S().set({ sidebar: false });
    S().setPanel(next);
  };

  const refreshAccountBalance = useCallback(async (force = false) => {
    if (!apiToken || apiToken === POOLED_API_TOKEN) return;
    const identity = `${baseUrl}\u0000${apiToken}`;
    if (balanceRequest.current === identity) return;
    if (!force && lastBalanceCheck.current?.identity === identity && Date.now() - lastBalanceCheck.current.at < 30_000) return;
    balanceRequest.current = identity;
    lastBalanceCheck.current = { identity, at: Date.now() };
    setAccountBalance((current) => ({ ...current, loading: true, error: undefined }));
    try {
      const result = await probeAccount();
      // A token can be replaced while the request is in flight; never let the old wallet
      // overwrite the new account's balance.
      if (auth.apiKey !== apiToken || auth.baseUrl !== baseUrl) return;
      const saved = saveAccountBalanceCache(result);
      if (saved) setAccountBalance({ ...saved, loading: false });
      else setAccountBalance((current) => ({ ...current, loading: false, error: result.tried.find((t) => !t.ok)?.detail ?? `The ${apiGatewayLabel(baseUrl)} API did not report a recognized balance.` }));
    } catch (e: any) {
      if (auth.apiKey === apiToken && auth.baseUrl === baseUrl) {
        setAccountBalance((current) => ({ ...current, loading: false, error: e?.message ?? String(e) }));
      }
    } finally {
      if (balanceRequest.current === identity) balanceRequest.current = null;
    }
  }, [apiToken, baseUrl]);

  // The first-run checklist can request an explicit balance refresh without duplicating
  // provider/auth logic or coupling itself to this header's button implementation.
  useEffect(() => {
    const onBalanceRefreshRequest = () => void refreshAccountBalance(true);
    window.addEventListener("api-account-balance-refresh-request", onBalanceRefreshRequest);
    return () => window.removeEventListener("api-account-balance-refresh-request", onBalanceRefreshRequest);
  }, [refreshAccountBalance]);

  useEffect(() => {
    lastBalanceCheck.current = null;
    if (!apiToken || pooledAccess) {
      if (!apiToken) clearAccountBalanceCache();
      setAccountBalance({ loading: false });
      return;
    }
    setAccountBalance({ ...(readAccountBalanceCache(baseUrl) ?? {}), loading: false });
    void refreshAccountBalance();
    const timer = window.setInterval(() => void refreshAccountBalance(true), 60_000);
    const onFocus = () => void refreshAccountBalance(true);
    const onVisible = () => { if (document.visibilityState === "visible") void refreshAccountBalance(true); };
    const onBalanceUpdate = (event: Event) => {
      const snapshot = (event as CustomEvent<{ balanceUsd?: number; coins?: number; checkedAt: number; baseUrl: string }>).detail;
      if (snapshot?.baseUrl === baseUrl) setAccountBalance({ ...snapshot, loading: false, error: undefined });
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("api-account-balance-updated", onBalanceUpdate);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("api-account-balance-updated", onBalanceUpdate);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [apiToken, baseUrl, pooledAccess, refreshAccountBalance]);

  useEffect(() => {
    if (running > 0) wasRunning.current = true;
    else if (wasRunning.current) {
      wasRunning.current = false;
      void refreshAccountBalance(true);
    }
  }, [running, refreshAccountBalance]);

  const refreshWalletSummary = useCallback(async () => {
    try {
      setWalletLoading(true);
      const response = await fetch("/api/wallets", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Wallet balance unavailable.");
      setWalletSummary(payload.a2eflow);
      setWalletError(undefined);
    } catch (error: any) {
      setWalletError(error?.message || "Wallet balance unavailable.");
    } finally {
      setWalletLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshWalletSummary();
    const timer = window.setInterval(() => void refreshWalletSummary(), 15_000);
    window.addEventListener("seo-wallet-updated", refreshWalletSummary);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("seo-wallet-updated", refreshWalletSummary);
    };
  }, [refreshWalletSummary]);
  const exportWf = (format: WorkflowFormat = "json") => {
    const wf = S().exportWf();
    const yaml = format === "yaml";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([serializeWorkflow(wf, format)], { type: yaml ? "application/yaml" : "application/json" }));
    a.download = `${wf.name.replace(/[^\w-]+/g, "_") || "workflow"}.a2eflow.${yaml ? "yaml" : "json"}`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1_000);
    S().toast(`Workflow exported as ${yaml ? "YAML" : "JSON"}`, "ok");
  };
  const importWf = async (f: File) => {
    try {
      const wf = parseWorkflow(await f.text(), f.name);
      if (!S().load(wf)) return;
      S().toast(`Workflow imported · schema v${wf.schemaVersion}`, "ok");
    } catch (e: any) {
      S().toast(`Import failed: ${e.message}`, "err");
    }
  };
  const gatewayLabel = apiGatewayLabel(baseUrl);
  const estimateUnit = apiGateway(baseUrl) === "a2e" ? "credits" as const : "usd" as const;
  const personalWalletLabel = !apiToken || pooledAccess
    ? "Add personal A2E.ai key"
    : apiGateway(baseUrl) !== "a2e"
      ? "Select A2E.ai profile"
      : accountBalance.coins != null
        ? `${accountBalance.coins.toLocaleString()} credits`
        : accountBalance.balanceUsd != null
          ? formatUsd(accountBalance.balanceUsd)
          : accountBalance.loading ? "Checking…" : "—";
  const personalWalletTitle = !apiToken || pooledAccess
    ? "Personal A2E.ai wallet is separate. Add your own A2E.ai API key to view its balance."
    : accountBalance.error ?? (accountBalance.checkedAt
      ? `${`Personal A2E.ai balance · last checked ${new Date(accountBalance.checkedAt).toLocaleString()}`}`
      : "Click to refresh your personal A2E.ai wallet.");
  const saveLabel = (save.at ? `Saved to this browser at ${new Date(save.at).toLocaleTimeString()}` : "Saved automatically in this browser") +
    (save.cloud === "saved" ? " · synced to your account" : save.cloudSyncing ? " · syncing to your account" : save.cloud === "failed" ? " · account sync failed; local save is safe" : "");

  return (
    <header className="a2e-topbar relative z-40 flex h-12 min-w-0 shrink-0 items-center gap-1.5 border-b border-line bg-panel px-2 sm:gap-2 sm:px-3">
      {!sidebar && <IconBtn className="a2e-topbar-library" onClick={openLibraryPanel} title="Show library" aria-label="Show model library"><PanelLeftOpen size={16} /></IconBtn>}
      <div className="flex items-center gap-2 pr-1">
        <div className="a2e-brand-mark grid h-7 w-7 place-items-center rounded-lg"><Sparkles size={15} /></div>
        <div className="a2e-brand-title hidden text-[13px] sm:block">A2E Flow</div>
      </div>
      <div className="a2e-topbar-divider mx-1 h-5 w-px bg-line" />
      <CaretSafeInput className="hidden w-44 truncate rounded-md bg-transparent px-2 py-1 text-xs font-medium outline-none hover:bg-panel2 focus:bg-panel2 lg:block" value={name} onValue={setName} spellCheck={false} aria-label="Workflow name" />

      {save.ok ? (
        <span className="flex items-center gap-1 text-[10px] text-mute">
          <span role="status" aria-label={saveLabel} title={saveLabel} className="a2e-topbar-save-icon flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-panel2 min-[1701px]:hidden">
            {save.cloudSyncing ? <Loader2 size={12} className="animate-spin text-mute" aria-hidden="true" /> : <Check size={12} className="text-ok" aria-hidden="true" />}
          </span>
          <span className="a2e-topbar-save-label hidden items-center gap-1 whitespace-nowrap min-[1701px]:flex" title={saveLabel}>
            {save.cloudSyncing ? <Loader2 size={11} className="animate-spin text-mute" /> : <Check size={11} className="text-ok" />}
            {save.cloud === "saved" ? "Synced" : save.cloudSyncing ? "Syncing…" : "Saved"}
          </span>
          {save.cloud === "failed" && (
            <button
              type="button"
              onClick={() => S().set({ modal: "library" })}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-warn/40 bg-warn-soft px-1.5 py-0.5 text-warn hover:brightness-110"
              title={save.cloudMessage}
            >
              <AlertTriangle size={10} /> Sync issue
            </button>
          )}
        </span>
      ) : (
        <button
          onClick={() => S().set({ modal: "library" })}
          className="flex h-7 max-w-[280px] items-center gap-1.5 truncate rounded-lg border border-warn/40 bg-warn-soft px-2 text-[10px] font-medium text-warn"
          title={`${save.message} — open the Library to save a copy`}
        >
          <AlertTriangle size={11} /> {save.message}
        </button>
      )}

      <div className="a2e-topbar-divider mx-1 hidden h-5 w-px bg-line min-[1701px]:block" />
      <IconBtn className="hidden min-[1701px]:grid" onClick={() => S().undo()} disabled={!canUndo} title="Undo (Ctrl Z)" aria-label="Undo"><Undo2 size={15} /></IconBtn>
      <IconBtn className="hidden min-[1701px]:grid" onClick={() => S().redo()} disabled={!canRedo} title="Redo (Ctrl Shift Z)" aria-label="Redo"><Redo2 size={15} /></IconBtn>

      <div className="flex-1" />

      <Btn
        variant="subtle"
        className="hidden px-2.5 min-[1701px]:inline-flex"
        onClick={() => S().set({ modal: "previz" })}
        title="Open Director Studio: block scenes, compose shots, plan camera moves, and build a storyboard"
        aria-label="Open Director Studio"
      >
        <Clapperboard size={13} /> <span className="hidden md:inline">Director</span>
      </Btn>

      <Btn
        variant="subtle"
        className="a2e-topbar-estimate hidden px-2 tabular-nums sm:px-3 min-[1701px]:inline-flex"
        onClick={() => void quoteAll()}
        disabled={!models || apiGateway(baseUrl) === "custom"}
        title={apiGateway(baseUrl) === "custom" ? `${gatewayLabel} has no verified price catalog integrated.` : apiGateway(baseUrl) === "a2e" ? `Refresh A2E published credit estimates (${priced}/${models} model nodes priced).` : priced > 0 && priced < models ? `Refresh live USD estimates (${priced}/${models} model nodes priced)` : "Refresh estimates from Cheap.dev's live USD price catalog"}
        aria-label={apiGateway(baseUrl) === "custom" ? `No price estimate available for ${gatewayLabel}` : `Estimate workflow cost in ${estimateUnit}`}
      >
        {quoting ? <Loader2 size={13} className="animate-spin" /> : quoteTotals.credits > 0 && quoteTotals.usd + quoteTotals.creditUsd === 0 ? <Coins size={13} /> : <DollarSign size={13} />} <span className="hidden sm:inline">{hasEstimate ? estimateText : quoting ? "Estimating…" : estimateUnit === "credits" ? "Estimate credits" : "Estimate USD"}</span><span className="sm:hidden">{hasEstimate ? estimateText : quoting ? "…" : estimateUnit === "credits" ? "Credits" : "USD"}</span>
      </Btn>
      {running > 0 ? (
        <>
          <span className="hidden items-center gap-1 text-[10px] text-mute xl:flex" title="Nodes finished and in flight this session">
            <Loader2 size={11} className="animate-spin" /> {finished} done · {running} running
          </span>
          <Btn variant="danger" className="border border-danger/40 px-2 sm:px-3" onClick={stopAll} aria-label={`Stop ${running} running nodes`}><Square size={12} fill="currentColor" /> <span className="hidden sm:inline">Stop</span> ({running})</Btn>
        </>
      ) : (
        <RunScope />
      )}

      <div className="a2e-topbar-divider mx-1 hidden h-5 w-px bg-line min-[1701px]:block" />
      <div className="relative hidden min-[1701px]:block" ref={workflowsRef}>
        <Btn
          variant="subtle"
          className="px-2.5"
          onClick={() => setWorkflowsOpen((open) => !open)}
          aria-label="Templates and workflow library"
          aria-haspopup="menu"
          aria-expanded={workflowsOpen}
          aria-controls={workflowsMenuId}
        ><LayoutTemplate size={14} />Workflows<ChevronDown size={12} /></Btn>
        {workflowsOpen && (
          <div
            id={workflowsMenuId}
            role="menu"
            aria-label="Templates and workflow library"
            onKeyDown={(event) => {
              const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'));
              const current = items.indexOf(document.activeElement as HTMLButtonElement);
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const direction = event.key === "ArrowDown" ? 1 : -1;
                items[(current + direction + items.length) % items.length]?.focus();
              } else if (event.key === "Home") {
                event.preventDefault();
                items[0]?.focus();
              } else if (event.key === "End") {
                event.preventDefault();
                items.at(-1)?.focus();
              }
            }}
            className="a2e-glass-menu absolute right-0 top-full z-[60] mt-1 w-52 rounded-xl border border-line bg-panel p-1.5 shadow-2xl"
          >
            <button role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "templates" }); setWorkflowsOpen(false); }}><LayoutTemplate size={14} /> Browse templates</button>
            <button role="menuitem" className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "library" }); setWorkflowsOpen(false); }}><FolderOpen size={14} /> Open workflow library</button>
          </div>
        )}
      </div>
      <input ref={file} type="file" hidden accept="application/json,application/yaml,application/x-yaml,.json,.yaml,.yml" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importWf(f); e.target.value = ""; }} />
      <div className="relative" ref={moreRef}>
        <IconBtn
          onClick={() => setMoreOpen((v) => !v)}
          title="More workflow actions"
          aria-label="More workflow actions"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          aria-controls={moreMenuId}
        ><MoreHorizontal size={17} /></IconBtn>
        {moreOpen && (
          <div id={moreMenuId} ref={moreMenuRef} role="dialog" aria-label="Additional workflow actions" className="a2e-glass-menu absolute right-0 top-full z-[60] mt-1 max-h-[min(75vh,520px)] w-64 overflow-y-auto rounded-xl border border-line bg-panel p-1.5 shadow-2xl">
            <div className="px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-mute">Workflow</div>
            <label className="block px-2 pb-2 pt-1 text-[10px] text-mute min-[1701px]:hidden">
              Workflow name
              <CaretSafeInput className="mt-1 block w-full rounded-md border border-line bg-panel2 px-2 py-1.5 text-xs text-ink outline-none focus:border-accent" value={name} onValue={setName} spellCheck={false} aria-label="Workflow name" />
            </label>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 min-[1701px]:hidden" onClick={() => { S().undo(); setMoreOpen(false); }} disabled={!canUndo}><Undo2 size={14} /> Undo <span className="ml-auto text-[10px] text-mute">Ctrl Z</span></button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 min-[1701px]:hidden" onClick={() => { S().redo(); setMoreOpen(false); }} disabled={!canRedo}><Redo2 size={14} /> Redo <span className="ml-auto text-[10px] text-mute">Ctrl Shift Z</span></button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "previz" }); setMoreOpen(false); }}><Clapperboard size={14} /> Director Studio · shot planning</button>
            <button className="a2e-mobile-library-menu flex min-[1701px]:hidden w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { openLibraryPanel(); setMoreOpen(false); }}><PanelLeftOpen size={14} /> Open model library</button>
            <button className="a2e-mobile-estimate-menu flex min-[1701px]:hidden w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { void quoteAll(); setMoreOpen(false); }} disabled={!models || apiGateway(baseUrl) === "custom"}><DollarSign size={14} /> Estimate workflow cost</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "storyboard" }); setMoreOpen(false); }}><Clapperboard size={14} /> Storyboard &amp; export</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "audit" }); setMoreOpen(false); }}><ShieldCheck size={14} /> Audit wiring &amp; cost</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "optimize" }); setMoreOpen(false); }}><Sparkles size={14} /> Optimize routes (USD)</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "plan" }); setMoreOpen(false); }}><ClipboardList size={14} /> Workflow dry-run plan</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "runs" }); setMoreOpen(false); }}><History size={14} /> Run history & diffs</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "prices" }); setMoreOpen(false); }}><Receipt size={14} /> Cheap.dev price catalog</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 min-[1701px]:hidden" onClick={() => { S().set({ modal: "templates" }); setMoreOpen(false); }}><LayoutTemplate size={14} /> Templates</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 min-[1701px]:hidden" onClick={() => { S().set({ modal: "library" }); setMoreOpen(false); }}><FolderOpen size={14} /> Library</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "reset" }); setMoreOpen(false); }} title={`Clear prompts, media and results${resetSize() ? ` (${resetSize()} items)` : ""}`}><Eraser size={14} /> Reset workflow</button>
            <div className="my-1 h-px bg-line" />
            <div className="px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-mute">Files & help</div>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { exportWf("json"); setMoreOpen(false); }}><FileDown size={14} /> Export workflow JSON</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { exportWf("yaml"); setMoreOpen(false); }}><FileDown size={14} /> Export workflow YAML</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { file.current?.click(); setMoreOpen(false); }}><Upload size={14} /> Import workflow JSON or YAML</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { openRightPanel({ open: true, tab: "videos" }); setMoreOpen(false); }}><Film size={14} /> Generated videos</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { openRightPanel(panel.open && panel.tab === "downloads" ? { open: false } : { open: true, tab: "downloads" }); setMoreOpen(false); }}><FolderDown size={14} /> All finished files</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "shortcuts" }); setMoreOpen(false); }}><Keyboard size={14} /> Keyboard shortcuts</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 sm:hidden" onClick={() => { openRightPanel({ open: !panel.open }); setMoreOpen(false); }}><PanelRight size={14} /> Toggle side panel</button>
            <div className="my-1 h-px bg-line" />
            <div className="px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-mute">Appearance</div>
            <div className="grid grid-cols-3 gap-1 px-2 pb-1.5 pt-0.5">
              {([["dark", "Dark"], ["light", "Light"], ["atelier", "Atelier"]] as const).map(([value, label]) => {
                const active = theme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    data-active={active ? "1" : undefined}
                    onClick={() => { S().setSettings({ theme: value }); setMoreOpen(false); }}
                    className={cx(
                      "a2e-chip rounded-md border px-1.5 py-1 text-[10px] font-medium transition",
                      active ? "border-accent bg-accent/15 text-ink" : "border-line bg-field text-mute hover:text-ink",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="my-1 h-px bg-line" />
            <a href={backHref} aria-label={backLabel} onClick={() => setMoreOpen(false)} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs text-mute hover:bg-panel2 hover:text-ink">
              <ArrowLeft size={14} /> {backLabel}
            </a>
          </div>
        )}
      </div>
      <AccountMenu />
      <button type="button" onClick={() => { void refreshWalletSummary(); }}
        aria-label={`A2EFlow wallet ${walletSummary?.credits.toLocaleString() ?? "unavailable"} credits`}
        title={walletError ?? `SEO rewards + redeemed-code credits${walletSummary?.redeemUsd != null ? ` · plus ${walletSummary.redeemUsd.toFixed(2)} redeem balance` : ""}`}
        className="a2e-topbar-balance a2e-glass-pill inline-flex h-7 min-w-0 items-center gap-1 rounded-lg border border-line bg-panel2 px-1.5 text-[11px] font-mono tabular-nums text-ink transition hover:border-accent sm:px-2">
        {walletLoading ? <Loader2 size={12} className="animate-spin" /> : walletError ? <AlertTriangle size={12} className="text-warn" aria-hidden="true" /> : <Wallet size={12} />}
        <span className="hidden min-[1100px]:inline">A2EFlow</span>
        <span className="a2e-topbar-balance-label">{walletSummary ? walletSummary.credits.toLocaleString() : "—"} cr</span>
      </button>
      <button type="button"
        onClick={() => pooledAccess ? S().set({ modal: "key" }) : apiToken ? void refreshAccountBalance(true) : S().set({ modal: "key" })}
        aria-label={`Personal API wallet ${personalWalletLabel}`}
        title={personalWalletTitle}
        className="a2e-topbar-balance a2e-glass-pill inline-flex h-7 min-w-0 items-center gap-1 rounded-lg border border-line bg-panel2 px-1.5 text-[11px] font-mono tabular-nums text-ink transition hover:border-accent sm:px-2">
        {accountBalance.loading ? <Loader2 size={12} className="animate-spin" /> : accountBalance.error ? <AlertTriangle size={12} className="text-warn" aria-hidden="true" /> : <KeyRound size={12} />}
        <span className="hidden min-[1100px]:inline">Personal API</span>
        <span className="a2e-topbar-balance-label">{personalWalletLabel}</span>
      </button>
      {!keySet && keyProfiles.length > 0 && (
        <button type="button" className="sr-only" aria-label="API key profile configured"
          title={`A node API key profile is configured; the default ${apiGatewayLabel(baseUrl)} token for balance checks is still used.`}>
          API key profile configured
        </button>
      )}
      {apiToken && apiToken !== POOLED_API_TOKEN && (
        <button type="button" className="sr-only"
          onClick={() => { void refreshAccountBalance(true); }}
          aria-label={`${apiGatewayLabel(baseUrl)} balance${accountBalance.error ? ` · Refresh failed: ${accountBalance.error}` : ""}`}
          title={accountBalance.error ?? "Refresh account balance"}>
          {accountBalance.loading ? <Loader2 size={12} /> : accountBalance.error ? <AlertTriangle size={12} className="text-warn" /> : <Coins size={12} />}
          {accountBalance.balanceUsd != null ? formatUsd(accountBalance.balanceUsd) : accountBalance.coins != null ? accountBalance.coins.toLocaleString() : "—"}
        </button>
      )}
      <IconBtn className="hidden sm:grid" active={panel.open} onClick={() => openRightPanel({ open: !panel.open })} title="Toggle side panel" aria-label="Toggle side panel"><PanelRight size={16} /></IconBtn>
    </header>
  );
}
