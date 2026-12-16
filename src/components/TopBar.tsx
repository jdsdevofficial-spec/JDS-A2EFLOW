import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ClipboardList, DollarSign, Sparkles, Check, Eraser, FileDown, FolderDown, FolderOpen, History, Keyboard, KeyRound, LayoutTemplate, Loader2, MoreHorizontal, PanelLeftOpen, PanelRight, Receipt, Redo2, Square, Undo2, Upload, Wallet } from "lucide-react";
import { saveStatus, subscribeSaveStatus, useStore } from "../lib/store";
import { auth, clearAccountBalanceCache, probeAccount, readAccountBalanceCache, saveAccountBalanceCache } from "../lib/api";
import { resetSize } from "../lib/reset";
import { quoteAll, stopAll } from "../lib/engine";
import { RunScope } from "./RunScope";
import { AccountMenu } from "./AccountMenu";
import { Btn, IconBtn, cx } from "./ui";
import { CaretSafeInput } from "./inputs";
import { parseWorkflow, serializeWorkflow, type WorkflowFormat } from "../lib/workflowFormat";
import { formatUsd } from "../lib/usdPricing";

type BalanceView = { loading: boolean; balanceUsd?: number; checkedAt?: number; error?: string };

export function TopBar() {
  const name = useStore((s) => s.name);
  const setName = useStore((s) => s.setName);
  const sidebar = useStore((s) => s.sidebar);
  const panel = useStore((s) => s.panel);
  const keySet = useStore((s) => s.apiKeySet);
  const apiToken = useStore(() => auth.apiKey);
  const baseUrl = useStore((s) => s.baseUrl);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const running = useStore((s) => Object.values(s.runtime).filter((r) => ["queued", "awaitingApproval", "submitting", "processing", "uploading", "resuming"].includes(r.status)).length);
  const finished = useStore((s) => Object.values(s.runtime).filter((r) => r.status === "done").length);
  const total = useStore((s) => s.nodes.filter((n) => n.type === "model").reduce((a, n) => a + (s.runtime[n.id]?.quote ?? 0), 0));
  const models = useStore((s) => s.nodes.filter((n) => n.type === "model").length);
  const priced = useStore((s) => s.nodes.filter((n) => n.type === "model" && s.runtime[n.id]?.quote != null).length);
  const quoting = useStore((s) => Object.values(s.runtime).some((r) => r.quoting));
  const file = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreMenuId = useId();
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountBalance, setAccountBalance] = useState<BalanceView>(() => ({ ...(apiToken ? readAccountBalanceCache(baseUrl) : null), loading: false }));
  const balanceRequest = useRef<string | null>(null);
  const lastBalanceCheck = useRef<{ identity: string; at: number } | null>(null);
  const wasRunning = useRef(false);
  // Saving is invisible until it fails — then it is the only thing that matters.
  const [save, setSave] = useState(saveStatus);
  useEffect(() => subscribeSaveStatus(() => setSave({ ...saveStatus() })), []);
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

  const refreshAccountBalance = useCallback(async (force = false) => {
    if (!apiToken) return;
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
      else setAccountBalance((current) => ({ ...current, loading: false, error: result.tried.find((t) => !t.ok)?.detail ?? "The API did not return a balance." }));
    } catch (e: any) {
      if (auth.apiKey === apiToken && auth.baseUrl === baseUrl) {
        setAccountBalance((current) => ({ ...current, loading: false, error: e?.message ?? String(e) }));
      }
    } finally {
      if (balanceRequest.current === identity) balanceRequest.current = null;
    }
  }, [apiToken, baseUrl]);

  useEffect(() => {
    lastBalanceCheck.current = null;
    if (!apiToken) {
      clearAccountBalanceCache();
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
    window.addEventListener("cheapdev-account-balance-updated", onBalanceUpdate);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("cheapdev-account-balance-updated", onBalanceUpdate);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [apiToken, baseUrl, refreshAccountBalance]);

  useEffect(() => {
    if (running > 0) wasRunning.current = true;
    else if (wasRunning.current) {
      wasRunning.current = false;
      void refreshAccountBalance(true);
    }
  }, [running, refreshAccountBalance]);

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
      S().load(wf);
      S().toast(`Workflow imported · schema v${wf.schemaVersion}`, "ok");
    } catch (e: any) {
      S().toast(`Import failed: ${e.message}`, "err");
    }
  };
  const balanceLabel = accountBalance.balanceUsd != null ? formatUsd(accountBalance.balanceUsd) : "—";
  const balanceTitle = !apiToken
    ? "Add a Cheap.dev API token to check your account balance."
    : accountBalance.checkedAt
      ? `Cheap.dev USD balance · last checked ${new Date(accountBalance.checkedAt).toLocaleString()}${accountBalance.error ? ` · refresh failed: ${accountBalance.error}` : ""}`
      : accountBalance.error ?? "Click to refresh your Cheap.dev wallet balance.";

  return (
    <header className="relative z-40 flex h-12 min-w-0 shrink-0 items-center gap-1.5 border-b border-line bg-panel px-2 sm:gap-2 sm:px-3">
      {!sidebar && <IconBtn onClick={() => S().set({ sidebar: true })} title="Show library"><PanelLeftOpen size={16} /></IconBtn>}
      <div className="flex items-center gap-2 pr-1">
        <div className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-[0_4px_16px_-4px_#a855f7]"><Sparkles size={15} /></div>
        <div className="hidden leading-none sm:block">
          <div className="text-[13px] font-bold tracking-tight">A2E Flow</div>
          <div className="text-[9px] uppercase tracking-widest text-mute">node canvas</div>
        </div>
      </div>
      <div className="mx-1 h-5 w-px bg-line" />
      <CaretSafeInput className="hidden w-44 truncate rounded-md bg-transparent px-2 py-1 text-xs font-medium outline-none hover:bg-panel2 focus:bg-panel2 lg:block" value={name} onValue={setName} spellCheck={false} aria-label="Workflow name" />

      {save.ok ? (
        <span
          className="hidden items-center gap-1 text-[10px] text-mute md:flex"
          title={
            (save.at ? `Saved to this browser at ${new Date(save.at).toLocaleTimeString()}` : "Saved automatically in this browser") +
            (save.cloud === "saved" ? " · synced to your account" : "")
          }
        >
          <Check size={11} className="text-emerald-400" /> Saved
          {save.cloud === "failed" && (
            <span
              className="ml-1 inline-flex items-center gap-1 rounded border border-warn/40 bg-warn-soft px-1 py-0.5 text-warn"
              title={save.cloudMessage}
            >
              <AlertTriangle size={10} /> cloud
            </span>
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

      <div className="mx-1 h-5 w-px bg-line" />
      <IconBtn className="hidden lg:grid" onClick={() => S().undo()} disabled={!canUndo} title="Undo (Ctrl Z)" aria-label="Undo"><Undo2 size={15} /></IconBtn>
      <IconBtn className="hidden lg:grid" onClick={() => S().redo()} disabled={!canRedo} title="Redo (Ctrl Shift Z)" aria-label="Redo"><Redo2 size={15} /></IconBtn>

      <div className="flex-1" />

      <IconBtn className="hidden xl:grid" onClick={() => S().set({ modal: "prices" })} title="Browse Cheap.dev's USD price catalog" aria-label="Cheap.dev price catalog"><Receipt size={15} /></IconBtn>
      <Btn
        variant="subtle"
        className="px-2 tabular-nums sm:px-3"
        onClick={() => void quoteAll()}
        disabled={!models}
        title={priced > 0 && priced < models ? `Refresh live USD estimates (${priced}/${models} model nodes priced)` : "Refresh estimates from Cheap.dev's live USD price catalog"}
        aria-label="Estimate workflow cost"
      >
        {quoting ? <Loader2 size={13} className="animate-spin" /> : <DollarSign size={13} />} <span className="hidden sm:inline">{total ? `≈ ${formatUsd(total)}` : quoting ? "Estimating…" : "Estimate USD"}</span><span className="sm:hidden">{total ? `≈${formatUsd(total)}` : quoting ? "…" : "USD"}</span>
      </Btn>
      <IconBtn className="hidden sm:grid" onClick={() => S().set({ modal: "plan" })} title="Inspect a read-only graph-level execution plan" aria-label="Workflow dry-run plan"><ClipboardList size={15} /></IconBtn>
      <IconBtn className="hidden sm:grid" onClick={() => S().set({ modal: "runs" })} title="Run snapshots, outcomes and graph diffs" aria-label="Workflow run history"><History size={15} /></IconBtn>
      {running > 0 ? (
        <>
          <span className="hidden items-center gap-1 text-[10px] text-mute xl:flex" title="Nodes finished and in flight this session">
            <Loader2 size={11} className="animate-spin" /> {finished} done · {running} running
          </span>
          <Btn variant="danger" className="border border-red-500/40 px-2 sm:px-3" onClick={stopAll} aria-label={`Stop ${running} running nodes`}><Square size={12} fill="currentColor" /> <span className="hidden sm:inline">Stop</span> ({running})</Btn>
        </>
      ) : (
        <RunScope />
      )}

      <div className="mx-1 h-5 w-px bg-line" />
      <Btn className="hidden xl:inline-flex" onClick={() => S().set({ modal: "templates" })}><LayoutTemplate size={14} />Templates</Btn>
      <Btn className="hidden xl:inline-flex" onClick={() => S().set({ modal: "library" })}><FolderOpen size={14} />Library</Btn>
      <IconBtn className="hidden xl:grid"
        onClick={() => S().set({ modal: "reset" })}
        title={`Reset workflow — clear prompts, media and results, keep the connections and settings${resetSize() ? ` (${resetSize()} items)` : ""}`}
        aria-label="Reset workflow"
      ><Eraser size={15} /></IconBtn>
      <IconBtn className="hidden xl:grid" onClick={() => exportWf("json")} title="Export stable, versioned workflow JSON" aria-label="Export workflow JSON"><FileDown size={15} /></IconBtn>
      <IconBtn className="hidden xl:grid" onClick={() => exportWf("yaml")} title="Export stable, versioned workflow YAML" aria-label="Export workflow YAML"><FileDown size={15} /></IconBtn>
      <IconBtn className="hidden xl:grid" onClick={() => file.current?.click()} title="Import workflow JSON or YAML" aria-label="Import workflow"><Upload size={15} /></IconBtn>
      <input ref={file} type="file" hidden accept="application/json,application/yaml,application/x-yaml,.json,.yaml,.yml" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importWf(f); e.target.value = ""; }} />
      <div className="relative xl:hidden" ref={moreRef}>
        <IconBtn
          onClick={() => setMoreOpen((v) => !v)}
          title="More workflow actions"
          aria-label="More workflow actions"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          aria-controls={moreMenuId}
        ><MoreHorizontal size={17} /></IconBtn>
        {moreOpen && (
          <div id={moreMenuId} ref={moreMenuRef} role="dialog" aria-label="Additional workflow actions" className="absolute right-0 top-full z-[60] mt-1 max-h-[min(75vh,520px)] w-64 overflow-y-auto rounded-xl border border-line bg-panel p-1.5 shadow-2xl">
            <div className="px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-mute">Workflow</div>
            <label className="block px-2 pb-2 pt-1 text-[10px] text-mute lg:hidden">
              Workflow name
              <CaretSafeInput className="mt-1 block w-full rounded-md border border-line bg-panel2 px-2 py-1.5 text-xs text-ink outline-none focus:border-accent" value={name} onValue={setName} spellCheck={false} aria-label="Workflow name" />
            </label>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 lg:hidden" onClick={() => { S().undo(); setMoreOpen(false); }} disabled={!canUndo}><Undo2 size={14} /> Undo <span className="ml-auto text-[10px] text-mute">Ctrl Z</span></button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 lg:hidden" onClick={() => { S().redo(); setMoreOpen(false); }} disabled={!canRedo}><Redo2 size={14} /> Redo <span className="ml-auto text-[10px] text-mute">Ctrl Shift Z</span></button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "plan" }); setMoreOpen(false); }}><ClipboardList size={14} /> Workflow dry-run plan</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2" onClick={() => { S().set({ modal: "runs" }); setMoreOpen(false); }}><History size={14} /> Run history & diffs</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 xl:hidden" onClick={() => { S().set({ modal: "prices" }); setMoreOpen(false); }}><Receipt size={14} /> Cheap.dev price catalog</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 xl:hidden" onClick={() => { S().set({ modal: "templates" }); setMoreOpen(false); }}><LayoutTemplate size={14} /> Templates</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 xl:hidden" onClick={() => { S().set({ modal: "library" }); setMoreOpen(false); }}><FolderOpen size={14} /> Library</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 xl:hidden" onClick={() => { S().set({ modal: "reset" }); setMoreOpen(false); }}><Eraser size={14} /> Reset workflow</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 xl:hidden" onClick={() => { exportWf("json"); setMoreOpen(false); }}><FileDown size={14} /> Export workflow JSON</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 xl:hidden" onClick={() => { exportWf("yaml"); setMoreOpen(false); }}><FileDown size={14} /> Export workflow YAML</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 xl:hidden" onClick={() => { file.current?.click(); setMoreOpen(false); }}><Upload size={14} /> Import workflow JSON or YAML</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 sm:hidden" onClick={() => { S().setPanel({ open: !panel.open }); setMoreOpen(false); }}><PanelRight size={14} /> Toggle side panel</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 lg:hidden" onClick={() => { S().setPanel(panel.open && panel.tab === "downloads" ? { open: false } : { open: true, tab: "downloads" }); setMoreOpen(false); }}><FolderDown size={14} /> Finished files</button>
            <button className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-panel2 lg:hidden" onClick={() => { S().set({ modal: "shortcuts" }); setMoreOpen(false); }}><Keyboard size={14} /> Keyboard shortcuts</button>
          </div>
        )}
      </div>
      <AccountMenu />
      <button
        type="button"
        onClick={() => apiToken ? void refreshAccountBalance(true) : S().set({ modal: "key" })}
        aria-label={`Cheap.dev balance ${balanceLabel}${accountBalance.loading ? ", refreshing" : ""}. ${apiToken ? "Click to refresh." : "Add an API token to check."}`}
        title={balanceTitle}
        className="inline-flex h-7 min-w-0 items-center gap-1 rounded-lg border border-line bg-panel2 px-1.5 text-[11px] font-mono tabular-nums text-ink transition hover:border-accent sm:px-2"
      >
        {accountBalance.loading ? <Loader2 size={12} className="animate-spin" /> : <Wallet size={12} className="hidden sm:block" />}
        <span>{balanceLabel}</span>
      </button>
      <button
        onClick={() => S().set({ modal: "key" })}
        aria-label={keySet ? "Cheap.dev API token set" : "Add Cheap.dev API token"}
        title={keySet ? "Cheap.dev API token set — click to manage" : "Add Cheap.dev API token"}
        className={cx("flex h-8 items-center gap-1.5 rounded-lg border px-2 sm:px-2.5 text-xs font-medium transition", keySet ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/15" : "animate-pulse border-amber-500/40 bg-amber-500/10 text-amber-400")}
      >
        <KeyRound size={13} /> <span className="hidden sm:inline">{keySet ? "Token set" : "Add token"}</span>
      </button>
      <IconBtn
        className="hidden lg:grid"
        active={panel.open && panel.tab === "downloads"}
        onClick={() => S().setPanel(panel.open && panel.tab === "downloads" ? { open: false } : { open: true, tab: "downloads" })}
        title="Finished files — download outputs"
        aria-label="Finished files and downloads"
      ><FolderDown size={16} /></IconBtn>
      <IconBtn className="hidden lg:grid" onClick={() => S().set({ modal: "shortcuts" })} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><Keyboard size={16} /></IconBtn>
      <IconBtn className="hidden sm:grid" active={panel.open} onClick={() => S().setPanel({ open: !panel.open })} title="Toggle side panel" aria-label="Toggle side panel"><PanelRight size={16} /></IconBtn>
    </header>
  );
}
