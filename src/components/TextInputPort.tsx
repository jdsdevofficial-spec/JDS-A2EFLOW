"use client";

import { useMemo } from "react";
import { Handle, Position } from "@xyflow/react";
import { X } from "lucide-react";
import type { FlowNode } from "../lib/types";
import { MEDIA_COLORS, useStore } from "../lib/store";
import { handleIndex, outputCount, outputsOf } from "../lib/engine";

/**
 * Connection row for plain text inputs (Prompt "Text", Parser "Extra text"):
 * handle dot (double-click to toggle compatible nodes) plus wire chips with per-edge disconnect.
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

  return (
    <div className="relative">
      <div className="relative flex items-center gap-2 px-3 pt-2">
        <Handle
          type="target"
          id={portId}
          position={Position.Left}
          className="a2e-handle"
          style={{ background: MEDIA_COLORS.text }}
          title="Drag to connect · double-click to list compatible nodes"
        />
        <span className="text-[11px] font-medium">{label}</span>
        <span className="rounded px-1 text-[9px] font-semibold uppercase" style={{ background: `${MEDIA_COLORS.text}22`, color: MEDIA_COLORS.text }}>
          text
        </span>
      </div>
      {hint && <div className="px-3 pb-1 text-[10px] leading-snug text-mute">{hint}</div>}
      {conns.length > 0 && (
        <div className="flex flex-wrap gap-1 px-3 pb-1.5">
          {conns.map((c, i) => (
            <div key={c.eid} className="flex items-center gap-1 rounded-md border border-line bg-field py-0.5 pl-1 pr-0.5 text-[10px]">
              <span className="font-mono text-mute">#{i + 1}</span>
              <span className="max-w-[96px] truncate">{c.title}</span>
              {c.idx != null && (
                <span className="rounded bg-info-soft px-1 font-mono text-[9px] text-info" title="This edge carries parsed prompt (index)">
                  #{c.idx + 1}
                </span>
              )}
              {c.cnt > 1 && <span className="font-mono text-mute">×{c.cnt}</span>}
              <button
                type="button"
                aria-label={`Remove connection from ${c.title}`}
                className="nodrag grid h-4 w-4 place-items-center rounded text-mute hover:bg-red-500/20 hover:text-red-400"
                onClick={() => useStore.getState().deleteEdge(c.eid)}
              >
                <X size={9} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
