"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Search, X } from "lucide-react";
import {
  MEDIA_COLORS,
  connCandidates,
  inPorts,
  nodeLabel,
  outCandidates,
  outTypes,
  useStore,
} from "../lib/store";
import { handleIndex } from "../lib/engine";
import { cx } from "./ui";

export interface HandleMenuState {
  x: number;
  y: number;
  nodeId: string;
  handleId: string;
  kind: "source" | "target";
}

export interface HandleHoverTarget {
  nodeId: string;
  sourceHandle?: string;
  targetHandle?: string;
}

export function HandleConnectMenu({
  menu,
  onClose,
  onHoverTarget,
}: {
  menu: HandleMenuState;
  onClose: () => void;
  onHoverTarget?: (target: HandleHoverTarget | null) => void;
}) {
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const close = () => onClose();
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("blur", close);
      onHoverTarget?.(null);
    };
  }, [onClose, onHoverTarget]);

  const owner = nodes.find((n) => n.id === menu.nodeId);
  const isTarget = menu.kind === "target";
  const targetPort = useMemo(
    () => (owner && isTarget ? inPorts(owner).find((p) => p.id === menu.handleId) ?? null : null),
    [owner, isTarget, menu.handleId]
  );
  const types = useMemo(() => {
    if (!owner) return [];
    if (isTarget) return targetPort ? (Array.isArray(targetPort.type) ? targetPort.type : [targetPort.type]) : [];
    return outTypes(owner);
  }, [owner, isTarget, targetPort]);

  const inRows = useMemo(
    () => (isTarget ? connCandidates(nodes, edges, menu.nodeId, menu.handleId) : []),
    [isTarget, nodes, edges, menu.nodeId, menu.handleId]
  );
  const outRows = useMemo(
    () => (!isTarget ? outCandidates(nodes, edges, menu.nodeId, menu.handleId) : []),
    [isTarget, nodes, edges, menu.nodeId, menu.handleId]
  );

  const q = query.trim().toLowerCase();
  const filteredIn = useMemo(
    () => (q ? inRows.filter((c) => c.title.toLowerCase().includes(q)) : inRows),
    [inRows, q]
  );
  const filteredOut = useMemo(
    () => (q ? outRows.filter((c) => `${c.title} ${c.portLabel}`.toLowerCase().includes(q)) : outRows),
    [outRows, q]
  );

  if (!owner) return null;

  const totalCount = isTarget ? inRows.length : outRows.length;
  const shownCount = isTarget ? filteredIn.length : filteredOut.length;
  const parserIdx = !isTarget && owner.type === "parser" ? handleIndex(menu.handleId) : null;
  const ownerTitle = nodeLabel(owner);
  const heading = isTarget
    ? targetPort?.label ?? "Input"
    : parserIdx != null
      ? `#${parserIdx + 1}`
      : owner.type === "parser"
        ? "All"
        : ownerTitle;
  const badgeColor = MEDIA_COLORS[types[0] ?? "text"];

  const menuW = 208;
  const left =
    typeof window !== "undefined"
      ? Math.max(8, Math.min(isTarget && menu.x >= menuW + 16 ? menu.x - menuW - 8 : menu.x + 8, window.innerWidth - menuW - 8))
      : menu.x;
  const top =
    typeof window !== "undefined"
      ? Math.max(8, Math.min(menu.y - 12, window.innerHeight - 260))
      : menu.y;

  const S = useStore.getState;

  return (
    <>
      <div
        className="fixed inset-0 z-[60]"
        onMouseDown={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        role="dialog"
        aria-label={isTarget ? `Connect nodes to ${heading}` : `Connect ${heading} to nodes`}
        className="a2e-pop a2e-glass-menu fixed z-[61] w-[208px] overflow-hidden rounded-lg border border-line bg-panel/95 shadow-lg backdrop-blur-sm"
        style={{ left, top }}
      >
        <div className="flex items-center gap-1.5 border-b border-line/70 px-2 py-1">
          <span className="min-w-0 truncate text-[10px] font-semibold text-ink">{heading}</span>
          {types.length > 0 && (
            <span
              className="shrink-0 rounded px-1 text-[8px] font-semibold uppercase"
              style={{ background: `${badgeColor}22`, color: badgeColor }}
            >
              {types.join("/")}
            </span>
          )}
          <span className="flex-1" />
          <button
            type="button"
            className="grid h-4 w-4 shrink-0 place-items-center rounded text-mute hover:bg-panel2 hover:text-ink"
            onClick={onClose}
            aria-label="Close connection list"
          >
            <X size={10} />
          </button>
        </div>

        {totalCount > 8 && (
          <div className="relative border-b border-line/70 px-1.5 py-1">
            <Search size={10} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <input
              autoFocus
              className="w-full rounded border border-line bg-field py-0.5 pl-5 pr-1.5 text-[10px] text-ink outline-none placeholder:text-mute focus:border-accent/60"
              placeholder="Filter…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                onHoverTarget?.(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  onClose();
                }
              }}
            />
          </div>
        )}

        {isTarget &&
          types.includes("image") &&
          inRows.some((c) => c.addable && !c.connected) && (
            <button
              type="button"
              className="flex w-full items-center gap-1.5 border-b border-line/70 px-2 py-1 text-left text-[10px] text-ink transition hover:bg-panel2"
              title="Character profiles first, then the most recent image results, then image sets — only while the port has room"
              onClick={() => {
                const wired = S().suggestRefs({ targetId: menu.nodeId, portId: menu.handleId });
                if (wired) onClose();
              }}
            >
              <span aria-hidden>✨</span>
              <span className="min-w-0 flex-1 truncate">Auto-fill picture inputs</span>
            </button>
          )}

        <div className="max-h-48 overflow-y-auto py-0.5" onMouseLeave={() => onHoverTarget?.(null)}>
          {totalCount === 0 && (
            <div className="space-y-1.5 p-2 text-[10px] text-mute">
              <div>
                {isTarget
                  ? `No other node in this workflow outputs ${types.join(" / ") || "this type"}.`
                  : `No other node in this workflow accepts ${types.join(" / ") || "this type"}.`}
              </div>
              <button
                type="button"
                className="w-full rounded border border-line bg-field px-2 py-1 text-[10px] text-ink transition hover:bg-panel2"
                onClick={() => {
                  onClose();
                  S().set({ modal: "quick", quickPos: null });
                }}
              >
                Add node…
              </button>
            </div>
          )}

          {totalCount > 0 && shownCount === 0 && (
            <div className="px-2 py-1.5 text-[10px] text-mute">No matches.</div>
          )}

          {isTarget &&
            filteredIn.map((c) => {
              const on = c.connected != null;
              const disabled = !on && !c.addable;
              return (
                <button
                  key={c.key}
                  type="button"
                  className={cx(
                    "flex w-full items-center gap-1.5 px-2 py-1 text-left text-[10px] transition focus:bg-panel2 focus:outline-none",
                    on ? "bg-panel2/80" : "hover:bg-panel2",
                    disabled && "cursor-not-allowed opacity-40"
                  )}
                  onMouseEnter={() => onHoverTarget?.({ nodeId: c.id, sourceHandle: c.sourceHandle })}
                  onFocus={() => onHoverTarget?.({ nodeId: c.id, sourceHandle: c.sourceHandle })}
                  onBlur={() => onHoverTarget?.(null)}
                  onClick={() => {
                    if (on) S().deleteEdge(c.connected!);
                    else if (c.addable)
                      S().connect({
                        source: c.id,
                        target: menu.nodeId,
                        sourceHandle: c.sourceHandle,
                        targetHandle: menu.handleId,
                      });
                  }}
                  disabled={disabled}
                  title={disabled ? "Would exceed the input limit or create a loop" : undefined}
                >
                  <span
                    className={cx(
                      "grid h-3 w-3 shrink-0 place-items-center rounded-full border transition",
                      on ? "border-emerald-500 bg-emerald-500 text-white" : "border-line bg-field"
                    )}
                  >
                    {on && <Check size={8} strokeWidth={3} />}
                  </span>
                  {c.thumb && (
                    // eslint-disable-next-line @next/next/no-img-element -- tiny model thumbnails from remote URLs
                    <img src={c.thumb} alt="" className="h-3.5 w-3.5 shrink-0 rounded-sm object-cover" />
                  )}
                  <span className="min-w-0 flex-1 truncate text-ink">{c.title}</span>
                </button>
              );
            })}

          {!isTarget &&
            filteredOut.map((c) => {
              const on = c.connected != null;
              const disabled = !on && !c.addable;
              const pc = MEDIA_COLORS[c.portType];
              return (
                <button
                  key={c.key}
                  type="button"
                  className={cx(
                    "flex w-full items-center gap-1.5 px-2 py-1 text-left text-[10px] transition focus:bg-panel2 focus:outline-none",
                    on ? "bg-panel2/80" : "hover:bg-panel2",
                    disabled && "cursor-not-allowed opacity-40"
                  )}
                  onMouseEnter={() => onHoverTarget?.({ nodeId: c.id, targetHandle: c.targetHandle })}
                  onFocus={() => onHoverTarget?.({ nodeId: c.id, targetHandle: c.targetHandle })}
                  onBlur={() => onHoverTarget?.(null)}
                  onClick={() => {
                    if (on) S().deleteEdge(c.connected!);
                    else if (c.addable)
                      S().connect({
                        source: menu.nodeId,
                        target: c.id,
                        sourceHandle: menu.handleId,
                        targetHandle: c.targetHandle,
                      });
                  }}
                  disabled={disabled}
                  title={
                    disabled
                      ? "Would exceed the input limit or create a loop"
                      : c.replaces
                        ? "Replaces existing connection"
                        : undefined
                  }
                >
                  <span
                    className={cx(
                      "grid h-3 w-3 shrink-0 place-items-center rounded-full border transition",
                      on ? "border-emerald-500 bg-emerald-500 text-white" : "border-line bg-field"
                    )}
                  >
                    {on && <Check size={8} strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-ink">{c.title}</span>
                  <span className="flex max-w-[68px] shrink-0 items-center gap-1 text-[9px] text-mute">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: pc }} />
                    <span className="truncate">{c.portLabel}</span>
                  </span>
                  {c.replaces && !on && (
                    <span className="shrink-0 rounded bg-field px-1 text-[8px] text-mute">swap</span>
                  )}
                </button>
              );
            })}
        </div>
      </div>
    </>
  );
}
