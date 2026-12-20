"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Search, Upload, X, Play, Square, KeyRound, ExternalLink, Sparkles, RefreshCw, Film, Image as ImageIcon, Headphones, Wrench, ShieldCheck, ChevronDown, SlidersHorizontal } from "lucide-react";
import { MODELS, defaultParams, getDef, normalizeParams, portMin, visibleFields, visiblePorts } from "@/lib/registry";
import { groupModels } from "@/lib/order";
import { FieldInput } from "@/components/fields";
import { Btn, Label } from "@/components/ui";
import { apiGateway, apiGatewayLabel, featurePricing, isCheapDevBaseUrl, uploadFile, type PriceTable } from "@/lib/api";
import { estimateA2eCreditsFromParams } from "@/lib/a2eCreditPricing";
import { estimateModelUsd } from "@/lib/modelSwitch";
import { formatCredits, formatUsd } from "@/lib/usdPricing";
import { useStore } from "@/lib/store";
import { runWorkspaceModel, workspaceCharge } from "@/lib/workspaceRun";
import type { FlowNode, Params, Result } from "@/lib/types";
import { ApiKeyModal, Toasts } from "@/components/Overlays";

const KIND_ICON = { video: Film, image: ImageIcon, audio: Headphones, tool: Wrench } as const;

