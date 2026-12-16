"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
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
      ? `${ownerTitle} · #${parserIdx + 1}`
      : owner.type === "parser"
        ? `${ownerTitle} · all`
        : ownerTitle;
  const badgeColor = MEDIA_COLORS[types[0] ?? "text"];

  const menuW = 264;
  const left =
    typeof window !== "undefined"
      ? Math.max(12, Math.min(isTarget && menu.x >= menuW + 24 ? menu.x - menuW - 8 : menu.x + 8, window.innerWidth - menuW - 12))
      : menu.x;
  const top =
    typeof window !== "undefined"
      ? Math.max(12, Math.min(menu.y - 14, window.innerHeight - 360))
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
        className="a2e-pop fixed z-[61] w-[264px] overflow-hidden rounded-xl border border-line bg-panel shadow-2xl"
        style={{ left, top }}
      >
        <div className="flex items-center gap-2 border-b border-line px-2.5 py-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[11px] font-semibold text-ink">{heading}</span>
              {types.length > 0 && (
                <span
                  className="shrink-0 rounded px-1 text-[9px] font-semibold uppercase"
                  style={{ background: `${badgeColor}22`, color: badgeColor }}
                >
                  {types.join(" / ")}
                </span>
              )}
            </div>
            <div className="text-[10px] text-mute">
              {isTarget ? "Connect source to this input" : "Connect this output to a node"}
            </div>
          </div>
          <button
            type="button"
            className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-mute hover:bg-panel2 hover:text-ink"
            onClick={onClose}
            aria-label="Close connection list"
          >
            <X size={12} />
          </button>
        </div>

        {totalCount > 6 && (
          <div className="relative border-b border-line px-2 py-1.5">
            <Search size={12} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
            <input
              autoFocus
              className="a2e-field w-full !py-1 !pl-6 !text-[11px]"
              placeholder="Filter nodes…"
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

        <div className="max-h-64 overflow-y-auto" onMouseLeave={() => onHoverTarget?.(null)}>
          {totalCount === 0 && (
            <div className="space-y-2 p-3 text-[11px] text-mute">
              <div>
                {isTarget
                  ? `No other node in this workflow outputs ${types.join(" / ") || "this type"}.`
                  : `No other node in this workflow accepts ${types.join(" / ") || "this type"}.`}
              </div>
              <button
                type="button"
                className="w-full rounded-lg border border-line bg-field px-2.5 py-1.5 text-[11px] text-ink transition hover:bg-panel2"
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
            <div className="p-3 text-[11px] text-mute">No matching nodes.</div>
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
                    "flex w-full items-center gap-2 border-b border-line px-2.5 py-1.5 text-left text-[11px] transition last:border-0 focus:bg-panel2 focus:outline-none",
                    on ? "bg-panel2" : "hover:bg-panel2",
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
                  title={
                    on
                      ? "Connected — click to disconnect"
                      : disabled
                        ? "Would exceed the input limit or create a loop"
                        : "Click to connect"
                  }
                >
                  <span
                    className={cx(
                      "grid h-3.5 w-6 shrink-0 place-items-center rounded-full border transition",
                      on ? "border-emerald-500 bg-emerald-500" : "border-line bg-field"
                    )}
                  >
                    <span className={cx("h-2.5 w-2.5 rounded-full bg-white transition-transform", on && "translate-x-[5px]")} />
                  </span>
                  {c.thumb && (
                    // eslint-disable-next-line @next/next/no-img-element -- tiny model thumbnails from remote URLs
                    <img src={c.thumb} alt="" className="h-5 w-5 shrink-0 rounded object-cover" />
                  )}
                  <span className="min-w-0 flex-1 truncate text-ink">{c.title}</span>
                  {on && <X size={10} className="shrink-0 text-mute" />}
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
                    "flex w-full items-center gap-2 border-b border-line px-2.5 py-1.5 text-left text-[11px] transition last:border-0 focus:bg-panel2 focus:outline-none",
                    on ? "bg-panel2" : "hover:bg-panel2",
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
                    on
                      ? "Connected — click to disconnect"
                      : disabled
                        ? "Would exceed the input limit or create a loop"
                        : c.replaces
                          ? "Click to replace the existing connection on this input"
                          : "Click to connect"
                  }
                >
                  <span
                    className={cx(
                      "grid h-3.5 w-6 shrink-0 place-items-center rounded-full border transition",
                      on ? "border-emerald-500 bg-emerald-500" : "border-line bg-field"
                    )}
                  >
                    <span className={cx("h-2.5 w-2.5 rounded-full bg-white transition-transform", on && "translate-x-[5px]")} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-ink">{c.title}</div>
                    <div className="flex items-center gap-1 text-[10px] text-mute">
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: pc }} />
                      <span className="truncate">{c.portLabel}</span>
                    </div>
                  </div>
                  {c.replaces && !on && (
                    <span className="shrink-0 rounded bg-field px-1 py-0.5 text-[9px] text-mute">swap</span>
                  )}
                  {on && <X size={10} className="shrink-0 text-mute" />}
                </button>
              );
            })}
        </div>
      </div>
    </>
  );
}
