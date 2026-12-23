import type { ReactNode } from "react";
import { Handle, NodeResizeControl, Position, ResizeControlVariant } from "@xyflow/react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Media } from "../lib/types";
import { MEDIA_COLORS, useNodeData, useStore } from "../lib/store";
import { CaretSafeInput } from "./inputs";
import { IconBtn, cx } from "./ui";

interface Props {
  id: string;
  selected?: boolean;
  color: string;
  icon: ReactNode;
  title: string;
  placeholderTitle?: string;
  /** Family + exact tier, e.g. "GPT Image · gpt-image-2.6-flare". Shown when the title is empty. */
  exactModel?: string;
  sub?: ReactNode;
  badge?: string;
  /** Active per-node API gateway, shown in the header so provider routing is visible on-canvas. */
  providerLabel?: string;
  providerTitle?: string;
  providerMissing?: boolean;
  collapsed?: boolean;
  running?: boolean;
  hasError?: boolean;
  out?: Media | null;
  actions?: ReactNode;
  resize?: "h" | "both" | false;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
  children?: ReactNode;
  noCollapse?: boolean;
  /** Let a single main editor use the height gained when this node is resized. */
  fillBody?: boolean;
  /** Round the header's bottom corners when no body or footer renders beneath it. */
  bottomRounded?: boolean;
}

