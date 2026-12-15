"use client";

import { useMemo, useState } from "react";
import { Handle, Position } from "@xyflow/react";
import { Plus, X } from "lucide-react";
import type { FlowNode } from "../lib/types";
import { MEDIA_COLORS, connCandidates, useStore } from "../lib/store";
import { handleIndex, outputCount, outputsOf } from "../lib/engine";
import { cx } from "./ui";

/**
 * The connection-toggle row for plain text inputs (Prompt "Text", Parser "Extra text") —
 * the same UI model inputs have: wire chips with per-edge disconnect, and a
 * "Nodes" picker whose rows toggle each candidate source on or off.
 */

function connKey(
  s: {
    edges: { id: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }[];
    nodes: FlowNode[];
  },
  nodeId: string,
  portId: string
) {
  return s.edges
    .filter((e) => e.target === nodeId && e.targetHandle === portId)
    .map((e) => {
      const n = s.nodes.find((x) => x.id === e.source);
      const title =
        n?.data.title ||
        (n?.type === "model"
          ? undefined
          : n?.type === "media"
            ? `${n.data.media} set`
            : n?.type === "character"
              ? "Character profile"
              : n?.type === "prompt"
              ? "Prompt"
              : n?.type === "parser"
                ? "Parser"
                : "Preview") ||
        "?";
      const idx = handleIndex(e.sourceHandle);
      const cnt = idx != null ? 1 : n?.type === "parser" ? Math.max(1, outputCount(e.source)) : outputsOf(e.source).length || (n?.type === "prompt" ? 1 : 0);
      return [e.id, e.source, title, cnt, "", idx ?? ""].join("\u0001");
    })
    .join("\n");
}

export function TextInputPort({ nodeId, portId, label, hint }: { nodeId: string; portId: string; label: string; hint?: string }) {
  const key = useStore((s) => connKey(s, nodeId, portId));
  const conns = useMemo(
    () =>
      key
        ? key.split("\n").map((l) => {
            const [eid, sid, title, cnt, thumb, idx] = l.split("\u0001");
            return { eid, sid, title, cnt: Number(cnt), thumb, idx: idx === "" || idx == null ? null : Number(idx) };
          })
        : [],
    [key]
  );
  const [open, setOpen] = useState(false);
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const cands = connCandidates(nodes, edges, nodeId, portId);

  return (
    <div className="relative">
      <div className="relative flex items-center gap-2 px-3 pt-2">
        <Handle type="target" id={portId} position={Position.Left} className="a2e-handle" style={{ background: MEDIA_COLORS.text }} />
        <span className="text-[11px] font-medium">{label}</span>
        <span className="rounded px-1 text-[9px] font-semibold uppercase" style={{ background: `${MEDIA_COLORS.text}22`, color: MEDIA_COLORS.text }}>
          text
        </span>
        <span className="flex-1" />
        <button
          className={cx("nodrag flex items-center gap-0.5 text-[10px]", open ? "text-ink" : "text-mute hover:text-ink")}
          onClick={() => setOpen(!open)}
          title="Connect other nodes to this input — toggle each one on or off"
        >
          <Plus size={11} /> Nodes
        </button>
      </div>
      {hint && <div className="px-3 pb-1 text-[10px] leading-snug text-mute">{hint}</div>}
      {conns.length > 0 && (
        <div className="flex flex-wrap gap-1 px-3 pb-1.5">
          {conns.map((c, i) => (
            <div key={c.eid} className="flex items-center gap-1 rounded-md border border-line bg-field py-0.5 pl-1 pr-0.5 text-[10px]">
              <span className="font-mono text-mute">#{i + 1}</span>
              <span className="max-w-[96px] truncate">{c.title}</span>
              {c.idx != null && (
                <span className="rounded bg-cyan-500/15 px-1 font-mono text-[9px] text-cyan-300" title="This edge carries parsed prompt (index)">
                  #{c.idx + 1}
                </span>
              )}
              {c.cnt > 1 && <span className="font-mono text-mute">×{c.cnt}</span>}
              <button
                className="nodrag grid h-4 w-4 place-items-center rounded text-mute hover:bg-red-500/20 hover:text-red-400"
                onClick={() => useStore.getState().deleteEdge(c.eid)}
              >
                <X size={9} />
              </button>
            </div>
          ))}
        </div>
      )}
      {open && (
        <div className="mx-3 mb-2 max-h-44 overflow-y-auto rounded-lg border border-line bg-panel">
          {cands.length === 0 && <div className="p-2 text-[10px] text-mute">No other node in this workflow outputs text.</div>}
          {cands.map((c) => {
            const on = c.connected != null;
            const disabled = !on && !c.addable;
            return (
              <button
                key={c.key}
                className={cx(
                  "nodrag flex w-full items-center gap-2 border-b border-line px-2 py-1.5 text-left text-[11px] last:border-0",
                  on ? "bg-panel2" : "hover:bg-panel2",
                  disabled && "cursor-not-allowed opacity-40"
                )}
                onClick={() => {
                  if (on) useStore.getState().deleteEdge(c.connected!);
                  else if (c.addable)
                    useStore.getState().connect({ source: c.id, target: nodeId, sourceHandle: c.sourceHandle, targetHandle: portId });
                }}
                disabled={disabled}
                title={on ? "Connected — click to disconnect" : disabled ? "Would exceed the input limit or create a loop" : "Click to connect"}
              >
                <span className={cx("grid h-3.5 w-6 shrink-0 place-items-center rounded-full border transition", on ? "border-emerald-500 bg-emerald-500" : "border-line bg-field")}>
                  <span className={cx("h-2.5 w-2.5 rounded-full bg-white transition-transform", on && "translate-x-[5px]")} />
                </span>
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                {on && <X size={10} className="shrink-0 text-mute" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