export default function ModelsWorkspacePage() {
  const [selected, setSelected] = useState(MODELS[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const [params, setParams] = useState<Params>({});
  const [manual, setManual] = useState<Record<string, string[]>>({});
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [coins, setCoins] = useState<number>();
  const [runGateway, setRunGateway] = useState<"cheapdev" | "a2e" | "custom">("cheapdev");
  const [priceTable, setPriceTable] = useState<PriceTable | null>(null);
  const [pricingLoading, setPricingLoading] = useState(true);
  const [pricingError, setPricingError] = useState("");
  const [controller, setController] = useState<AbortController>();
  const modal = useStore((s) => s.modal);
  const baseUrl = useStore((s) => s.baseUrl);
  const setModal = (modal: "key") => useStore.setState({ modal });
  const def = getDef(selected);
  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groupModels(MODELS.filter((m) => !q || `${m.name} ${m.group} ${m.kind}`.toLowerCase().includes(q)));
  }, [search]);

  useEffect(() => {
    let current = true;
    if (!isCheapDevBaseUrl(baseUrl)) {
      setPriceTable(null);
      setPricingError(apiGateway(baseUrl) === "a2e"
        ? "A2E credit estimates are shown only for exact supported model and request matches; other variants remain unpriced."
        : `${apiGatewayLabel(baseUrl)} has no verified price catalog integrated. Check its own pricing before generation.`);
      setPricingLoading(false);
      return () => { current = false; };
    }
    setPricingLoading(true);
    featurePricing().then((table) => { if (current) { setPriceTable(table); setPricingError(""); } })
      .catch((error: any) => { if (current) setPricingError(error?.message ?? "Live price catalog unavailable."); })
      .finally(() => { if (current) setPricingLoading(false); });
    return () => { current = false; };
  }, [baseUrl]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("model");
    if (id && getDef(id)) setSelected(id);
  }, []);
  useEffect(() => {
    if (!def) return;
    setParams(defaultParams(def)); setManual({}); setResults([]); setCoins(undefined); setError(""); setStatus(""); setAdvanced(false);
    const url = new URL(window.location.href); url.searchParams.set("model", def.id); window.history.replaceState({}, "", url);
  }, [selected]);

  const resolved = def ? normalizeParams(def, params) : {};
  const ports = def ? visiblePorts(def, resolved) : [];
  const fields = def ? visibleFields(def, resolved) : [];
  const mainFields = fields.filter((field) => !field.adv);
  const advancedFields = fields.filter((field) => field.adv);
  const promptPort = ports.find((port) => port.id === "prompt");
  const prompt = promptPort?.textKey ? String(resolved[promptPort.textKey] ?? "") : "";
  const estimate = def && isCheapDevBaseUrl(baseUrl) ? estimateModelUsd(def, resolved, priceTable) : null;
  const a2eEstimate = def && apiGateway(baseUrl) === "a2e"
    ? estimateA2eCreditsFromParams(def, resolved, (manual.images ?? manual.image ?? []).length, manual)
    : null;

  async function refreshPricing() {
    if (!isCheapDevBaseUrl(baseUrl)) return;
    setPricingLoading(true); setPricingError("");
    try { setPriceTable(await featurePricing(true)); }
    catch (error: any) { setPricingError(error?.message ?? "Live price catalog unavailable."); }
    finally { setPricingLoading(false); }
  }

  function patchParams(patch: Params) { setParams((current) => ({ ...current, ...patch })); }
  async function attachFile(portId: string, file?: File) {
    if (!file) return;
    setError("");
    try { const url = await uploadFile(file); setManual((old) => ({ ...old, [portId]: [...(old[portId] ?? []), url] })); }
    catch (e: any) { setError(e?.message ?? "Upload failed."); }
  }
  async function run() {
    if (!def) return;
    if (apiGateway(baseUrl) === "a2e" && !a2eEstimate) {
      setError("This A2E model or mode has no exact published credit-rate match. A2E Flow did not send the request.");
      return;
    }
    if (!isCheapDevBaseUrl(baseUrl)) {
      const warning = apiGatewayLabel(baseUrl) === "A2E.ai"
        ? "A2E Flow shows published credits only for exact supported A2E model/request matches; other requests remain unpriced. Check the provider rate. Continue with this potentially billable request?"
        : `${apiGatewayLabel(baseUrl)} has no verified price catalog integrated. Check the provider rate. Continue with this potentially billable request?`;
      if (!window.confirm(warning)) return;
    }
    const node: FlowNode = { id: `ws:${def.id}`, type: "model", position: { x: 0, y: 0 }, data: { modelId: def.id, title: def.name, params: resolved, manual } } as FlowNode;
    const ac = new AbortController(); setRunGateway(apiGateway(baseUrl)); setController(ac); setBusy(true); setError(""); setStatus("Submitting…"); setResults([]); setCoins(undefined);
    try { const out = await runWorkspaceModel(node, ac.signal, (message) => setStatus(message || "Processing…")); setResults(out.results); setCoins(out.coins); setStatus("Complete"); }
    catch (e: any) { if (e?.name === "AbortError") setStatus("Stopped"); else { setError(e?.message ?? "Run failed."); setStatus(""); } }
    finally { setBusy(false); setController(undefined); }
  }

  return <main className="min-h-screen bg-canvas text-ink">
    <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3"><Link href="/dashboard" className="flex shrink-0 items-center gap-1.5 text-xs text-mute hover:text-ink sm:gap-2 sm:text-sm"><ArrowLeft size={16}/> Dashboard</Link><span className="text-line">/</span><strong className="min-w-0 truncate text-xs sm:text-sm">Single-model workspace</strong></div>
      <Btn className="shrink-0" onClick={() => setModal("key")}><KeyRound size={14}/><span className="sm:hidden">API token</span><span className="hidden sm:inline">Manage API token</span></Btn>
    </header>
    <div className="mx-auto max-w-[1500px] px-4 md:px-6">
      <div className="flex items-end justify-between gap-4 py-6 md:py-8"><div><div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-accent/5 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.16em] text-accent"><Sparkles size={11}/> One model. One focused run.</div><h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Model workspace</h1><p className="mt-1 text-sm text-mute">Choose a model, add your inputs, review the available pricing information, then run through your selected API gateway.</p></div><div className="hidden items-center gap-2 text-[11px] text-mute sm:flex"><ShieldCheck size={14} className="text-emerald-500"/> Your saved canvas is untouched</div></div>
      <div className="grid min-h-0 grid-cols-1 overflow-hidden rounded-2xl border border-line bg-panel md:min-h-[calc(100vh-11rem)] md:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="border-b border-line bg-panel/70 p-4 md:border-b-0 md:border-r">
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-line bg-canvas px-3 py-2.5"><Search size={15} className="shrink-0 text-mute"/><input className="w-full bg-transparent text-sm outline-none" placeholder="Search all models" value={search} onChange={(e) => setSearch(e.target.value)}/><span className="text-[10px] text-mute">{MODELS.length}</span></div>
        <div className="mb-3 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[.16em] text-mute"><SlidersHorizontal size={12}/> Browse by provider</div>
        <div className="a2e-model-list space-y-5 overflow-auto pr-1">{groups.map((g) => <section key={g.group}><div className="mb-1.5 flex items-center justify-between px-2 text-[10px] font-semibold uppercase tracking-widest text-mute"><span>{g.group}</span><span className="font-mono">{g.models.length}</span></div><div className="space-y-0.5">{g.models.map((m) => { const Icon = KIND_ICON[m.kind]; return <button key={m.id} onClick={() => setSelected(m.id)} className={`group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${selected === m.id ? "bg-accent/10 text-accent ring-1 ring-inset ring-accent/15" : "text-ink hover:bg-canvas"}`}><span className={`grid h-7 w-7 shrink-0 place-items-center rounded-md ${selected === m.id ? "bg-accent/10" : "bg-canvas text-mute group-hover:text-ink"}`}><Icon size={14}/></span><span className="min-w-0 flex-1 truncate text-xs font-medium">{m.name}</span>{selected === m.id && <span className="h-1.5 w-1.5 rounded-full bg-accent"/>}</button>; })}</div></section>)}</div>
      </aside>
      <section className="mx-auto w-full max-w-4xl p-3 sm:p-5 md:p-8">
        {def && <><div className="mb-7 flex items-start gap-4"><div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-accent/15 bg-gradient-to-br from-accent/15 to-accent/5 text-accent shadow-sm">{(() => { const Icon = KIND_ICON[def.kind]; return <Icon size={24}/>; })()}</div><div className="min-w-0 flex-1"><div className="mb-1 flex flex-wrap items-center gap-2"><span className="text-[10px] font-semibold uppercase tracking-wider text-accent">{def.group}</span><span className="text-line">·</span><span className="text-[10px] capitalize text-mute">{def.kind} model</span>{def.badge && <span className="rounded-full border border-line px-2 py-0.5 text-[9px] font-semibold text-mute">{def.badge}</span>}</div><h2 className="text-2xl font-semibold tracking-tight">{def.name}</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-mute">{def.desc}</p></div></div>
          <div className="space-y-5 rounded-2xl border border-line bg-panel p-3 shadow-sm sm:space-y-6 sm:p-5 md:p-6">
            {promptPort && <label className="block"><span className="mb-2 flex items-center justify-between text-sm font-semibold"><span>{promptPort.label}</span><span className="text-[10px] font-normal text-mute">{portMin(promptPort, resolved) > 0 ? "Required" : "Optional"} · {prompt.length.toLocaleString()} characters</span></span><textarea className="min-h-36 w-full resize-y rounded-xl border border-line bg-canvas p-4 text-sm leading-6 outline-none transition placeholder:text-mute/60 focus:border-accent focus:ring-2 focus:ring-accent/10" placeholder={promptPort.placeholder ?? "Describe what you want to create…"} value={prompt} onChange={(e) => promptPort.textKey && patchParams({ [promptPort.textKey]: e.target.value })}/></label>}
            {ports.filter((port) => port.id !== "prompt" && !port.textKey && !(Array.isArray(port.type) ? port.type : [port.type]).includes("text")).map((port) => <div key={port.id}><div className="mb-2 flex justify-between"><span className="text-sm font-semibold">{port.label}</span><span className="text-xs text-mute">{portMin(port, resolved) > 0 ? "Required" : "Optional"} · up to {String(typeof port.max === "function" ? port.max(resolved) : port.max)}</span></div><label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line bg-canvas p-4 text-sm text-mute hover:border-accent"><Upload size={16}/> Upload or choose file<input className="hidden" type="file" accept={(Array.isArray(port.type) ? port.type : [port.type]).map((t) => t === "image" ? "image/*" : t === "video" ? "video/*" : "audio/*").join(",")} onChange={(e) => { void attachFile(port.id, e.target.files?.[0]); e.currentTarget.value = ""; }}/></label>{(manual[port.id] ?? []).map((url, i) => <div key={url} className="mt-2 flex items-center justify-between rounded-md bg-canvas px-3 py-2 text-xs"><span className="truncate">{url.split("/").pop()}</span><button onClick={() => setManual((old) => ({ ...old, [port.id]: old[port.id].filter((_, n) => n !== i) }))}><X size={14}/></button></div>)}</div>)}
            {ports.filter((port) => port.textKey && port.id !== promptPort?.id).map((port) => <label key={port.id} className="block"><span className="mb-2 block text-sm font-semibold">{port.label}</span><textarea className="min-h-20 w-full rounded-lg border border-line bg-canvas p-3 text-sm" value={String(resolved[port.textKey!] ?? "")} onChange={(e) => patchParams({ [port.textKey!]: e.target.value })}/></label>)}
            {mainFields.length > 0 && <div><Label>Settings</Label><div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">{mainFields.map((field) => <FieldInput key={field.key} field={field} params={resolved} onChange={patchParams}/>)}</div></div>}
            {advancedFields.length > 0 && <div><button className="text-sm font-semibold text-mute hover:text-ink" onClick={() => setAdvanced(!advanced)}>{advanced ? "Hide" : "Show"} advanced settings ({advancedFields.length})</button>{advanced && <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">{advancedFields.map((field) => <FieldInput key={field.key} field={field} params={resolved} onChange={patchParams}/>)}</div>}</div>}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-canvas p-4"><div className="flex min-w-0 items-center gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent"><Sparkles size={17}/></div><div className="min-w-0"><div className="flex items-center gap-2"><div className="text-[9px] font-semibold uppercase tracking-[.15em] text-mute">{isCheapDevBaseUrl(baseUrl) ? "Live USD estimate" : apiGateway(baseUrl) === "a2e" ? "A2E published credit estimate" : `${apiGatewayLabel(baseUrl)} · no verified estimate`}</div><span className={`h-1.5 w-1.5 rounded-full ${isCheapDevBaseUrl(baseUrl) || a2eEstimate ? "bg-emerald-500" : "bg-amber-500"}`} title={isCheapDevBaseUrl(baseUrl) ? "Uses the latest available Cheap.dev USD price catalog" : a2eEstimate ? "Uses a matching published A2E credit rate" : "No exact published price match for this request"}/></div><div className="mt-0.5 text-lg font-semibold">{estimate ? formatUsd(estimate.totalUsd) : a2eEstimate ? formatCredits(a2eEstimate.credits) : pricingLoading ? "Checking catalog…" : "Not available"}</div><div className="max-w-[450px] truncate text-[10px] text-mute" title={estimate?.basisNote ?? pricingError}>{estimate?.basisNote ?? a2eEstimate?.basis ?? (pricingError || apiGateway(baseUrl) === "a2e" ? pricingError : "Updates automatically when you change model settings · final charge may vary")}</div>{isCheapDevBaseUrl(baseUrl) && <button onClick={() => void refreshPricing()} disabled={pricingLoading} className="mt-1 inline-flex items-center gap-1 text-[9px] font-semibold text-accent disabled:opacity-50"><RefreshCw size={10} className={pricingLoading ? "animate-spin" : ""}/> Refresh rates</button>}</div></div>{busy ? <Btn variant="danger" onClick={() => controller?.abort()}><Square size={14}/> Stop run</Btn> : <Btn variant="primary" onClick={run} disabled={apiGateway(baseUrl) === "a2e" && !a2eEstimate} title={apiGateway(baseUrl) === "a2e" && !a2eEstimate ? "No exact published A2E credit rate for this model/mode; request is not sent" : undefined}><Play size={14}/> Generate</Btn>}</div>
            {status && <div className="text-sm text-mute">{status}</div>}{error && <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 text-sm text-red-600">{error}</div>}
          </div>
          {results.length > 0 && <section className="mt-8"><div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-bold">Results</h2>{coins != null && <span className="text-sm text-mute">Charged {runGateway === "a2e" ? formatCredits(coins) : runGateway === "custom" ? `${coins.toLocaleString()} provider units (reported)` : formatUsd(workspaceCharge(coins)!)}</span>}</div><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{results.map((result, i) => <article key={`${result.url ?? result.text}-${i}`} className="overflow-hidden rounded-xl border border-line bg-panel">{result.url && (result.type === "image" ? <img src={result.url} alt="Generated result" className="max-h-96 w-full object-contain"/> : result.type === "video" ? <video src={result.url} controls className="w-full"/> : result.type === "audio" ? <div className="p-4"><audio src={result.url} controls className="w-full"/></div> : null)}{result.text && <p className="whitespace-pre-wrap p-4 text-sm">{result.text}</p>}{result.url && <a href={result.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 border-t border-line px-4 py-3 text-xs text-accent">Open/download <ExternalLink size={12}/></a>}</article>)}</div></section>}
        </>}
      </section>
      </div>
    </div>
    {modal === "key" && <ApiKeyModal/>}<Toasts/>
  </main>;
}