export function NodeShell(p: Props) {
  const upd = useStore((s) => s.updateData);
  const effectiveResize = p.collapsed && p.resize === "both" ? "h" : p.resize;
  const onHeaderDoubleClick = (e: React.MouseEvent) => {
    // Interactive targets fall through to the node-wide handler below, which
    // skips them — a no-collapse node's header still opens the inspector.
    if (p.noCollapse) return;
    const el = e.target as HTMLElement | null;
    if (el?.closest("input, textarea, select, button, .react-flow__handle")) return;
    e.stopPropagation();
    upd(p.id, { collapsed: !p.collapsed });
  };
  /**
   * Double-click anywhere on the node (outside its inputs and controls) opens
   * its settings in the side inspector — the decluttered path: the node stays
   * a strip, the panel holds the settings. The header keeps its own meaning
   * (collapse/expand) and stops propagation so the two never both fire.
   */
  const onNodeDoubleClick = (e: React.MouseEvent) => {
    const el = e.target as HTMLElement | null;
    if (el?.closest("input, textarea, select, button, .react-flow__handle, [contenteditable='true']")) return;
    const S = useStore.getState();
    useStore.setState((s) => ({
      nodes: s.nodes.map((n) => ({ ...n, selected: n.id === p.id })),
    }));
    if (window.innerWidth < 860) S.set({ sidebar: false });
    S.setPanel({ open: true, tab: "inspect" });
  };
  return (
    <div
      onDoubleClick={onNodeDoubleClick}
      className={cx(
        "a2e-node relative w-full rounded-2xl border bg-panel text-ink shadow-xl shadow-black/20",
        p.running && "a2e-running",
        // A height-resized node is an enforced box: the body fills it and scrolls instead of
        // overflowing past the node's bottom edge. Collapsed nodes shrink to fit their compact strip.
        effectiveResize === "both" && "flex h-full flex-col",
      )}
      style={{ ["--nc" as any]: p.color, borderColor: p.selected ? p.color : p.hasError ? "#ef4444aa" : "var(--c-line)", boxShadow: p.selected ? `0 0 0 1px ${p.color}, 0 10px 40px -10px ${p.color}66` : undefined }}
    >
      {effectiveResize === "h" && (
        <NodeResizeControl position="right" resizeDirection="horizontal" minWidth={p.minW ?? 240} maxWidth={820} style={{ background: "transparent", border: "none", width: 12, right: -6 }}>
          <div className={cx("absolute right-1 top-1/2 h-12 w-1.5 -translate-y-1/2 cursor-ew-resize rounded-full transition", p.selected ? "opacity-70" : "opacity-0 hover:opacity-70")} style={{ background: p.color }} />
        </NodeResizeControl>
      )}
      {effectiveResize === "both" && (
        // Corner knobs only. The stock NodeResizer drags in a box outline plus eight square
        // handles — four of them on edge midpoints nobody aims at — and the outline fights the
        // node's own selected ring. Four round knobs, one per corner, is the whole gesture.
        (["top-left", "top-right", "bottom-left", "bottom-right"] as const).map((position) => (
          <NodeResizeControl
            key={position}
            position={position}
            variant={ResizeControlVariant.Handle}
            minWidth={p.minW ?? 240}
            minHeight={p.minH ?? 120}
            maxWidth={p.maxW ?? 1000}
            maxHeight={p.maxH ?? 1400}
            style={{
              width: 11,
              height: 11,
              borderRadius: 999,
              background: "var(--c-panel)",
              border: `2px solid ${p.color}`,
              boxShadow: "0 1px 4px rgba(0,0,0,0.45)",
              opacity: p.selected ? 1 : 0,
              pointerEvents: p.selected ? "auto" : "none",
              transition: "opacity .12s",
            }}
          />
        ))
      )}

      <div
        onDoubleClick={onHeaderDoubleClick}
        className={cx(
          "a2e-node-header relative flex items-center gap-1.5 rounded-t-2xl px-2.5 py-1.5",
          p.bottomRounded ? "rounded-b-2xl" : "border-b border-line/50",
        )}
        style={{ background: `linear-gradient(90deg, ${p.color}2b, transparent 75%)` }}
      >
        <div className="grid h-6 w-6 shrink-0 place-items-center rounded-lg" style={{ background: `${p.color}2e`, color: p.color }}>{p.icon}</div>
        <div className="min-w-0 flex-1">
          <div className="a2e-node-title-row flex min-w-0 items-center gap-1.5">
            <CaretSafeInput
              className="nodrag min-w-0 flex-1 truncate bg-transparent text-xs font-semibold leading-tight outline-none placeholder:text-ink focus:underline"
              value={String(useNodeData(p.id)?.title ?? "")}
              placeholder={p.placeholderTitle}
              title={p.exactModel ?? p.placeholderTitle}
              onValue={(v) => upd(p.id, { title: v }, `title:${p.id}`)}
            />
            {p.providerLabel && <div data-provider-tag className={cx("inline-flex max-w-[108px] shrink-0 items-center gap-1 truncate rounded-full border px-1.5 py-0.5 text-[8px] font-medium leading-none", p.providerMissing ? "border-danger/30 bg-danger/10 text-danger" : "border-line/70 bg-field/80 text-mute")} title={p.providerTitle ?? p.providerLabel}>
              <span aria-hidden className={cx("h-1 w-1 shrink-0 rounded-full", p.providerMissing ? "bg-danger" : "bg-emerald-400")} />
              <span className="truncate">{p.providerLabel}</span>
            </div>}
          </div>
          {/* Show only the tier when the family name is already the header placeholder; keeps cards to two lines. */}
          {!p.title && p.exactModel ? (
            <div className="truncate text-[10px] leading-tight text-mute" title={p.exactModel}>
              {p.placeholderTitle && p.exactModel.startsWith(`${p.placeholderTitle} · `)
                ? p.exactModel.slice(p.placeholderTitle.length + 3)
                : p.exactModel}
            </div>
          ) : p.sub ? (
            <div className="truncate text-[10px] leading-tight text-mute">{p.sub}</div>
          ) : null}
        </div>
        {p.badge && <span className="hidden shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold sm:inline" style={{ background: `${p.color}26`, color: p.color }}>{p.badge}</span>}
        {p.actions}
        {!p.noCollapse && (
          <IconBtn onClick={() => upd(p.id, { collapsed: !p.collapsed })} title={p.collapsed ? "Expand" : "Collapse"} aria-label={p.collapsed ? "Expand node" : "Collapse node"}>
            {p.collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
          </IconBtn>
        )}
        {p.out && (
          <Handle
            type="source"
            id="out"
            position={Position.Right}
            className="a2e-handle"
            style={{ background: MEDIA_COLORS[p.out], top: 18 }}
            title="Drag to connect · double-click to list compatible nodes"
          />
        )}
      </div>
      {p.running && <div className="a2e-shimmer h-0.5 w-full" />}
      {effectiveResize === "both" ? <div className={cx("nowheel min-h-0 flex-1 overflow-y-auto", p.fillBody && "flex flex-col")}>{p.children}</div> : p.children}
    </div>
  );
}
