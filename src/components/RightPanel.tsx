import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowRight,
  ArrowLeftRight,
  ChevronsRight,
  ChevronDown,
  Clapperboard,
  Columns3,
  Copy,
  CopyPlus,
  ExternalLink,
  Globe,
  Grid3x3,
  Group,
  Lock,
  Maximize2,
  MoveHorizontal,
  RotateCcw,
  Rows3,
  ShieldCheck,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { ContactLinks } from "./ContactLinks";
import { defaultSettings, feedsPreview, imageSeat, imageSeatWhy, inPorts, nodeGroup, nodeLabel, outTypes, portMaxFor, useStore } from "../lib/store";
import { getDef, normalizeParams, portMin, visibleFields } from "../lib/registry";
import { rv } from "../lib/registry/helpers";
import { FieldInput } from "./fields";
import { apiGatewayLabel, auth, buildApiCurl, keyStorageMode } from "../lib/api";
import { buildRequest, decideApproval, rerunFrom, rerunNode, runNodes } from "../lib/engine";
import type { TextContribution } from "../lib/build";
import { Btn, IconBtn, Kbd, Label, Switch, Swatches, cx } from "./ui";
import { ResultView } from "./MediaView";
import { DownloadsView } from "./DownloadsPanel";
import { useKeyProfiles } from "./useKeyProfiles";
import { KIND_COLORS } from "../lib/store";
import { previewSound } from "../lib/sound";
import { captureFrameMembers } from "../lib/layout";
import { compatibleModels } from "../lib/modelSwitch";
import { LOCALES } from "../lib/localize";
import { formatUsd } from "../lib/usdPricing";
import { exactModelName } from "../lib/modelName";
import { clampRightPanelWidth, DEFAULT_RIGHT_PANEL_WIDTH, RIGHT_PANEL_WIDTH_STORAGE_KEY } from "../lib/panelSizing";

const TABS = [["inspect", "Inspector"], ["canvas", "Settings"], ["videos", "Videos"], ["downloads", "Files"], ["log", "Log"]] as const;

