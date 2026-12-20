import { useEffect, useMemo, useState } from "react";
import { apiGatewayLabel, isCheapDevBaseUrl } from "../lib/api";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Clapperboard, Download, FileJson, FileText, Info, Loader2, Play, Sparkles, Terminal } from "lucide-react";
import { useStore } from "../lib/store";
import { auditWorkflow } from "../lib/audit";
import { optimizeRoutes, type RouteProfile } from "../lib/routeOptimizer";
import { buildEdlJson, buildFfmpegConcat, collectStoryboardClips, exportStoryboardWebm, formatSrt, type StoryboardAudioTrack, type StoryboardClip, type StoryboardPlan } from "../lib/storyboard";
import { formatUsd } from "../lib/usdPricing";
import { measurePrevizMetrics } from "../lib/previzMetrics";
import { Modal } from "./ui";
import { Btn, cx } from "./ui";

function isPublicHttpsAssetUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (url.protocol !== "https:" || url.username || url.password || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
    if (/^(10\.|127\.|192\.168\.|169\.254\.)/.test(host)) return false;
    const match = /^172\.(\d+)\./.exec(host);
    if (match && Number(match[1]) >= 16 && Number(match[1]) <= 31) return false;
    if (host === "::1" || /^(fc|fd|fe80):/i.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

function downloadText(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ───────── Storyboard Timeline & Zero-Install Browser Export ───────── */
export function StoryboardModal() {
  const S = useStore.getState;
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const runtime = useStore((s) => s.runtime);
  const previzScene = useStore((s) => s.previzScene);
  const shotMetrics = useMemo(() => measurePrevizMetrics(previzScene, nodes, runtime), [previzScene, nodes, runtime]);
  const frames = useMemo(() => nodes.filter((n) => n.type === "frame"), [nodes]);
  const initialFrameId = useStore((s) => s.storyboardFrameId);
  const savedPlan = useStore((s) => s.storyboardPlan);
  const [frameId, setFrameId] = useState<string>(() => savedPlan?.frameId ?? initialFrameId ?? "");
  const baseClips = useMemo(
    () => collectStoryboardClips(nodes, edges, runtime, frameId || undefined),
    [nodes, edges, runtime, frameId],
  );
  const [order, setOrder] = useState<string[]>(() => savedPlan?.order ?? []);
  const [durations, setDurations] = useState<Record<string, number>>(() => savedPlan?.durations ?? {});
  const [sourceInSec, setSourceInSec] = useState<Record<string, number>>(() => savedPlan?.sourceInSec ?? {});
  const [audioTracks, setAudioTracks] = useState<StoryboardAudioTrack[]>(() => savedPlan?.audioTracks ?? []);
  const [audioUrlDraft, setAudioUrlDraft] = useState("");
  const [audioStartDraft, setAudioStartDraft] = useState("0");
  const [burnCaptions, setBurnCaptions] = useState(() => savedPlan?.burnCaptions ?? true);
  const [aspect, setAspect] = useState<"9:16" | "16:9">(() => savedPlan?.aspect ?? "9:16");
  const [activeIdx, setActiveIdx] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null);

  const clips: StoryboardClip[] = useMemo(() => {
    const byId = new Map(baseClips.map((c) => [c.id, c]));
    const orderedIds = order.length ? [...order.filter((id) => byId.has(id)), ...baseClips.map((c) => c.id).filter((id) => !order.includes(id))] : baseClips.map((c) => c.id);
    return orderedIds.map((id) => {
      const c = byId.get(id)!;
      const sourceIn = c.kind === "video" ? Math.max(0, sourceInSec[id] ?? 0) : 0;
      const baseDuration = durations[id] ?? c.durationSec;
      return { ...c, sourceInSec: sourceIn, sourceDurationSec: c.durationSec, durationSec: Math.max(0.5, Math.min(baseDuration, c.durationSec - sourceIn)) };
    });
  }, [baseClips, order, durations]);

  const totalSec = clips.reduce((s, c) => s + c.durationSec, 0);
  const current = clips[Math.min(activeIdx, Math.max(0, clips.length - 1))];

  useEffect(() => {
    const plan: StoryboardPlan = { frameId: frameId || undefined, order, durations, sourceInSec, audioTracks, aspect, burnCaptions };
    S().setStoryboardPlan(plan);
  }, [frameId, order, durations, sourceInSec, audioTracks, aspect, burnCaptions, S]);

  const linkedShotRuns = useMemo(() => nodes
    .filter((node) => node.type === "model" && node.data.previzShotId)
    .map((node) => ({ node, runtimeState: runtime[node.id] }))
    .filter(({ runtimeState }) => !runtimeState?.results?.length)
    .map(({ node, runtimeState }) => ({ id: node.id, label: String(node.data.title || node.data.previzShotId), status: runtimeState?.status ?? "not submitted", message: runtimeState?.error ?? runtimeState?.message }))
  , [nodes, runtime]);

  const addAudioTrack = () => {
    const url = audioUrlDraft.trim();
    if (!isPublicHttpsAssetUrl(url)) { S().toast("Use a public HTTPS audio URL without credentials or a local-network hostname.", "err"); return; }
    const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `audio-${Date.now()}`;
    setAudioTracks((tracks) => [...tracks, { id, url, label: `Audio ${tracks.length + 1}`, startSec: Math.max(0, Number(audioStartDraft) || 0), gain: 1 }]);
    setAudioUrlDraft("");
  };

  const move = (idx: number, dir: -1 | 1) => {
    const ids = clips.map((c) => c.id);
    const next = idx + dir;
    if (next < 0 || next >= ids.length) return;
    [ids[idx], ids[next]] = [ids[next], ids[idx]];
    setOrder(ids);
    setActiveIdx(next);
  };

  const handleExportWebm = async () => {
    setExporting(true);
    setProgress({ pct: 0, label: "Starting browser recorder…" });
    try {
      const dims = aspect === "9:16" ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
      const blob = await exportStoryboardWebm(clips, {
        ...dims,
        burnCaptions,
        audioTracks,
        onProgress: (pct, label) => setProgress({ pct, label }),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `a2e-storyboard-${aspect.replace(":", "x")}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      S().toast("Storyboard WebM exported", "ok");
    } catch (e: any) {
      S().toast(e?.message ?? "Export failed", "err");
    } finally {
      setExporting(false);
      setProgress(null);
    }
  };

  return (
    <Modal title="Storyboard timeline & export" onClose={() => S().set({ modal: null })} width={820}>
      <div className="space-y-4 p-3 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select
              className="a2e-field !h-8 !w-full !min-w-0 text-xs sm:!w-auto sm:!min-w-[180px]"
              value={frameId}
              onChange={(e) => { setFrameId(e.target.value); setOrder([]); setActiveIdx(0); }}
            >
              <option value="">All completed nodes ({collectStoryboardClips(nodes, edges, runtime).length})</option>
              {frames.map((f) => (
                <option key={f.id} value={f.id}>{String(f.data.title || "Group")}</option>
              ))}
            </select>
            <span className="font-mono text-[11px] text-mute">{clips.length} clips · {totalSec.toFixed(1)}s</span>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select className="a2e-field !h-8 !w-full !min-w-0 text-xs sm:!w-auto" value={aspect} onChange={(e) => setAspect(e.target.value as "9:16" | "16:9")}>
              <option value="9:16">9:16 Vertical (720×1280)</option>
              <option value="16:9">16:9 Landscape (1280×720)</option>
            </select>
            <label className="flex items-center gap-1.5 text-xs text-mute">
              <input type="checkbox" checked={burnCaptions} onChange={(e) => setBurnCaptions(e.target.checked)} />
              Burn captions
            </label>
          </div>
        </div>

        {linkedShotRuns.length > 0 && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-[10px]">
            <div className="mb-1 font-semibold text-amber-200">Shot runs not yet complete ({linkedShotRuns.length})</div>
            <div className="space-y-1">{linkedShotRuns.map((run) => <div key={run.id} className="flex items-center gap-2 text-mute"><span className="min-w-0 flex-1 truncate">{run.label}</span><span className="font-mono">{run.status}</span>{run.message && <span className="max-w-[45%] truncate text-amber-200/80" title={run.message}>{run.message}</span>}</div>)}</div>
            <div className="mt-1 text-[9px] text-mute">Pending and failed clips remain in their shot/run records; only completed media can be previewed or exported.</div>
          </div>
        )}

        {clips.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-panel2/40 py-12 text-center text-xs text-mute">
            <Clapperboard size={24} className="mx-auto mb-2 opacity-50" />
            Run one or more video/image nodes first — completed shots appear here automatically for preview, SRT subtitles, and export.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
            <div className="space-y-2">
              <div className="overflow-hidden rounded-xl border border-line bg-black">
                {current?.kind === "video" ? (
                  <video key={`${current.url}:${current.sourceInSec ?? 0}`} src={current.url} poster={current.cover} controls playsInline onLoadedMetadata={(e) => { if ((current.sourceInSec ?? 0) > 0) e.currentTarget.currentTime = current.sourceInSec!; }} className="mx-auto max-h-[300px] w-full object-contain" />
                ) : current ? (
                  // eslint-disable-next-line @next/next/no-img-element -- storyboard preview of dynamic shot URL
                  <img src={current.url} alt="" className="mx-auto max-h-[300px] w-full object-contain" />
                ) : null}
              </div>
              {current && (
                <div className="rounded-lg border border-line bg-panel2/50 p-2.5 text-[11px]">
                  <div className="font-semibold text-ink">{current.title}</div>
                  <div className="mt-0.5 line-clamp-2 text-mute">{current.caption || "No prompt caption"}</div>
                </div>
              )}
            </div>

            <div className="max-h-[360px] space-y-1.5 overflow-y-auto pr-1">
              {clips.map((clip, i) => (
                <div
                  key={clip.id}
                  onClick={() => setActiveIdx(i)}
                  className={cx(
                    "flex cursor-pointer items-center gap-2 rounded-lg border p-2 transition",
                    i === activeIdx ? "border-accent bg-accent/10" : "border-line bg-panel2/40 hover:border-line2",
                  )}
                >
                  <span className="w-5 shrink-0 font-mono text-[10px] text-mute">#{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium">{clip.title}</div>
                    <div className="truncate text-[10px] text-mute">{clip.kind} · {clip.caption || "—"}</div>
                  </div>
                  {clip.kind === "video" && <label className="flex items-center gap-1 text-[8px] text-mute" title="Source trim-in time in seconds">In
                    <input type="number" min={0} max={Math.max(0, (clip.sourceDurationSec ?? clip.durationSec) - 0.5)} step={0.1} value={clip.sourceInSec ?? 0} onClick={(e) => e.stopPropagation()} onChange={(e) => setSourceInSec((current) => ({ ...current, [clip.id]: Math.min(Math.max(0, (clip.sourceDurationSec ?? clip.durationSec) - 0.5), Math.max(0, Number(e.target.value) || 0)) }))} className="a2e-field !h-6 !w-12 !px-1 text-center font-mono text-[9px]" />
                  </label>}
                  <label className="flex items-center gap-1 text-[8px] text-mute" title="Timeline duration in seconds">Dur
                    <input
                      type="number"
                      min={0.5}
                      max={30}
                      step={0.5}
                      value={clip.durationSec}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setDurations((d) => ({ ...d, [clip.id]: Math.max(0.5, Number(e.target.value) || 1) }))}
                      className="a2e-field !h-6 !w-12 !px-1 text-center font-mono text-[9px]"
                    />
                  </label>
                  <div className="flex flex-col gap-0.5">
                    <button type="button" onClick={(e) => { e.stopPropagation(); move(i, -1); }} className="rounded border border-line p-0.5 text-mute hover:text-ink" title="Move earlier"><ArrowUp size={10} /></button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); move(i, 1); }} className="rounded border border-line p-0.5 text-mute hover:text-ink" title="Move later"><ArrowDown size={10} /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <section className="space-y-2 rounded-lg border border-line bg-panel2/40 p-2.5">
          <div className="flex items-center justify-between"><div className="text-[11px] font-semibold text-ink">Audio tracks ({audioTracks.length})</div><div className="text-[9px] text-mute">Placed by timeline start · gain 0–2×</div></div>
          {audioTracks.map((track) => <div key={track.id} className="flex flex-wrap items-center gap-2 rounded border border-line bg-panel p-1.5">
            <input aria-label="Audio track label" value={track.label} onChange={(e) => setAudioTracks((all) => all.map((item) => item.id === track.id ? { ...item, label: e.target.value } : item))} className="a2e-field !h-7 min-w-0 basis-28 flex-1 text-[10px]" />
            <span className="max-w-[220px] truncate text-[9px] text-mute" title={track.url}>{track.url}</span>
            <label className="flex items-center gap-1 text-[8px] text-mute">Start
              <input aria-label="Audio track start time" type="number" min={0} step={0.5} value={track.startSec} onChange={(e) => setAudioTracks((all) => all.map((item) => item.id === track.id ? { ...item, startSec: Math.max(0, Number(e.target.value) || 0) } : item))} className="a2e-field !h-6 !w-14 !px-1 text-center text-[9px]" />
            </label>
            <label className="flex items-center gap-1 text-[8px] text-mute">Gain
              <input aria-label="Audio track gain" type="number" min={0} max={2} step={0.1} value={track.gain} onChange={(e) => setAudioTracks((all) => all.map((item) => item.id === track.id ? { ...item, gain: Math.max(0, Math.min(2, Number(e.target.value) || 0)) } : item))} className="a2e-field !h-6 !w-12 !px-1 text-center text-[9px]" />
            </label>
            <button type="button" onClick={() => setAudioTracks((all) => all.filter((item) => item.id !== track.id))} className="rounded px-1.5 py-1 text-[9px] text-danger">Remove</button>
          </div>)}
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Audio URL" value={audioUrlDraft} onChange={(e) => setAudioUrlDraft(e.target.value)} placeholder="https://… audio URL" className="a2e-field !h-7 min-w-0 w-full flex-1 text-[10px]" />
            <label className="flex items-center gap-1 text-[8px] text-mute">Start
              <input aria-label="New audio track start time" type="number" min={0} step={0.5} value={audioStartDraft} onChange={(e) => setAudioStartDraft(e.target.value)} className="a2e-field !h-7 !w-14 !px-1 text-center text-[9px]" />
            </label>
            <Btn variant="subtle" onClick={addAudioTrack}>Add audio</Btn>
          </div>
          <p className="text-[9px] text-mute">Audio URLs are fetched for browser WebM mixing and must permit CORS. EDL retains URL and placement metadata; the FFmpeg manifest does not bundle remote audio files.</p>
        </section>

        {progress && (
          <div className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-ink">
            <div className="flex items-center gap-2"><Loader2 size={13} className="animate-spin text-accent" /> {progress.label} ({progress.pct}%)</div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
          <Btn variant="subtle" onClick={() => downloadText(JSON.stringify({ generatedAt: new Date().toISOString(), project: useStore.getState().name, metrics: shotMetrics }, null, 2), "shot-metrics.json", "application/json")}><FileJson size={13} /> Metrics JSON</Btn>
          <Btn variant="subtle" disabled={!clips.length} onClick={() => downloadText(formatSrt(clips), "storyboard.srt", "text/plain;charset=utf-8")}><FileText size={13} /> Download .SRT</Btn>
          <Btn variant="subtle" disabled={!clips.length} onClick={() => downloadText(buildFfmpegConcat(clips), "storyboard-ffmpeg.txt", "text/plain;charset=utf-8")}><Terminal size={13} /> FFmpeg manifest</Btn>
          <Btn variant="subtle" disabled={!clips.length} onClick={() => downloadText(buildEdlJson(clips, "Storyboard Cut", audioTracks), "storyboard-edl.json", "application/json")}><FileJson size={13} /> EDL .JSON</Btn>
          <Btn variant="primary" disabled={!clips.length || exporting} onClick={() => void handleExportWebm()}>
            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Export .WebM
          </Btn>
        </div>
      </div>
    </Modal>
  );
}

/* ───────── Wiring & Cost Auditor ───────── */
export function AuditModal() {
  const S = useStore.getState;
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const runtime = useStore((s) => s.runtime);
  const report = useMemo(() => auditWorkflow(nodes, edges, runtime), [nodes, edges, runtime]);

  const focusNode = (nodeId: string) => {
    S().set({
      nodes: S().nodes.map((n) => ({ ...n, selected: n.id === nodeId })),
      modal: null,
      panel: { open: true, tab: "inspect" },
    });
  };

  return (
    <Modal title="Wiring & cost audit" onClose={() => S().set({ modal: null })} width={640}>
      <div className="space-y-4 p-5">
        <div className="grid grid-cols-4 gap-2 text-center">
          <div className="rounded-xl border border-line bg-panel2/50 p-2.5">
            <div className="text-[10px] uppercase text-mute">Errors</div>
            <div className={cx("text-lg font-bold", report.errors ? "text-danger" : "text-ok")}>{report.errors}</div>
          </div>
          <div className="rounded-xl border border-line bg-panel2/50 p-2.5">
            <div className="text-[10px] uppercase text-mute">Warnings</div>
            <div className={cx("text-lg font-bold", report.warnings ? "text-warn" : "text-ink")}>{report.warnings}</div>
          </div>
          <div className="rounded-xl border border-line bg-panel2/50 p-2.5">
            <div className="text-[10px] uppercase text-mute">Est. Total</div>
            <div className="font-mono text-lg font-bold text-ink">{formatUsd(report.totalUsd)}</div>
          </div>
          <div className="rounded-xl border border-line bg-panel2/50 p-2.5">
            <div className="text-[10px] uppercase text-mute">Unpriced</div>
            <div className={cx("text-lg font-bold", report.unpricedCount ? "text-warn" : "text-ok")}>{report.unpricedCount}</div>
          </div>
        </div>

        {report.items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-ok/30 bg-ok-soft py-8 text-sm text-ok">
            <CheckCircle2 size={18} /> All nodes pass wiring, prompt-limit, and live-pricing checks.
          </div>
        ) : (
          <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
            {report.items.map((item) => {
              const Icon = item.severity === "error" ? AlertTriangle : item.severity === "warn" ? AlertTriangle : Info;
              const cls = item.severity === "error" ? "border-danger/35 bg-danger-soft text-danger" : item.severity === "warn" ? "border-warn/35 bg-warn-soft text-warn" : "border-line bg-panel2/40 text-mute";
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => focusNode(item.nodeId)}
                  className={cx("flex w-full items-start gap-2.5 rounded-xl border p-3 text-left transition hover:brightness-110", cls)}
                >
                  <Icon size={14} className="mt-0.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink">{item.nodeTitle}</span>
                      <span className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[9px] uppercase">{item.code.replace("_", " ")}</span>
                    </div>
                    <div className="mt-0.5 text-[11px]">{item.message}</div>
                    {item.fixHint && <div className="mt-1 text-[10px] opacity-80">Fix: {item.fixHint}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ───────── Budget-Aware Hybrid Route Optimizer ───────── */
export function RouteOptimizerModal() {
  const S = useStore.getState;
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const runtime = useStore((s) => s.runtime);
  const baseUrl = useStore((s) => s.baseUrl);
  const defaultBudget = useStore((s) => s.settings.maxRunBudgetUsd ?? 0);
  const [profile, setProfile] = useState<RouteProfile>("balanced");
  const [maxBudget, setMaxBudget] = useState<string>(defaultBudget > 0 ? String(defaultBudget) : "");
  const parsedBudget = Number(maxBudget) > 0 ? Number(maxBudget) : undefined;

  const plan = useMemo(
    () => isCheapDevBaseUrl(baseUrl)
      ? optimizeRoutes(nodes, edges, runtime, profile, { scope: "all", maxBudgetUsd: parsedBudget })
      : { profile, targetCount: 0, pricedBeforeCount: 0, beforeUsd: 0, afterUsd: 0, savingsUsd: 0, savingsPct: 0, maxBudgetUsd: parsedBudget, withinBudget: true, changes: [] },
    [nodes, edges, runtime, profile, parsedBudget, baseUrl],
  );

  return (
    <Modal title="Hybrid route optimizer (live USD)" onClose={() => S().set({ modal: null })} width={680}>
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-lg border border-line bg-field p-0.5">
            {([
              ["budget", "Draft / Cheapest"],
              ["balanced", "Balanced hybrid"],
              ["hero", "Hero flagship"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setProfile(key)}
                className={cx("rounded-md px-3 py-1.5 text-xs font-medium transition", profile === key ? "bg-accent text-white" : "text-mute hover:text-ink")}
              >
                {label}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs text-mute">
            Budget cap ($)
            <input
              type="number"
              min={0}
              step={0.1}
              placeholder="Optional"
              value={maxBudget}
              onChange={(e) => setMaxBudget(e.target.value)}
              className="a2e-field !h-8 !w-24 font-mono text-xs"
            />
          </label>
        </div>

        {!isCheapDevBaseUrl(baseUrl) && <div role="status" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200">The optimizer uses Cheap.dev&apos;s live USD catalog. {apiGatewayLabel(baseUrl)} is selected, so route comparisons and automatic swaps are disabled rather than using rates from another provider.</div>}

        <div className="grid grid-cols-1 gap-2 text-center min-[420px]:grid-cols-3">
          <div className="rounded-xl border border-line bg-panel2/50 p-3">
            <div className="text-[10px] uppercase text-mute">Before</div>
            <div className="font-mono text-base font-bold text-ink">{formatUsd(plan.beforeUsd)}</div>
          </div>
          <div className="rounded-xl border border-line bg-panel2/50 p-3">
            <div className="text-[10px] uppercase text-mute">After</div>
            <div className={cx("font-mono text-base font-bold", plan.withinBudget ? "text-ok" : "text-danger")}>{formatUsd(plan.afterUsd)}</div>
          </div>
          <div className="rounded-xl border border-line bg-panel2/50 p-3">
            <div className="text-[10px] uppercase text-mute">Savings</div>
            <div className="font-mono text-base font-bold text-accent">
              {plan.savingsUsd > 0 ? `-${formatUsd(plan.savingsUsd)} (${plan.savingsPct}%)` : plan.savingsUsd < 0 ? `+${formatUsd(Math.abs(plan.savingsUsd))}` : "$0.00"}
            </div>
          </div>
        </div>

        {!plan.withinBudget && (
          <div className="rounded-lg border border-danger/35 bg-danger-soft px-3 py-2 text-xs text-danger">
            Projected spend ({formatUsd(plan.afterUsd)}) exceeds your {formatUsd(plan.maxBudgetUsd!)} budget cap. Switch to Draft/Cheapest or shorten shot durations.
          </div>
        )}

        {plan.changes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-panel2/40 py-8 text-center text-xs text-mute">
            <Sparkles size={18} className="mx-auto mb-1.5 opacity-50" />
            {!isCheapDevBaseUrl(baseUrl)
              ? `${apiGatewayLabel(baseUrl)} has no integrated verified USD catalog; switch to Cheap.dev to use the route optimizer.`
              : plan.pricedBeforeCount === 0
                ? "Load live quotes first (click Quote All / $ button in the toolbar) so the optimizer can compare verified Cheap.dev USD rates."
                : "Already optimal for this profile — no safer model swaps found."}
          </div>
        ) : (
          <div className="max-h-[280px] space-y-1.5 overflow-y-auto pr-1">
            {plan.changes.map((c) => (
              <div key={c.nodeId} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-panel2/40 px-3 py-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-ink">{c.nodeTitle}</div>
                  <div className="text-[10px] text-mute">
                    {c.fromModelName} → <span className="text-ink">{c.toModelName}</span>
                    {c.edgePlan.remap.length > 0 && ` · ${c.edgePlan.remap.length} wire(s) auto-remapped`}
                  </div>
                </div>
                <div className="shrink-0 text-right font-mono">
                  <div className="text-[11px]">{c.beforeUsd != null ? formatUsd(c.beforeUsd) : "—"} → {c.afterUsd != null ? formatUsd(c.afterUsd) : "—"}</div>
                  {c.deltaUsd != null && (
                    <div className={cx("text-[10px]", c.deltaUsd <= 0 ? "text-ok" : "text-warn")}>
                      {c.deltaUsd <= 0 ? `-${formatUsd(Math.abs(c.deltaUsd))}` : `+${formatUsd(c.deltaUsd)}`}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
          <Btn variant="subtle" onClick={() => S().set({ modal: null })}>Close</Btn>
          <Btn
            variant="primary"
            disabled={!plan.changes.length || !plan.withinBudget}
            onClick={() => {
              S().applyRoutePlan(plan);
              if (parsedBudget != null) S().setSettings({ maxRunBudgetUsd: parsedBudget });
              S().set({ modal: null });
            }}
          >
            <Play size={12} fill="currentColor" /> Apply {plan.changes.length} swap{plan.changes.length === 1 ? "" : "s"}
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
