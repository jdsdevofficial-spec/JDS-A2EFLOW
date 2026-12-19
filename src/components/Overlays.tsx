import { useEffect, useMemo, useRef, useState } from "react";
import { useReactFlow } from "@xyflow/react";
import { AlertTriangle, Check, CheckCircle2, Eye, EyeOff, ExternalLink, History, Info, ListOrdered, Loader2, Save, Search, Sparkles, Trash2, X, XCircle } from "lucide-react";
import { KIND_COLORS, library, retryCloudSync, saveStatus, subworkflowLibrary, subscribeSaveStatus, useStore } from "../lib/store";
import { resetSize, resetWorkflow } from "../lib/reset";
import { acknowledgeApiHost, DEFAULT_BASE, keyStorageMode, readStoredKey, testKey, isTrustedHost, parseHost } from "../lib/api";
import { TEMPLATES } from "../lib/templates";
import { ALL_ITEMS } from "./Sidebar";
import { MODELS } from "../lib/registry";
import { useAddNode } from "./Canvas";
import { Btn, IconBtn, Modal, cx, Kbd } from "./ui";
import { createDryRunPlan } from "../lib/dryRun";
import { viability } from "../lib/dormant";
import { diffRunSnapshots, snapshotDeltaCount } from "../lib/runSnapshots";
import { getDef } from "../lib/registry";
import { exactModelName } from "../lib/modelName";
import { formatUsd } from "../lib/usdPricing";
import { ResultView } from "./MediaView";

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
  const [persist, setPersist] = useState(() => keyStorageMode() !== "session");
  const [state, setState] = useState<{ kind: "idle" | "busy" | "ok" | "err"; msg?: string }>({ kind: "idle" });
  // The key goes to whatever host is in the box. A foreign host requires an
  // explicit "I understand"; an invalid URL cannot be saved at all.
  const validUrl = parseHost(url) !== null;
  const needsAck = validUrl && !isTrustedHost(url);
  const blocked = !validUrl || (needsAck && !ackForeign);
  const save = () => {
    if (blocked) return false;
    if (needsAck && !acknowledgeApiHost(url)) {
      setState({ kind: "err", msg: "Could not save this host approval in browser storage." });
      return false;
    }
    S().setApi(key, url, persist);
    return key.trim().length > 0;
  };
  const test = async () => {
    if (blocked) return;
    save();
    setState({ kind: "busy" });
    try {
      await testKey();
      setState({ kind: "ok", msg: "Connected — your key is valid." });
    } catch (e: any) {
      setState({ kind: "err", msg: e.message });
    }
  };
  return (
    <Modal title="Cheap.dev API token" onClose={() => S().set({ modal: null })} width={480}>
      <div className="space-y-4 p-5">
        <p className="text-xs leading-relaxed text-mute">
          Paste your Cheap.dev API token (starts with <code className="rounded bg-field px-1 py-0.5 font-mono text-ink">sk_</code>). Create one at <a href="https://cheap.dev/account/token" target="_blank" rel="noreferrer" className="text-ink underline">cheap.dev/account/token</a>, where you can also <b className="text-ink">rotate or revoke</b> it any time — a revoked token simply stops working here. The app keeps it only in this browser (below) and sends it only to the API host below; it never appears in logs, exports, or synced data.
        </p>
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-mute">API token</div>
          <div className="relative">
            <input autoFocus type={show ? "text" : "password"} className="a2e-field !h-10 !pr-10 font-mono" placeholder="sk_…" value={key} onChange={(e) => { setKey(e.target.value); setState({ kind: "idle" }); }} onKeyDown={(e) => e.key === "Enter" && void test()} spellCheck={false} />
            <button className="absolute right-2 top-1/2 -translate-y-1/2 text-mute hover:text-ink" onClick={() => setShow(!show)}>{show ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          </div>
          <label className="mt-2 flex items-start gap-2 text-[10px] leading-snug text-mute">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={persist}
              onChange={(e) => setPersist(e.target.checked)}
            />
            <span>
              <b className="text-ink">Remember on this device.</b> Uncheck for temporary storage: the token
              then lives in this tab&apos;s session only — it survives a refresh, never touches localStorage,
              and is gone when the browser closes.
            </span>
          </label>
        </div>
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-mute">API base URL</div>
          <input className="a2e-field font-mono" value={url} onChange={(e) => { setUrl(e.target.value); setAckForeign(false); }} spellCheck={false} />
          <button className="mt-1 text-[10px] text-mute underline hover:text-ink" onClick={() => { setUrl(DEFAULT_BASE); setAckForeign(false); }}>Reset to {DEFAULT_BASE}</button>
          {(() => {
            // The key is sent to whatever host is in this box — say so loudly
            // when it is not Cheap.dev's official API, and require an explicit ack.
            const host = parseHost(url);
            if (!host) {
              return (
                <p className="mt-1.5 text-[10px] leading-snug text-red-400">
                  Enter a valid absolute URL (for example {DEFAULT_BASE}).
                </p>
              );
            }
            if (!needsAck) return null;
            return (
              <>
                <p className="mt-1.5 text-[10px] leading-snug text-amber-400">
                  ⚠ This is not Cheap.dev&apos;s official API host (cheap.dev). Your API token
                  will be sent there — only continue if you trust it.
                </p>
                <label className="mt-1.5 flex items-start gap-2 text-[10px] leading-snug text-mute">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={ackForeign}
                    onChange={(e) => setAckForeign(e.target.checked)}
                  />
                  <span>
                    I understand my API key will be sent to{" "}
                    <span className="font-mono text-ink">{host}</span> and I trust this host.
                  </span>
                </label>
              </>
            );
          })()}
        </div>
        {state.kind !== "idle" && (
          <div className={cx("flex items-start gap-2 rounded-lg border p-2.5 text-xs", state.kind === "ok" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-300", state.kind === "err" && "border-red-500/30 bg-red-500/10 text-red-300", state.kind === "busy" && "border-line text-mute")}>
            {state.kind === "busy" ? <Loader2 size={14} className="animate-spin" /> : state.kind === "ok" ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
            {state.kind === "busy" ? "Checking key…" : state.msg}
          </div>
        )}
        <div className="flex items-center gap-2">
          <a href="https://cheap.dev/model" target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-mute hover:text-ink">API docs <ExternalLink size={11} /></a>
          <span className="flex-1" />
          {keyStorageMode() && (
            <Btn
              variant="danger"
              title="Forget the stored token on this browser — it is removed from both local stores and the app stops authenticating until you save a new one"
              onClick={() => { S().setApi("", url); setKey(""); setPersist(true); setState({ kind: "idle" }); S().toast("API token forgotten on this browser", "ok"); }}
            >
              Forget key
            </Btn>
          )}
          <Btn variant="subtle" onClick={() => void test()} disabled={!key.trim() || blocked}>Test</Btn>
          <Btn variant="primary" onClick={() => { if (save()) { S().set({ modal: null }); S().toast("Cheap.dev token saved", "ok"); } }} disabled={!key.trim() || blocked}><Check size={13} /> Save</Btn>
        </div>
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
      const est = def ? estimateModelUsd(def, n.data.params ?? {}) : null;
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
          {filtered.map(({ t, category: cat, estUsd, complete, modelCount }) => (
            <button
              key={t.id}
              onClick={() => {
                if (S().nodes.length && !confirm("Replace the current canvas with this template?")) return;
                S().load(t.build());
                S().set({ modal: null });
                setTimeout(() => rf.fitView({ padding: 0.15, duration: 500 }), 80);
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
          {Object.values(list).length === 0 && <div className="py-6 text-center text-xs text-mute">No saved workflows yet.</div>}
          {Object.values(list).map((wf) => (
            <div key={wf.name} className="flex items-center gap-2 rounded-lg border border-line bg-panel2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold">{wf.name}</div>
                <div className="text-[10px] text-mute">{wf.nodes.length} nodes · {wf.edges.length} connections</div>
              </div>
              <Btn variant="subtle" size="sm" onClick={() => { S().load(wf); S().set({ modal: null }); setTimeout(() => rf.fitView({ padding: 0.15, duration: 500 }), 80); }}>Open</Btn>
              <IconBtn onClick={() => { library.remove(wf.name); setList(library.list()); }}><Trash2 size={13} /></IconBtn>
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
          <div className="rounded-lg border border-dashed border-line py-8 text-center text-xs text-mute">No runs recorded yet. Start a model run to create the first snapshot.</div>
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
                    return `${label(id, run)}: ${outcome?.status ?? "pending"}${outcome?.error ? ` (${outcome.error})` : ""}`;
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
          <div className="rounded-lg border border-dashed border-line py-8 text-center text-xs text-mute">Select at least two model nodes on the canvas, then choose Compare results in the Inspector.</div>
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
                    {result?.results?.length ? <ResultView results={result.results} color={color} compact /> : <div className="py-8 text-center text-[10px] text-mute">No output yet</div>}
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
    <div className="fixed inset-0 z-[100] grid place-items-start justify-items-center bg-black/50 p-4 pt-[14vh] backdrop-blur-sm" onMouseDown={() => S().set({ modal: null })}>
      <div className="a2e-pop a2e-modal-surface w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="relative border-b border-line">
          <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
          <input
            autoFocus className="h-12 w-full bg-transparent pl-11 pr-4 text-sm outline-none placeholder:text-mute" placeholder="Add a node — try “seedance”, “kling”, “upscale”…" value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(list.length - 1, x + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              else if (e.key === "Enter") pick(i);
              else if (e.key === "Escape") S().set({ modal: null });
            }}
          />
        </div>
        <div ref={ref} className="max-h-[48vh] overflow-y-auto p-1.5">
          {list.map((it, n) => (
            <button key={it.key} data-i={n} onMouseEnter={() => setI(n)} onClick={() => pick(n)} className={cx("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left", n === i && "bg-panel2")}>
              <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg" style={{ background: `${it.color}24`, color: it.color }}>{it.icon}</div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-medium">{it.label}{it.badge && <span className="rounded-full px-1.5 text-[9px] font-semibold" style={{ background: `${it.color}22`, color: it.color }}>{it.badge}</span>}</div>
                <div className="truncate text-[11px] text-mute">{it.desc}</div>
              </div>
              {n === i && <span className="text-[10px] text-mute">↵</span>}
            </button>
          ))}
          {!list.length && <div className="py-8 text-center text-xs text-mute">Nothing matches.</div>}
        </div>
      </div>
    </div>
  );
}

/* ───────── Lightbox ───────── */
export function Lightbox() {
  const v = useStore((s) => s.viewer);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && useStore.getState().set({ viewer: null });
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  if (!v) return null;
  const close = () => useStore.getState().set({ viewer: null });
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/90 p-4 backdrop-blur sm:p-10" onClick={close}>
      <button className="absolute right-4 top-4 z-10 grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" onClick={close}><X size={18} /></button>
      {/*
        `max-h-full` resolves against a grid/flex track, which is how a 9:16 clip ended up
        taller than the window. This sizes against the viewport itself, minus the padding and
        the space the controls need, so a portrait video always fits with its controls visible.
      */}
      {v.type === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- dynamic preview media: arbitrary remote/blob URLs with runtime sizing, not LCP candidates
        <img
          src={v.url}
          alt=""
          className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] rounded-lg object-contain shadow-2xl sm:max-h-[calc(100dvh-5rem)] sm:max-w-[calc(100vw-5rem)]"
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <video
          src={v.url}
          controls
          autoPlay
          className="max-h-[calc(100dvh-4.5rem)] max-w-[calc(100vw-2rem)] rounded-lg sm:max-h-[calc(100dvh-6rem)] sm:max-w-[calc(100vw-5rem)]"
          onClick={(e) => e.stopPropagation()}
        />
      )}
    </div>
  );
}

/* ───────── Toasts ───────── */
export function Toasts() {
  const t = useStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed bottom-16 left-1/2 z-[130] flex -translate-x-1/2 flex-col items-center gap-2">
      {t.map((x) => (
        <div key={x.id} className={cx("a2e-pop a2e-toast pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border px-3.5 py-2 text-xs shadow-2xl backdrop-blur", x.kind === "ok" && "border-emerald-500/30 bg-emerald-950/90 text-emerald-200", x.kind === "err" && "border-red-500/30 bg-red-950/90 text-red-200", x.kind === "info" && "border-line bg-panel/95 text-ink")}>
          {x.kind === "ok" ? <CheckCircle2 size={14} /> : x.kind === "err" ? <XCircle size={14} /> : <Info size={14} />}
          <span className="break-words">{x.msg}</span>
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
          <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd> to search the {MODELS.length} models available through Cheap.dev.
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