export function RightPanel() {
  const panel = useStore((s) => s.panel);
  const [panelWidth, setPanelWidth] = useState(DEFAULT_RIGHT_PANEL_WIDTH);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(RIGHT_PANEL_WIDTH_STORAGE_KEY));
      if (Number.isFinite(stored) && stored > 0) setPanelWidth(clampRightPanelWidth(stored));
    } catch { /* Width persistence is optional when storage is unavailable. */ }
  }, []);
  useEffect(() => {
    try { localStorage.setItem(RIGHT_PANEL_WIDTH_STORAGE_KEY, String(panelWidth)); }
    catch { /* The panel remains resizable for this session. */ }
  }, [panelWidth]);

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragRef.current = { startX: event.clientX, startWidth: panelWidth };
    const onMove = (move: PointerEvent) => {
      if (!dragRef.current) return;
      setPanelWidth(clampRightPanelWidth(dragRef.current.startWidth + dragRef.current.startX - move.clientX));
    };
    const onEnd = () => {
      dragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  };
  const resizeByKeyboard = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16;
    if (event.key === "ArrowLeft") setPanelWidth((width) => clampRightPanelWidth(width + step));
    else if (event.key === "ArrowRight") setPanelWidth((width) => clampRightPanelWidth(width - step));
    else if (event.key === "Home") setPanelWidth(260);
    else if (event.key === "End") setPanelWidth(520);
    else return;
    event.preventDefault();
  };

  if (!panel.open) return null;
  return (
    <aside className="a2e-right-panel relative flex h-full shrink-0 flex-col border-l border-line bg-panel" style={{ "--a2e-panel-width": `${panelWidth}px` } as CSSProperties}>
      <div
        className="a2e-panel-resize"
        role="separator"
        tabIndex={0}
        aria-label="Resize workflow side panel"
        aria-orientation="vertical"
        aria-valuemin={260}
        aria-valuemax={520}
        aria-valuenow={panelWidth}
        aria-valuetext={`${panelWidth} pixels wide`}
        title="Drag to resize · arrow keys to adjust · double-click to reset"
        onPointerDown={startResize}
        onKeyDown={resizeByKeyboard}
        onDoubleClick={() => setPanelWidth(DEFAULT_RIGHT_PANEL_WIDTH)}
      />
      <div className="flex items-center gap-1 border-b border-line p-2">
        <div role="tablist" aria-label="Workflow side panel" className="flex min-w-0 flex-1 gap-1 overflow-x-auto overscroll-x-contain pb-0.5">
          {TABS.map(([k, label], index) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`panel-tab-${k}`}
              aria-selected={panel.tab === k}
              aria-controls={`panel-content-${k}`}
              tabIndex={panel.tab === k ? 0 : -1}
              data-active={panel.tab === k ? "1" : undefined}
              onClick={() => useStore.getState().setPanel({ tab: k })}
              onKeyDown={(event) => {
                const key = event.key;
                if (key !== "ArrowRight" && key !== "ArrowLeft" && key !== "Home" && key !== "End") return;
                event.preventDefault();
                const nextIndex = key === "Home" ? 0 : key === "End" ? TABS.length - 1 : (index + (key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
                const next = TABS[nextIndex][0];
                useStore.getState().setPanel({ tab: next });
                event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`#panel-tab-${next}`)?.focus();
              }}
              className={cx("a2e-panel-tab h-10 min-w-[58px] flex-none whitespace-nowrap rounded-lg px-2 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent", panel.tab === k ? "text-ink" : "text-mute hover:text-ink")}
            >
              {label}
            </button>
          ))}
        </div>
        <IconBtn
          className="shrink-0"
          aria-label="Close side panel"
          title="Close side panel"
          onClick={() => useStore.getState().setPanel({ open: false })}
        ><X size={14} /></IconBtn>
      </div>
      <div id={`panel-content-${panel.tab}`} role="tabpanel" aria-labelledby={`panel-tab-${panel.tab}`} tabIndex={0} className="min-h-0 flex-1 overflow-y-auto outline-none">
        {panel.tab === "inspect" && <Inspector />}
        {panel.tab === "canvas" && <CanvasSettings />}
        {panel.tab === "videos" && <DownloadsView initialFilter="video" />}
        {panel.tab === "downloads" && <DownloadsView />}
        {panel.tab === "log" && <LogView />}
      </div>
      <div className="border-t border-line px-3 py-2 text-[11px]">
        <ContactLinks />
      </div>
    </aside>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-xs text-mute">{label}</span>
      {children}
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-line bg-field p-0.5">
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={cx("a2e-segment-option min-h-8 whitespace-nowrap rounded-md px-2 text-[11px] font-medium transition", value === v ? "a2e-btn-primary bg-accent text-accent-ink" : "text-mute hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}

/**
 * Selected API provider's wallet overview. The app does not infer account entitlements or plans.
 */
export function AccountNotes() {
  const [acct, setAcct] = useState<{ busy: boolean; balanceUsd?: number; coins?: number; note?: string }>({ busy: false });
  // Reactive: forgetting the key must update this row immediately, not on the
  // next unrelated re-render.
  const hasKey = useStore((s) => s.apiKeySet);
  const baseUrl = useStore((s) => s.baseUrl);
  useEffect(() => { setAcct({ busy: false }); }, [baseUrl]);
  const checkAccount = async () => {
    setAcct({ busy: true });
    const requestedKey = auth.apiKey;
    const requestedBase = auth.baseUrl;
    try {
      const { probeAccount, saveAccountBalanceCache } = await import("../lib/api");
      const r = await probeAccount();
      if (auth.apiKey !== requestedKey || auth.baseUrl !== requestedBase) { setAcct({ busy: false }); return; }
      saveAccountBalanceCache(r);
      setAcct({
        busy: false,
        balanceUsd: r.balanceUsd,
        coins: r.coins,
        note: r.balanceUsd == null && r.coins == null ? (r.tried[0]?.detail ?? `${apiGatewayLabel(requestedBase)} did not report a recognized balance for this token.`) : undefined,
      });
    } catch (e: any) {
      setAcct({ busy: false, note: e?.message ?? String(e) });
    }
  };
  return (
    <section>
      {hasKey && (
        <div className="mb-3 flex items-center gap-1.5 rounded-md border border-line bg-field px-2 py-1.5">
          <Lock size={11} className="shrink-0 text-mute" />
          <span
            className="min-w-0 flex-1 truncate text-[10px] text-mute"
            title="Kept in this browser only — never in logs, exports, or synced data — and sent only to your API host."
          >
              API token · {keyStorageMode(auth.baseUrl) === "session" ? "this session only" : "saved on this device"}
          </span>
          <button
            type="button"
            className="shrink-0 rounded border border-red-500/40 px-1.5 py-0.5 text-[10px] text-red-400 transition hover:bg-red-500/10"
            title={`Remove the ${apiGatewayLabel(auth.baseUrl)} token from this browser. Revoke it with the API provider if it may be exposed.`}
            onClick={() => {
              const S = useStore.getState();
              if (S.setApi("", auth.baseUrl)) S.toast(`${apiGatewayLabel(auth.baseUrl)} API token forgotten on this browser`, "ok");
            }}
          >
            Forget key
          </button>
        </div>
      )}
      <Label>Your {apiGatewayLabel(auth.baseUrl)} balance</Label>
      <p className="mt-1 text-[9px] leading-snug text-mute">Generation charges are handled by {apiGatewayLabel(auth.baseUrl)}. A2E Flow does not collect API usage payments.</p>
      <div className="mt-1 flex items-center gap-1.5" aria-live="polite" aria-atomic="true">
        <button className="rounded-md border border-line px-1.5 py-0.5 text-[10px] text-mute hover:text-ink" onClick={() => void checkAccount()} disabled={acct.busy}>
          {acct.busy ? "Checking…" : "Check balance"}
        </button>
        {acct.balanceUsd != null && <span className="font-mono text-[10px] text-ink">${acct.balanceUsd.toFixed(2)} USD</span>}
        {acct.coins != null && acct.balanceUsd == null && <span className="font-mono text-[10px] text-ink">{acct.coins.toLocaleString()} coins</span>}
        {acct.note && <span className="truncate text-[10px] text-warn" title={acct.note}>{acct.note}</span>}
      </div>
      {apiGatewayLabel(auth.baseUrl) === "Cheap.dev" ? <a href="https://cheap.dev/pricing" target="_blank" rel="noreferrer" className="mt-2 inline-block text-[10px] text-mute underline hover:text-ink">Manage balance and pricing ↗</a> : apiGatewayLabel(auth.baseUrl) === "A2E.ai" ? <a href="https://a2e.ai/" target="_blank" rel="noreferrer" className="mt-2 inline-block text-[10px] text-mute underline hover:text-ink">A2E.ai account ↗</a> : null}
    </section>
  );
}

function CanvasSettings() {
  const s = useStore((st) => st.settings);
  const set = useStore((st) => st.setSettings);
  return (
    <div className="space-y-5 p-4">
      <AccountNotes />
      <section>
        <Label>Appearance</Label>
        <Row label="Theme"><Seg value={s.theme} options={[["dark", "Dark"], ["light", "Light"], ["atelier", "Atelier"]]} onChange={(v) => set({ theme: v })} label="Theme" /></Row>
        {s.theme === "atelier" && (
          <div className="a2e-material-card mt-1.5 mb-2 flex items-center justify-between gap-2 rounded-lg px-2.5 py-2">
            <div>
              <div className="text-[11px] font-semibold tracking-wide text-[#f5eee2]" style={{ fontFamily: "var(--font-display)" }}>Atelier finish</div>
              <div className="text-[9px] text-[#c2b5a5]">Leather · Smoked glass · Gold · Silver</div>
            </div>
            <div className="flex items-center -space-x-1" aria-hidden="true">
              <span className="h-4 w-4 rounded-full border border-[#cfd3d8]/40 bg-[#1b130e] shadow" title="Saddle leather" />
              <span className="h-4 w-4 rounded-full border border-white/40 shadow backdrop-blur-sm" style={{ background: "linear-gradient(135deg, rgba(255,248,236,0.34), rgba(38,26,18,0.55))" }} title="Smoked glass" />
              <span className="h-4 w-4 rounded-full border border-[#f5e5c2]/60 shadow" style={{ background: "linear-gradient(135deg, #ebd19a, #96702d)" }} title="Champagne gold" />
              <span className="h-4 w-4 rounded-full border border-white/50 shadow" style={{ background: "linear-gradient(135deg, #e7eaee, #8d939d)" }} title="Sterling silver" />
            </div>
          </div>
        )}
        <div className="py-1.5">
          <div className="mb-2 text-xs text-mute">Accent color</div>
          <Swatches value={s.accent} onChange={(c) => set({ accent: c })} />
        </div>
        <Row label="Compact nodes (hide hints)"><Switch on={s.compact} onChange={(v) => set({ compact: v })} label="Compact nodes (hide hints)" /></Row>
        <Row label="Show port hints"><Switch on={s.showHints} onChange={(v) => set({ showHints: v })} label="Show port hints" /></Row>
        <Row label="Poster-first video nodes (perf)"><Switch on={s.deferCanvasVideo ?? true} onChange={(v) => set({ deferCanvasVideo: v })} label="Poster-first video nodes (performance)" /></Row>
        <section className="pt-1">
          <Label>Spend ceiling per run (USD)</Label>
          <input
            type="number"
            min={0}
            step={0.5}
            inputMode="decimal"
            aria-label="Spend ceiling per run in USD"
            value={s.maxRunBudgetUsd ?? 0}
            onChange={(e) => set({ maxRunBudgetUsd: Math.max(0, Number(e.target.value) || 0) })}
            className="mt-1 w-28 rounded-md border border-line bg-field px-2 py-1 text-right font-mono text-xs tabular-nums text-ink"
          />
          <p className="mt-1 text-[10px] leading-relaxed text-mute">
            A run whose known estimate is above this is blocked before anything is sent. Nodes with no
            live rate are never covered by a ceiling — they ask for confirmation instead. 0 = off.
          </p>
        </section>
        <Row label="Notification sounds"><Switch on={!!s.sound} onChange={(v) => set({ sound: v })} label="Notification sounds" /></Row>
        {s.sound && (
          <div className="space-y-1.5 rounded-lg border border-line bg-field px-2.5 py-2">
            <Row label="Sound">
              <Seg
                value={s.soundStyle ?? "chime"}
                options={[["subtle", "Subtle"], ["chime", "Chime"]]}
                onChange={(v) => { set({ soundStyle: v }); previewSound("workflow", v); }}
                label="Notification sound style"
              />
            </Row>
            <Row label="On every node, not just the run">
              <Switch on={!!s.soundOnNode} onChange={(v) => set({ soundOnNode: v })} label="Play a sound on every node" />
            </Row>
            <button
              className="mt-0.5 w-full rounded-md border border-line px-2 py-1 text-[10px] text-mute transition hover:text-ink"
              onClick={() => previewSound("workflow", s.soundStyle ?? "chime")}
            >
              Play a preview
            </button>
            <p className="text-[10px] leading-relaxed text-mute">
              Plays when a run finishes so you can leave the tab. Generated in the browser — no audio file, nothing
              downloaded, and nothing leaves this machine.
            </p>
          </div>
        )}
        <div className="py-1.5">
          <div className="mb-1 flex justify-between text-xs text-mute"><span>Default node width</span><span className="font-mono text-ink">{s.nodeWidth}px</span></div>
          <input type="range" aria-label="Default node width" className="a2e-range w-full" min={280} max={560} step={10} value={s.nodeWidth} onChange={(e) => set({ nodeWidth: Number(e.target.value) })} />
        </div>
      </section>
      <section>
        <Label>Background & grid</Label>
        <Row label="Pattern"><Seg value={s.background} options={[["dots", "Dots"], ["lines", "Lines"], ["cross", "Cross"], ["none", "None"]]} onChange={(v) => set({ background: v })} label="Canvas background pattern" /></Row>
        <div className="py-1.5">
          <div className="mb-1 flex justify-between text-xs text-mute"><span>Grid size</span><span className="font-mono text-ink">{s.gridSize}px</span></div>
          <input type="range" aria-label="Grid size" className="a2e-range w-full" min={8} max={64} step={2} value={s.gridSize} onChange={(e) => set({ gridSize: Number(e.target.value) })} />
        </div>
        <Row label="Snap to grid"><Switch on={s.snap} onChange={(v) => set({ snap: v })} label="Snap to grid" /></Row>
        <Row label="Minimap"><Switch on={s.minimap} onChange={(v) => set({ minimap: v })} label="Minimap" /></Row>
        <Row label="Zoom controls"><Switch on={s.controls} onChange={(v) => set({ controls: v })} label="Zoom controls" /></Row>
      </section>
      <section>
        <Label>Connections</Label>
        <div className="py-1.5">
          <div className="mb-2 text-xs text-mute">Line style</div>
          <Seg value={s.edgeType} options={[["default", "Curve"], ["smoothstep", "Smooth"], ["step", "Step"], ["straight", "Line"]]} onChange={(v) => set({ edgeType: v })} label="Connection line style" />
        </div>
        <div className="py-1.5">
          <div className="mb-1 flex justify-between text-xs text-mute"><span>Thickness</span><span className="font-mono text-ink">{s.edgeWidth}px</span></div>
          <input type="range" aria-label="Connection thickness" className="a2e-range w-full" min={1} max={6} step={0.5} value={s.edgeWidth} onChange={(e) => set({ edgeWidth: Number(e.target.value) })} />
        </div>
        <Row label="Color by media type"><Switch on={s.edgeColorByType} onChange={(v) => set({ edgeColorByType: v })} label="Color connections by media type" /></Row>
        <Row label="Color by group frame"><Switch on={!!s.edgeColorByGroup} onChange={(v) => set({ edgeColorByGroup: v })} label="Color connections by group frame" /></Row>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-1 text-[9px] text-mute" title="Wire color legend — wires carry the media type they transport">
          <span className="flex items-center gap-1"><i className="h-0.5 w-4 rounded" style={{ background: "#34d399" }} /> image</span>
          <span className="flex items-center gap-1"><i className="h-0.5 w-4 rounded" style={{ background: "#a78bfa" }} /> video</span>
          <span className="flex items-center gap-1"><i className="h-0.5 w-4 rounded" style={{ background: "#f472b6" }} /> audio</span>
          <span className="flex items-center gap-1"><i className="h-0.5 w-4 rounded" style={{ background: "#94a3b8" }} /> text</span>
          <span>— gray dashes: nothing carried yet</span>
        </div>
        {s.edgeColorByGroup && (
          <p className="px-1.5 text-[10px] leading-snug text-mute">
            Each connection takes the colour of the group frame it arrives in, so one output feeding
            two groups shows two colours. Lines landing outside any frame keep the media-type colour.
          </p>
        )}
        <Row label="Always animate"><Switch on={s.edgeAnimated} onChange={(v) => set({ edgeAnimated: v })} label="Always animate connections" /></Row>
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-mute">
          {([["text", "#94a3b8"], ["image", "#34d399"], ["video", "#a78bfa"], ["audio", "#f472b6"]] as const).map(([k, c]) => (
            <span key={k} className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-full" style={{ background: c }} />{k}</span>
          ))}
        </div>
      </section>
      <Btn variant="subtle" className="w-full" onClick={() => set(defaultSettings)}>Reset canvas settings</Btn>
      <button
        className="flex w-full items-center justify-between rounded-lg border border-line px-2.5 py-2 text-[11px] text-mute hover:text-ink"
        onClick={() => useStore.getState().set({ modal: "shortcuts" })}
      >
        <span>Keyboard shortcuts</span>
        <Kbd>?</Kbd>
      </button>
    </div>
  );
}

function LogView() {
  const log = useStore((s) => s.log);
  return (
    <div className="p-3">
      {log.length === 0 && <div className="py-10 text-center text-xs text-mute">Run a node to see requests and results here.</div>}
      <div className="space-y-1.5">
        {[...log].reverse().map((l, i) => (
          <div key={i} className="rounded-lg border border-line bg-field px-2.5 py-1.5 text-[11px]">
            <div className="flex items-center gap-1.5">
              <i className={cx("h-1.5 w-1.5 rounded-full", l.level === "ok" ? "bg-emerald-400" : l.level === "err" ? "bg-red-400" : "bg-sky-400")} />
              <span className="font-semibold">{l.node}</span>
              <span className="ml-auto font-mono text-[10px] text-mute">{new Date(l.t).toLocaleTimeString()}</span>
            </div>
            <div className={cx("mt-0.5 break-words", l.level === "err" ? "text-danger" : "text-mute")}>{l.msg}</div>
          </div>
        ))}
      </div>
      {log.length > 0 && <Btn className="mt-3 w-full" onClick={() => useStore.getState().set({ log: [] })}>Clear log</Btn>}
    </div>
  );
}

function LayoutButton({ onClick, title, children, className }: { onClick: () => void; title: string; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cx(
        "flex h-7 items-center justify-center gap-1 rounded-md border border-line bg-field px-1.5 text-[10px] font-medium text-ink transition hover:border-accent/40 hover:bg-panel2 active:scale-[0.98]",
        className,
      )}
    >
      {children}
    </button>
  );
}

const GAP_PRESETS: [number, string][] = [[24, "Tight"], [40, "Normal"], [64, "Roomy"]];

function SelectionLayoutPanel({ selCount, hasWrappingFrame }: { selCount: number; hasWrappingFrame: boolean }) {
  const [gap, setGap] = useState(40);
  const S = useStore.getState;
  const alignH = [
    ["left", AlignStartVertical, "Align left edges"],
    ["cx", AlignCenterVertical, "Center horizontally"],
    ["right", AlignEndVertical, "Align right edges"],
  ] as const;
  const alignV = [
    ["top", AlignStartHorizontal, "Align top edges"],
    ["cy", AlignCenterHorizontal, "Center vertically"],
    ["bottom", AlignEndHorizontal, "Align bottom edges"],
  ] as const;
  const spaceBtns = [
    ["dx", AlignHorizontalDistributeCenter, "Spread H", "Distribute horizontally (auto-unlaps overlapping nodes)"],
    ["dy", AlignVerticalDistributeCenter, "Spread V", "Distribute vertically (auto-unlaps overlapping nodes)"],
    ["pack-row", Columns3, "Pack row", "Pack into a single horizontal row with the selected gap"],
    ["pack-col", Rows3, "Pack col", "Stack into a single vertical column with the selected gap"],
  ] as const;
  return (
    <div className="space-y-3 rounded-xl border border-line bg-panel2/40 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-mute">Layout & align</span>
        <span className="font-mono text-[10px] text-mute">{selCount} selected</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="mb-1 text-[9px] font-medium uppercase tracking-wide text-mute">Horizontal</div>
          <div className="grid grid-cols-3 gap-1">
            {alignH.map(([m, Icon, t]) => (
              <LayoutButton key={m} onClick={() => S().align(m, { gap })} title={t} className="px-0">
                <Icon size={13} />
              </LayoutButton>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 text-[9px] font-medium uppercase tracking-wide text-mute">Vertical</div>
          <div className="grid grid-cols-3 gap-1">
            {alignV.map(([m, Icon, t]) => (
              <LayoutButton key={m} onClick={() => S().align(m, { gap })} title={t} className="px-0">
                <Icon size={13} />
              </LayoutButton>
            ))}
          </div>
        </div>
      </div>

      <div>
        <div className="mb-1 text-[9px] font-medium uppercase tracking-wide text-mute">Distribute & pack</div>
        <div className="grid grid-cols-2 gap-1">
          {spaceBtns.map(([m, Icon, lbl, t]) => (
            <LayoutButton key={m} onClick={() => S().align(m, { gap })} title={t}>
              <Icon size={12} className="shrink-0 text-mute" />
              <span className="truncate">{lbl}</span>
            </LayoutButton>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[9px] font-medium uppercase tracking-wide text-mute">Spacing gap</span>
          <div className="flex rounded-md border border-line bg-field p-0.5">
            {GAP_PRESETS.map(([v, lbl]) => (
              <button
                key={v}
                type="button"
                onClick={() => setGap(v)}
                className={cx("rounded px-1.5 py-0.5 text-[9px] font-medium transition", gap === v ? "bg-accent text-white" : "text-mute hover:text-ink")}
                title={`${v}px gap`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center gap-1 text-[9px] font-medium uppercase tracking-wide text-mute">
          <Grid3x3 size={10} /> Tidy grid (columns)
        </div>
        <div className="grid grid-cols-6 gap-1">
          {([undefined, 2, 3, 4, 5, 6] as const).map((cols) => (
            <LayoutButton
              key={cols ?? "auto"}
              onClick={() => S().arrangeGrid({ cols, gap, scope: "selection" })}
              title={cols ? `Arrange selection in ${cols} columns` : "Arrange selection in an auto-balanced grid"}
              className="px-0 font-mono text-[10px]"
            >
              {cols ?? "Auto"}
            </LayoutButton>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1">
        <LayoutButton onClick={() => S().autoLayout({ direction: "lr", scope: "selection", gap })} title="Auto-layout selected nodes left → right">
          <Workflow size={12} className="shrink-0 text-mute" />
          <span>Flow</span>
          <ArrowRight size={10} className="shrink-0 text-mute" />
        </LayoutButton>
        <LayoutButton onClick={() => S().autoLayout({ direction: "tb", scope: "selection", gap })} title="Auto-layout selected nodes top → bottom">
          <Workflow size={12} className="shrink-0 text-mute" />
          <span>Flow</span>
          <ArrowDown size={10} className="shrink-0 text-mute" />
        </LayoutButton>
        <LayoutButton onClick={() => S().matchWidth("max")} title="Match width of selected nodes to the widest selected node">
          <MoveHorizontal size={12} className="shrink-0 text-mute" />
          <span>Match width</span>
        </LayoutButton>
        <LayoutButton onClick={() => S().groupInFrame()} title="Wrap selected nodes inside a new group frame">
          <Group size={12} className="shrink-0 text-mute" />
          <span>Group frame</span>
        </LayoutButton>
      </div>

      {hasWrappingFrame && (
        <LayoutButton onClick={() => S().fitFrame()} title="Resize the wrapping group frame cleanly around its members" className="w-full">
          <Maximize2 size={12} className="shrink-0 text-mute" />
          <span>Fit wrapping frame</span>
        </LayoutButton>
      )}
    </div>
  );
}

function FrameLayoutPanel({ id }: { id: string }) {
  const [gap, setGap] = useState(40);
  const S = useStore.getState;
  return (
    <section className="space-y-2.5 rounded-xl border border-line bg-panel2/40 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-mute">Group layout</span>
        <div className="flex rounded-md border border-line bg-field p-0.5">
          {GAP_PRESETS.map(([v, lbl]) => (
            <button
              key={v}
              type="button"
              onClick={() => setGap(v)}
              className={cx("rounded px-1.5 py-0.5 text-[9px] font-medium transition", gap === v ? "bg-accent text-white" : "text-mute hover:text-ink")}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>
      <LayoutButton onClick={() => S().fitFrame(id)} title="Resize this frame tightly around the nodes inside it" className="w-full">
        <Maximize2 size={12} className="shrink-0 text-mute" />
        <span>Fit frame to contents</span>
      </LayoutButton>
      <div>
        <div className="mb-1 flex items-center gap-1 text-[9px] font-medium uppercase tracking-wide text-mute">
          <Grid3x3 size={10} /> Tidy contents in grid
        </div>
        <div className="grid grid-cols-5 gap-1">
          {([undefined, 2, 3, 4, 5] as const).map((cols) => (
            <LayoutButton
              key={cols ?? "auto"}
              onClick={() => S().tidyFrame(id, { cols, gap })}
              title={cols ? `Arrange frame contents in ${cols} columns` : "Arrange frame contents in an auto-balanced grid"}
              className="px-0 font-mono text-[10px]"
            >
              {cols ?? "Auto"}
            </LayoutButton>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1">
        <LayoutButton onClick={() => S().tidyFrame(id, { direction: "lr", gap })} title="Flow frame contents left → right">
          <Workflow size={12} className="shrink-0 text-mute" />
          <span>Flow</span>
          <ArrowRight size={10} className="shrink-0 text-mute" />
        </LayoutButton>
        <LayoutButton onClick={() => S().tidyFrame(id, { direction: "tb", gap })} title="Flow frame contents top → bottom">
          <Workflow size={12} className="shrink-0 text-mute" />
          <span>Flow</span>
          <ArrowDown size={10} className="shrink-0 text-mute" />
        </LayoutButton>
        <LayoutButton onClick={() => S().set({ modal: "storyboard" })} title="Open storyboard timeline & browser export">
          <Clapperboard size={12} className="shrink-0 text-mute" />
          <span>Storyboard</span>
        </LayoutButton>
        <LayoutButton onClick={() => S().set({ modal: "optimize" })} title="Optimize models in live USD">
          <Sparkles size={12} className="shrink-0 text-mute" />
          <span>Optimize $</span>
        </LayoutButton>
      </div>
    </section>
  );
}

function SwitchModelPanel({ node }: { node: import("../lib/types").FlowNode }) {
  const S = useStore.getState;
  const edges = useStore((s) => s.edges);
  const quote = useStore((s) => s.runtime[node.id]?.quote);
  const [open, setOpen] = useState(false);
  const candidates = useMemo(() => (open ? compatibleModels(node, edges, quote) : []), [open, node, edges, quote]);
  const direct = candidates.filter((c) => c.group === "direct");
  const remap = candidates.filter((c) => c.group === "remap");

  return (
    <section className="space-y-2 rounded-xl border border-line bg-panel2/40 p-2.5">
      <button type="button" onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-mute hover:text-ink">
        <span className="flex items-center gap-1.5"><ArrowLeftRight size={11} /> Switch model &amp; Δ$</span>
        <span className="font-mono">{open ? "Hide" : "Open"}</span>
      </button>
      {open && (
        <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
          {([["Direct swap (no wire remap)", direct], ["Cross-mode (auto-remaps wires)", remap]] as const).map(([label, list]) =>
            list.length > 0 ? (
              <div key={label} className="space-y-1">
                <div className="text-[9px] font-medium uppercase tracking-wide text-mute">{label}</div>
                {list.map((c) => (
                  <button
                    key={c.def.id}
                    type="button"
                    onClick={() => { S().switchNodeModel(node.id, c.def.id); setOpen(false); }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-line bg-field px-2 py-1.5 text-left transition hover:border-accent"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-medium text-ink">{c.def.name}</div>
                      <div className="truncate text-[9px] text-mute">
                        {c.edgePlan.remap.length > 0 ? `${c.edgePlan.remap.length} remap` : "keep wires"}
                        {c.edgePlan.drop.length > 0 ? ` · ${c.edgePlan.drop.length} drop` : ""}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono text-[10px]">
                      {c.estimate ? (
                        <>
                          <div className="text-ink">{formatUsd(c.estimate.totalUsd)}</div>
                          {c.deltaUsd != null && (
                            <div className={cx("text-[9px]", c.deltaUsd <= 0 ? "text-ok" : "text-warn")}>
                              {c.deltaUsd <= 0 ? `-${formatUsd(Math.abs(c.deltaUsd))}` : `+${formatUsd(c.deltaUsd)}`}
                            </div>
                          )}
                        </>
                      ) : (
                        <span className="text-[9px] text-mute">quote</span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            ) : null,
          )}
        </div>
      )}
    </section>
  );
}

function EntityVaultPanel({ node }: { node: import("../lib/types").FlowNode }) {
  const S = useStore.getState;
  const role = String(node.data.entityRole ?? "character");
  const locked = Boolean(node.data.locked);
  return (
    <section className="space-y-2 rounded-xl border border-line bg-panel2/40 p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-mute">Entity vault</span>
        <button
          type="button"
          onClick={() => S().updateData(node.id, { locked: !locked })}
          className={cx("flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-medium", locked ? "border-accent bg-accent/15 text-ink" : "border-line text-mute")}
        >
          <Lock size={9} /> {locked ? "Locked" : "Unlock"}
        </button>
      </div>
      <div className="grid grid-cols-5 gap-1">
        {(["character", "wardrobe", "location", "style", "voice"] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => S().updateData(node.id, { entityRole: r })}
            className={cx("rounded border py-1 text-[9px] capitalize transition", role === r ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink")}
          >
            {r}
          </button>
        ))}
      </div>
      <LayoutButton onClick={() => S().mountEntityToFrame(node.id)} title="Wire this entity into compatible model nodes in the same frame (or canvas)" className="w-full">
        <Group size={12} className="shrink-0 text-mute" />
        <span>Mount to frame / models</span>
      </LayoutButton>
    </section>
  );
}

function LocalizePanel({ nodeId }: { nodeId: string }) {
  const S = useStore.getState;
  const [selected, setSelected] = useState<string[]>(["en", "ja", "es"]);
  const toggle = (code: string) => setSelected((cur) => (cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code]));
  return (
    <section className="space-y-2 rounded-xl border border-line bg-panel2/40 p-2.5">
      <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-mute">
        <Globe size={11} /> Localize fan-out
      </div>
      <div className="grid grid-cols-4 gap-1">
        {LOCALES.map((loc) => (
          <button
            key={loc.code}
            type="button"
            onClick={() => toggle(loc.code)}
            title={`${loc.label} (${loc.native})`}
            className={cx("rounded border py-1 font-mono text-[9px] uppercase transition", selected.includes(loc.code) ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink")}
          >
            {loc.code}
          </button>
        ))}
      </div>
      <LayoutButton
        onClick={() => { if (selected.length) S().localizeNode(nodeId, selected); }}
        title="Clone into a grid-arranged localized group frame"
        className="w-full"
      >
        <Globe size={12} className="shrink-0 text-mute" />
        <span>Fan out {selected.length} language{selected.length === 1 ? "" : "s"}</span>
      </LayoutButton>
    </section>
  );
}

function CanvasLayoutPanel() {
  const S = useStore.getState;
  const hasNodes = useStore((s) => s.nodes.some((n) => n.type !== "frame" && n.type !== "note"));
  const hasFrames = useStore((s) => s.nodes.some((n) => n.type === "frame"));
  if (!hasNodes) return null;
  return (
    <div className="space-y-2 rounded-xl border border-line bg-panel2/40 p-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-mute">Canvas layout</div>
      <div className="grid grid-cols-2 gap-1">
        <LayoutButton onClick={() => S().autoLayout({ direction: "lr", scope: "all" })} title="Auto-layout the full canvas left → right">
          <Workflow size={12} className="shrink-0 text-mute" />
          <span>Flow</span>
          <ArrowRight size={10} className="shrink-0 text-mute" />
        </LayoutButton>
        <LayoutButton onClick={() => S().autoLayout({ direction: "tb", scope: "all" })} title="Auto-layout the full canvas top → bottom">
          <Workflow size={12} className="shrink-0 text-mute" />
          <span>Flow</span>
          <ArrowDown size={10} className="shrink-0 text-mute" />
        </LayoutButton>
        <LayoutButton onClick={() => S().arrangeGrid({ scope: "all" })} title="Arrange all flow nodes in a balanced grid">
          <Grid3x3 size={12} className="shrink-0 text-mute" />
          <span>Tidy grid</span>
        </LayoutButton>
        {hasFrames ? (
          <LayoutButton onClick={() => S().fitFrame()} title="Fit all group frames around their member nodes">
            <Maximize2 size={12} className="shrink-0 text-mute" />
            <span>Fit frames</span>
          </LayoutButton>
        ) : (
          <LayoutButton onClick={() => S().selectAll()} title="Select all nodes to align, distribute, or group">
            <Group size={12} className="shrink-0 text-mute" />
            <span>Select all</span>
          </LayoutButton>
        )}
      </div>
      <div className="border-t border-line pt-2">
        <div className="mb-1 text-[9px] font-medium uppercase tracking-wide text-mute">Studio tools</div>
        <div className="grid grid-cols-3 gap-1">
          <LayoutButton onClick={() => S().set({ modal: "storyboard" })} title="Storyboard timeline & WebM/SRT export" className="px-1">
            <Clapperboard size={11} className="shrink-0 text-mute" />
            <span>Cut</span>
          </LayoutButton>
          <LayoutButton onClick={() => S().set({ modal: "audit" })} title="Audit missing wires, limits, ratios & pricing" className="px-1">
            <ShieldCheck size={11} className="shrink-0 text-mute" />
            <span>Audit</span>
          </LayoutButton>
          <LayoutButton onClick={() => S().set({ modal: "optimize" })} title="Hybrid route optimizer in live USD" className="px-1">
            <Sparkles size={11} className="shrink-0 text-mute" />
            <span>Opt $</span>
          </LayoutButton>
        </div>
      </div>
    </div>
  );
}

function Inspector() {
  const sel = useStore(useShallow((s) => s.nodes.filter((n) => n.selected).map((n) => n.id)));
  const hasWrappingFrame = useStore((s) => {
    const selected = s.nodes.filter((n) => n.selected);
    if (selected.length < 2) return false;
    if (selected.some((n) => n.type === "frame")) return true;
    const ids = new Set(selected.map((n) => n.id));
    return captureFrameMembers(s.nodes, ids).size > 0;
  });
  const S = useStore.getState;
  if (sel.length === 0) {
    return (
      <div className="space-y-3 p-4 text-xs text-mute">
        <CanvasLayoutPanel />
        <div className="text-[10px] font-semibold uppercase tracking-wider">Quick start</div>
        {[
          { n: "1", t: "Connect your API token", b: "Choose Cheap.dev or compatible A2E.ai API access.", action: true },
          { n: "2", t: "Drag a Prompt + a model from the library", b: "Left panel — click a row to add it." },
          { n: "3", t: "Wire them together", b: "Drag a wire, or double-click any input or output dot to connect." },
          { n: "4", t: "Press Run", b: "Scope and available price information are shown before generation." }
        ].map((s) => (
          <div key={s.n} className="flex gap-2.5 rounded-lg border border-line bg-panel2/50 p-2.5">
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-field text-[10px] font-semibold text-ink">{s.n}</span>
            <div>
              <div className="text-ink">{s.t}</div>
              <div className="text-[10px] leading-relaxed">{s.b}</div>
              {s.action && (
                <button
                  className="mt-1 rounded-md border border-line bg-panel px-2 py-1 text-[10px] text-ink hover:bg-field"
                  onClick={() => S().set({ modal: "key" })}
                >
                  Add API key →
                </button>
              )}
            </div>
          </div>
        ))}
        <p className="text-[10px] leading-relaxed">
          Select any node to customize its title, color and size, preview the exact API request, and see results.
        </p>
      </div>
    );
  }
  if (sel.length > 1) {
    return (
      <div className="space-y-4 p-4">
        <div className="text-sm font-semibold">{sel.length} nodes selected</div>
        {(() => {
          const modelIds = sel.filter((id) => S().nodes.find((node) => node.id === id)?.type === "model");
          const failedIds = modelIds.filter((id) => S().runtime[id]?.status === "error");
          return modelIds.length > 1 ? (
            <div className="space-y-2 rounded-lg border border-line bg-panel2/50 p-2.5">
              <div className="text-[10px] leading-relaxed text-mute">Run the selected model variants together from their current inputs, then compare outputs side by side.</div>
              <div className="flex gap-2">
                <Btn variant="primary" className="flex-1" onClick={() => void runNodes(modelIds, false, modelIds)}>Run fan-out</Btn>
                <Btn variant="subtle" className="flex-1" onClick={() => S().set({ modal: "compare" })}>Compare results</Btn>
              </div>
              {failedIds.length > 0 && (
                <Btn variant="subtle" className="w-full" onClick={() => void runNodes(failedIds, false, failedIds)} title="Retry only failed selected items; successful upstream results are reused.">
                  <RotateCcw size={12} /> Retry {failedIds.length} failed item{failedIds.length === 1 ? "" : "s"}
                </Btn>
              )}
            </div>
          ) : null;
        })()}
        <SelectionLayoutPanel selCount={sel.length} hasWrappingFrame={hasWrappingFrame} />
        <Btn variant="subtle" className="w-full" onClick={() => S().set({ modal: "save-subflow" })}>Save selected nodes as reusable subworkflow</Btn>
        <div>
          <Label>Color all</Label>
          <Swatches onChange={(c) => sel.forEach((id) => S().updateData(id, { color: c }, "color-multi"))} />
        </div>
        <div className="flex gap-2">
          <Btn variant="subtle" className="flex-1" onClick={() => S().duplicate()}><CopyPlus size={13} /> Duplicate</Btn>
          <Btn variant="danger" className="flex-1" onClick={() => S().deleteSelected()}><Trash2 size={13} /> Delete</Btn>
        </div>
      </div>
    );
  }
  return <NodeInspector id={sel[0]} />;
}

/**
 * Every node this image could feed — video models, other image models, tools, Preview nodes — grouped,
 * with a switch on each.
 *
 * Wiring one image into several video nodes is fiddly by mouse — leave the handle, cross the canvas,
 * hit a small target, repeat — and the button that replaced it in one press was worse in a different
 * way: it decided for the user. A list shows what is available and lets them pick, which matters
 * because "all video nodes" is rarely what anybody wants: some of those nodes are experiments, some
 * are already wired from another image, and some produce the clip they are keeping.
 *
 * The rows are grouped by the node's group (Kling, Wan, A2E…) or, for a non-model, by its kind
 * (Preview, Prompt), because that is how somebody looks for them on the canvas. A node that cannot
 * take this image is still listed, with the reason, rather than silently omitted — an unexplained
 * absence is what makes a list feel broken.
 */
function LinkList({ id }: { id: string }) {
  // Subscribing to `nodes` and `edges` by reference and deriving the rows in `useMemo` is the only
  // shape that does not loop: `useShallow` compares what the selector returns, and a selector that
  // builds a fresh row object every render is never shallow-equal to its own last result.
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const rows = useMemo(() => {
    const src = nodes.find((x) => x.id === id);
    if (!src || !outTypes(src).includes("image")) return [];
    const out: { id: string; label: string; group: string; on: boolean; seat: boolean; why?: string }[] = [];
    for (const t of nodes) {
      if (t.id === id) continue;
      // Every node that can take an image: other image models, tools, video models, Previews. The old
      // filter was `kind === "video"`, which hid half the graph — an image feeding a second image
      // model or a Preview is the most common connection there is.
      const has = inPorts(t).some((p) => (Array.isArray(p.type) ? p.type : [p.type]).includes("image"));
      const on = edges.some((e) => e.source === id && e.target === t.id);
      if (!has && !on) continue;
      const seat = !!imageSeat(t, edges);
      // The reason comes from the same function the action uses, so the row cannot claim a slot is
      // free that `toggleVideoLink` will refuse. It also covers every slot name: a tool's first
      // picture can sit on `source` or `target`, not only on a port called `image`.
      const refusal = imageSeatWhy(t, edges);
      const why = on || seat ? undefined
        : !has ? "no image input in this mode"
        : refusal === "pasted" ? "a pasted image is set on it"
        : "already has another image";
      out.push({ id: t.id, label: nodeLabel(t), group: nodeGroup(t), on, seat, why });
    }
    return out;
  }, [nodes, edges, id]);
  if (!rows.length) {
    return (
      <section>
        <Label>Connect to</Label>
        <p className="text-[11px] leading-relaxed text-mute">
          No node on this canvas takes an image yet. Adding a video model, a second image model, a tool or a Preview puts it here.
        </p>
      </section>
    );
  }
  const groups = new Map<string, typeof rows>();
  for (const r of rows) groups.set(r.group, [...(groups.get(r.group) ?? []), r]);
  const onCount = rows.filter((r) => r.on).length;
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between">
        <Label>Connect to</Label>
        <span className="font-mono text-[10px] text-mute">{onCount} of {rows.length} nodes</span>
      </div>
      <div className="space-y-2">
        {[...groups].map(([group, list]) => (
          <div key={group} className="rounded-lg border border-line">
            <div className="border-b border-line px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-mute">{group}</div>
            {list.map((r) => (
              <div key={r.id} className={cx("flex items-center gap-2 px-2 py-1.5", !r.on && !r.seat && "opacity-50")} title={r.why}>
                <span className="min-w-0 flex-1 truncate text-[11px]">{r.label}</span>
                {r.why && <span className="shrink-0 text-[9px] text-mute">{r.why}</span>}
                {/* A disabled switch that cannot be turned on is a dead control; the row keeps its
                    switch off and says why instead. */}
                <Switch on={r.on} onChange={() => useStore.getState().toggleVideoLink(id, r.id)} disabled={!r.on && !r.seat} label={`${r.label}${r.why ? `, ${r.why}` : ""}`} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * The model's settings, edited from the side inspector — the same fields the
 * expanded node renders inline, so a compact (collapsed) node never has to be
 * unrolled on the canvas just to change a resolution. Provenance marks from
 * the prompt specs are inline-only; everything else is the same control.
 */
export function ParamFields({ id }: { id: string }) {
  const node = useStore((s) => s.nodes.find((n) => n.id === id));
  const [advOpen, setAdvOpen] = useState(false);
  if (!node || node.type !== "model") return null;
  const def = getDef(node.data.modelId);
  if (!def) return null;
  const params = normalizeParams(def, (node.data.params ?? {}) as Record<string, unknown>);
  const fields = visibleFields(def, params);
  const main = fields.filter((f) => !f.adv);
  const adv = fields.filter((f) => f.adv);
  if (!main.length && !adv.length) return null;
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between">
        <Label>Settings</Label>
        <span className="text-[9px] text-mute">same fields as the node</span>
      </div>
      {main.length > 0 && (
        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
          {main.map((f) => (
            <FieldInput key={f.key} field={f} params={params} onChange={(patch) => useStore.getState().updateParams(id, patch)} />
          ))}
        </div>
      )}
      {adv.length > 0 && (
        <div>
          <button
            type="button"
            className="nodrag flex w-full items-center gap-1 rounded-md border border-line px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-mute hover:text-ink"
            onClick={() => setAdvOpen(!advOpen)}
          >
            <ChevronDown size={12} className={cx("transition", !advOpen && "-rotate-90")} /> Advanced ({adv.length})
          </button>
          {advOpen && (
            <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1.5">
              {adv.map((f) => (
                <FieldInput key={f.key} field={f} params={params} onChange={(patch) => useStore.getState().updateParams(id, patch)} />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function NodeInspector({ id }: { id: string }) {
  const node = useStore((s) => s.nodes.find((n) => n.id === id));
  const rt = useStore((s) => s.runtime[id]);
  // A connected Preview owns the display of this node's output — the inspector points at it instead.
  const toPreview = useStore((s) => feedsPreview(s.nodes, s.edges, id));
  const S = useStore.getState;
  const keyProfiles = useKeyProfiles();
  if (!node) return null;
  const def = node.type === "model" ? getDef(node.data.modelId) : undefined;
  const color: string = node.data.color || (def ? KIND_COLORS[def.kind] : "#38bdf8");
  // The inspector's headline names the exact model — this is the panel you open precisely to find
  // out what a node is set to.
  const typeLabel = def ? exactModelName(def, (node.data.params ?? {}) as Record<string, unknown>) : node.type === "media" ? `${node.data.media} set` : node.type === "character" ? "Character profile" : node.type;
  return (
    <div className="space-y-5 p-4">
      <div>
        <div className="text-[10px] font-bold uppercase tracking-wider text-mute">{def ? `${def.group} · ${def.kind}` : "Node"}</div>
        <div className="text-sm font-semibold capitalize">{typeLabel}</div>
        {def && <p className="mt-1 text-[11px] leading-relaxed text-mute">{def.desc}</p>}
      </div>

      <section className="space-y-3">
        <div>
          <Label>Title</Label>
          <input className="a2e-field" value={node.data.title ?? ""} placeholder={typeLabel} onChange={(e) => S().updateData(id, { title: e.target.value }, `title:${id}`)} />
        </div>
        <div>
          <Label>Accent color</Label>
          <Swatches value={color} onChange={(c) => S().updateData(id, { color: c })} />
          <p className="mt-1 text-[9px] text-mute">Colors are visual only — for your organization.</p>
        </div>
        <div>
          <div className="mb-1 flex justify-between"><Label>Width</Label><span className="font-mono text-[10px] text-ink">{Math.round(node.width ?? node.measured?.width ?? 0)}px</span></div>
          <input type="range" aria-label="Selected node width" className="a2e-range w-full" min={220} max={820} step={10} value={node.width ?? node.measured?.width ?? 340} onChange={(e) => S().setNodeSize(id, Number(e.target.value))} />
        </div>
        {node.type !== "frame" && node.type !== "note" && (
          <Row label="Collapsed"><Switch on={!!node.data.collapsed} onChange={(v) => S().updateData(id, { collapsed: v })} label="Collapsed" /></Row>
        )}
        {node.type === "model" && (
          <div>
            <Label>API key for this node</Label>
            <select
              aria-label="API key profile for selected node"
              className="a2e-field"
              value={node.data.apiKeyProfileId ?? ""}
              onChange={(event) => S().updateData(id, { apiKeyProfileId: event.target.value || undefined }, `api-key-profile:${id}`)}
            >
              <option value="">Default API token · {apiGatewayLabel(auth.baseUrl)}</option>
              {keyProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name} · {apiGatewayLabel(profile.baseUrl)}</option>)}
            </select>
            <p className="mt-1 text-[9px] leading-relaxed text-mute">Saved Cheap.dev/A2E tokens and named profiles can be selected here. The selected credential is used for this node&apos;s submission and polling; only its ID is saved with the workflow, while keys stay in local/session storage.</p>
          </div>
        )}
        {node.type === "model" && <Row label="Require approval before sending"><Switch on={!!node.data.approvalRequired} onChange={(v) => S().updateData(id, { approvalRequired: v })} label="Require approval before sending" /></Row>}
        <div className="flex gap-2">
          <Btn variant="subtle" className="flex-1" onClick={() => S().duplicate([id])}><CopyPlus size={13} /> Duplicate</Btn>
          <Btn variant="danger" className="flex-1" onClick={() => S().deleteNode(id)}><Trash2 size={13} /> Delete</Btn>
        </div>
        <Btn variant="subtle" className="w-full" onClick={() => S().set({ modal: "save-subflow" })}>Save selection as reusable subworkflow</Btn>
      </section>
      {/* Settings live here too: a compact node's fields are edited from the panel,
          so the canvas never has to be unrolled just to change a resolution. */}
      {def && <ParamFields id={id} />}
      {node.type === "frame" && <FrameLayoutPanel id={id} />}
      {node.type === "model" && <SwitchModelPanel node={node} />}
      {node.type === "character" && <EntityVaultPanel node={node} />}
      {(node.type === "prompt" || node.type === "model") && <LocalizePanel nodeId={id} />}
      {def && <PortSemantics node={node} def={def} />}
      {node.type === "model" && <BatchAction id={id} />}
      {/* Anything whose output can be a picture: image models, image sets, and the tools that return
          one. It used to require kind === "image", which hid it on the tools you most want to feed a
          finished image into. */}
      {outTypes(node).includes("image") && <LinkList id={id} />}
      {def && <RequestPreview id={id} />}
      {rt?.status === "awaitingApproval" && (
        <section className="space-y-2 rounded-xl border border-warn/35 bg-warn-soft p-3">
          <div className="text-[11px] font-semibold text-warn">Approval required</div>
          <p className="text-[10px] leading-relaxed text-mute">The upstream work is ready. No request has been sent and no usage has been billed for this node. Review the request preview above.</p>
          <div className="flex gap-2">
            <Btn variant="primary" className="flex-1" onClick={() => decideApproval(id, true)}>Approve & send</Btn>
            <Btn variant="subtle" className="flex-1" onClick={() => decideApproval(id, false)}>Decline</Btn>
          </div>
        </section>
      )}
      {rt?.results?.length ? (
        <section className="space-y-2">
          <div className="flex items-baseline justify-between">
            <Label>Result</Label>
            {/* The same two questions the node's buttons answer, where there is room to spell them
                out: "I don't like this result" is a different request from "this result changed, so
                redo what came after". */}
            <div className="flex gap-1">
              <Btn size="sm" variant="subtle" onClick={() => void rerunNode(id)} title="Re-run this node only. Finished upstream nodes are reused — not charged again.">
                <RotateCcw size={10} /> Re-run this node
              </Btn>
              <Btn size="sm" variant="subtle" onClick={() => void rerunFrom(id)} title="Re-run this node and everything it feeds">
                <ChevronsRight size={10} /> and after it
              </Btn>
              <Btn
                size="sm"
                variant="subtle"
                onClick={() => useStore.getState().twinNode(id)}
                title="Make a wired twin below and run it — this result stays for side-by-side comparison. Switch the twin's model any time to compare across models."
              >
                <CopyPlus size={10} /> Compare
              </Btn>
            </div>
          </div>
          {toPreview ? (
            <div className="rounded-lg border border-dashed border-line py-3 text-center text-[11px] text-mute">Output shown in the connected Preview</div>
          ) : (
            <ResultView nodeId={id} results={rt.results} color={color} compact />
          )}
        </section>
      ) : null}
    </div>
  );
}

function PortSemantics({ node, def }: { node: import("../lib/types").FlowNode; def: NonNullable<ReturnType<typeof getDef>> }) {
  const edges = useStore((s) => s.edges);
  const nodes = useStore((s) => s.nodes);
  const params = normalizeParams(def, node.data.params);
  const ports = inPorts(node);
  if (!ports.length) return null;
  return (
    <section className="space-y-2">
      <Label>Input ports · what they accept</Label>
      <div className="space-y-1.5">
        {ports.map((port) => {
          const sourceEdges = edges.filter((edge) => edge.target === node.id && edge.targetHandle === port.id);
          const types = Array.isArray(port.type) ? port.type : [port.type];
          const minimum = portMin(port, params);
          const maximum = portMaxFor(node, port);
          const sources = sourceEdges.map((edge) => {
            const source = nodes.find((candidate) => candidate.id === edge.source);
            return source ? nodeLabel(source) : "Missing source";
          });
          return (
            <div key={port.id} className="rounded-lg border border-line bg-panel2/50 px-2.5 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-ink">{port.label}</span>
                <span className="shrink-0 font-mono text-[9px] text-mute">{types.join(" / ")} · {minimum > 0 ? "required" : "optional"} · up to {maximum}</span>
              </div>
              {rv(port.hint, params) && <p className="mt-1 text-[10px] leading-snug text-mute">{rv(port.hint, params)}</p>}
              {port.textKey && <p className="mt-1 text-[10px] leading-snug text-mute">Connected text is merged into “{port.textKey}” in request order.</p>}
              <p className="mt-1 text-[10px] leading-snug text-mute">{sources.length ? `${sourceEdges.length} connection${sourceEdges.length === 1 ? "" : "s"}: ${sources.join(" · ")}` : "No connected source"}{types.includes("text") && sourceEdges.some((edge) => nodes.find((source) => source.id === edge.source)?.type === "parser") ? " · parser outputs may contain multiple items" : ""}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function BatchAction({ id }: { id: string }) {
  const edges = useStore((s) => s.edges);
  const nodes = useStore((s) => s.nodes);
  const hasParser = edges.some((edge) => edge.target === id && nodes.find((node) => node.id === edge.source)?.type === "parser");
  if (!hasParser) return null;
  return (
    <section className="space-y-2 rounded-xl border border-line bg-panel2/40 p-3">
      <Label>Batch / for-each</Label>
      <p className="text-[10px] leading-relaxed text-mute">Create one independent copy of this model per parsed prompt. Each item can run and be retried separately; eligible downstream fan-in is connected where its input allows it.</p>
      <Btn variant="subtle" className="w-full" onClick={() => useStore.getState().expandParserBatch(id)}>Expand one model per prompt item</Btn>
    </section>
  );
}

interface RequestTextField { path: string; text: string }

/** Extract final prompt-like string fields from the exact body produced by the model builder. */
function requestTextFields(value: any, path = ""): RequestTextField[] {
  if (Array.isArray(value)) return value.flatMap((item, i) => requestTextFields(item, `${path}[${i}]`));
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const childPath = path ? `${path}.${key}` : key;
    if (typeof child === "string" && /prompt|^(text|msg)$/i.test(key)) return [{ path: childPath, text: child }];
    return requestTextFields(child, childPath);
  });
}

function RequestPreview({ id }: { id: string }) {
  // Include every ancestor's data, wired outputs, and edge order. Otherwise editing a connected
  // Prompt/Parser/Character node left this preview showing stale text until the selected node changed.
  const sig = useStore((s) => {
    const visited = new Set<string>();
    const dependencies: unknown[] = [];
    const wires: unknown[] = [];
    const walk = (target: string) => {
      if (visited.has(target)) return;
      visited.add(target);
      const node = s.nodes.find((n) => n.id === target);
      if (!node) return;
      dependencies.push([node.id, node.data, node.type === "model" ? s.runtime[node.id]?.results : undefined]);
      for (const edge of s.edges.filter((e) => e.target === target)) {
        wires.push([edge.id, edge.source, edge.target, edge.sourceHandle, edge.targetHandle]);
        walk(edge.source);
      }
    };
    walk(id);
    return JSON.stringify([s.baseUrl, dependencies, wires]);
  });
  const [st, setSt] = useState<{ body?: any; error?: string; note?: string; endpoint?: string; textContributions?: TextContribution[] }>({});
  const toast = useStore((s) => s.toast);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const r = await buildRequest(id, true);
        if (alive) setSt({ body: r.body, error: r.error, note: r.note, endpoint: r.def.endpoint, textContributions: r.textContributions });
      } catch (e: any) {
        if (alive) setSt({ error: e.message });
      }
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [sig, id]);
  const json = useMemo(() => (st.body ? JSON.stringify(st.body, null, 2) : ""), [st.body]);
  const textFields = useMemo(() => requestTextFields(st.body), [st.body]);
  const curl = buildApiCurl(auth.baseUrl, st.endpoint ?? "/", st.body);
  return (
    <section>
      <div className="mb-1.5 flex items-center justify-between">
        <Label>API request preview</Label>
        <div className="flex gap-0.5">
          <IconBtn onClick={() => { navigator.clipboard?.writeText(json); toast("JSON copied", "ok"); }} title="Copy JSON"><Copy size={13} /></IconBtn>
          <IconBtn onClick={() => { navigator.clipboard?.writeText(curl); toast("cURL copied", "ok"); }} title="Copy as cURL"><ExternalLink size={13} /></IconBtn>
        </div>
      </div>
      {st.endpoint && <div className="mb-1.5 truncate rounded-md bg-field px-2 py-1 font-mono text-[10px] text-mute"><span className="text-ok">POST</span> {st.endpoint}</div>}
      {st.error && <div className="mb-1.5 rounded-md border border-warn/35 bg-warn-soft px-2 py-1.5 text-[11px] text-warn">{st.error}</div>}
      {st.note && <div className="mb-1.5 rounded-md border border-info/25 bg-info-soft px-2 py-1.5 text-[10px] leading-relaxed text-info">{st.note}</div>}
      {textFields.length > 0 && (
        <div className="mb-2 space-y-2 rounded-lg border border-line bg-panel2 p-2">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-ink">Compiled text · exact request values</div>
            <p className="mt-0.5 text-[9px] leading-relaxed text-mute">Connected text is combined in wire order, followed by text entered on this node. These are the final strings in the built request.</p>
          </div>
          {textFields.map((field) => (
            <div key={field.path} className="min-w-0 rounded-md border border-line bg-field p-1.5">
              <div className="mb-1 flex items-center gap-1">
                <span className="min-w-0 flex-1 truncate font-mono text-[9px] text-mute" title={field.path}>{field.path}</span>
                <span className="shrink-0 font-mono text-[9px] text-mute">{field.text.length.toLocaleString()} chars</span>
                <IconBtn className="!h-5 !w-5" onClick={() => { navigator.clipboard?.writeText(field.text); toast("Compiled text copied", "ok"); }} title="Copy compiled text"><Copy size={11} /></IconBtn>
              </div>
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-ink">{field.text || "(empty string)"}</pre>
            </div>
          ))}
          {!!st.textContributions?.length && (
            <details className="rounded-md border border-line bg-field px-1.5 py-1">
              <summary className="cursor-pointer text-[10px] font-medium text-mute">Input breakdown · {st.textContributions.length} text contribution{st.textContributions.length === 1 ? "" : "s"}</summary>
              <div className="mt-1.5 space-y-1.5">
                {st.textContributions.map((item, i) => (
                  <div key={`${item.portId}:${item.sourceId ?? "node"}:${i}`} className="border-t border-line pt-1.5 first:border-0 first:pt-0">
                    <div className="text-[9px] font-semibold text-ink">{item.portLabel} · {item.kind === "connected" ? `Connected — ${item.sourceLabel}` : item.sourceLabel}</div>
                    <pre className="mt-0.5 max-h-28 overflow-auto whitespace-pre-wrap break-words font-mono text-[9px] leading-relaxed text-mute">{item.text}</pre>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-mute">Request body</div>
      <pre className="max-h-72 overflow-auto rounded-lg border border-line bg-field p-2 font-mono text-[10px] leading-relaxed text-ink">{json || "…"}</pre>
      <p className="mt-1 text-[10px] text-mute">Placeholder URLs stand in for outputs that haven’t been generated yet.</p>
    </section>
  );
}
