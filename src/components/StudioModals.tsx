import { useMemo, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Clapperboard, Download, FileJson, FileText, Info, Loader2, Play, Sparkles, Terminal } from "lucide-react";
import { useStore } from "../lib/store";
import { auditWorkflow } from "../lib/audit";
import { optimizeRoutes, type RouteProfile } from "../lib/routeOptimizer";
import { buildEdlJson, buildFfmpegConcat, collectStoryboardClips, exportStoryboardWebm, formatSrt, type StoryboardClip } from "../lib/storyboard";
import { formatUsd } from "../lib/usdPricing";
import { Modal } from "./ui";
import { Btn, cx } from "./ui";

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
  const frames = useMemo(() => nodes.filter((n) => n.type === "frame"), [nodes]);
  const initialFrameId = useStore((s) => s.storyboardFrameId);
  const [frameId, setFrameId] = useState<string>(() => initialFrameId ?? "");
  const baseClips = useMemo(
    () => collectStoryboardClips(nodes, edges, runtime, frameId || undefined),
    [nodes, edges, runtime, frameId],
  );
  const [order, setOrder] = useState<string[]>([]);
  const [durations, setDurations] = useState<Record<string, number>>({});
  const [burnCaptions, setBurnCaptions] = useState(true);
  const [aspect, setAspect] = useState<"9:16" | "16:9">("9:16");
  const [activeIdx, setActiveIdx] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null);

  const clips: StoryboardClip[] = useMemo(() => {
    const byId = new Map(baseClips.map((c) => [c.id, c]));
    const orderedIds = order.length ? [...order.filter((id) => byId.has(id)), ...baseClips.map((c) => c.id).filter((id) => !order.includes(id))] : baseClips.map((c) => c.id);
    return orderedIds.map((id) => {
      const c = byId.get(id)!;
      return { ...c, durationSec: durations[id] ?? c.durationSec };
    });
  }, [baseClips, order, durations]);

  const totalSec = clips.reduce((s, c) => s + c.durationSec, 0);
  const current = clips[Math.min(activeIdx, Math.max(0, clips.length - 1))];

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
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <select
              className="a2e-field !h-8 !w-auto min-w-[180px] text-xs"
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
          <div className="flex items-center gap-2">
            <select className="a2e-field !h-8 !w-auto text-xs" value={aspect} onChange={(e) => setAspect(e.target.value as "9:16" | "16:9")}>
              <option value="9:16">9:16 Vertical (720×1280)</option>
              <option value="16:9">16:9 Landscape (1280×720)</option>
            </select>
            <label className="flex items-center gap-1.5 text-xs text-mute">
              <input type="checkbox" checked={burnCaptions} onChange={(e) => setBurnCaptions(e.target.checked)} />
              Burn captions
            </label>
          </div>
        </div>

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
                  <video key={current.url} src={current.url} poster={current.cover} controls playsInline className="mx-auto max-h-[300px] w-full object-contain" />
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
                  <input
                    type="number"
                    min={0.5}
                    max={30}
                    step={0.5}
                    value={clip.durationSec}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDurations((d) => ({ ...d, [clip.id]: Math.max(0.5, Number(e.target.value) || 1) }))}
                    className="a2e-field !h-6 !w-14 !px-1.5 text-center font-mono text-[10px]"
                    title="Clip duration in seconds"
                  />
                  <div className="flex flex-col gap-0.5">
                    <button type="button" onClick={(e) => { e.stopPropagation(); move(i, -1); }} className="rounded border border-line p-0.5 text-mute hover:text-ink" title="Move earlier"><ArrowUp size={10} /></button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); move(i, 1); }} className="rounded border border-line p-0.5 text-mute hover:text-ink" title="Move later"><ArrowDown size={10} /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {progress && (
          <div className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-ink">
            <div className="flex items-center gap-2"><Loader2 size={13} className="animate-spin text-accent" /> {progress.label} ({progress.pct}%)</div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
          <Btn variant="subtle" disabled={!clips.length} onClick={() => downloadText(formatSrt(clips), "storyboard.srt", "text/plain;charset=utf-8")}><FileText size={13} /> Download .SRT</Btn>
          <Btn variant="subtle" disabled={!clips.length} onClick={() => downloadText(buildFfmpegConcat(clips), "storyboard-ffmpeg.txt", "text/plain;charset=utf-8")}><Terminal size={13} /> FFmpeg manifest</Btn>
          <Btn variant="subtle" disabled={!clips.length} onClick={() => downloadText(buildEdlJson(clips), "storyboard-edl.json", "application/json")}><FileJson size={13} /> EDL .JSON</Btn>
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
  const defaultBudget = useStore((s) => s.settings.maxRunBudgetUsd ?? 0);
  const [profile, setProfile] = useState<RouteProfile>("balanced");
  const [maxBudget, setMaxBudget] = useState<string>(defaultBudget > 0 ? String(defaultBudget) : "");
  const parsedBudget = Number(maxBudget) > 0 ? Number(maxBudget) : undefined;

  const plan = useMemo(
    () => optimizeRoutes(nodes, edges, runtime, profile, { scope: "all", maxBudgetUsd: parsedBudget }),
    [nodes, edges, runtime, profile, parsedBudget],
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

        <div className="grid grid-cols-3 gap-2 text-center">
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
            {plan.pricedBeforeCount === 0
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
