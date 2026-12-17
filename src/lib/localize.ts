import type { Edge } from "@xyflow/react";
import type { FlowNode } from "./types";
import { computeGrid, fitFrameBounds } from "./layout";

export interface LocaleTarget {
  code: string;
  label: string;
  native: string;
  directive: string;
}

export const LOCALES: LocaleTarget[] = [
  { code: "en", label: "English", native: "English", directive: "Localize dialogue, captions, and voice delivery into natural US English." },
  { code: "ja", label: "Japanese", native: "日本語", directive: "Localize dialogue, captions, and voice delivery into natural Japanese." },
  { code: "ko", label: "Korean", native: "한국어", directive: "Localize dialogue, captions, and voice delivery into natural Korean." },
  { code: "es", label: "Spanish", native: "Español", directive: "Localize dialogue, captions, and voice delivery into neutral Latin American Spanish." },
  { code: "tl", label: "Tagalog", native: "Filipino", directive: "Localize dialogue, captions, and voice delivery into natural conversational Tagalog/Filipino." },
  { code: "zh", label: "Chinese", native: "中文", directive: "Localize dialogue, captions, and voice delivery into natural Mandarin Chinese." },
  { code: "fr", label: "French", native: "Français", directive: "Localize dialogue, captions, and voice delivery into natural French." },
  { code: "de", label: "German", native: "Deutsch", directive: "Localize dialogue, captions, and voice delivery into natural German." },
];

/**
 * Pure planner that fans a source node (or selected model/prompt pair) out into localized
 * language variants arranged in a zero-overlap grid wrapped inside a single group frame.
 */
export function planLocalizationFanout(
  sourceNode: FlowNode,
  langCodes: string[],
  makeId: () => string,
  origin?: { x: number; y: number },
): { nodes: FlowNode[]; edges: Edge[]; frame: FlowNode } {
  const chosen = LOCALES.filter((l) => langCodes.includes(l.code));
  const startX = origin?.x ?? sourceNode.position.x + (sourceNode.width ?? 340) + 120;
  const startY = origin?.y ?? sourceNode.position.y;
  const nodes: FlowNode[] = [];
  const edges: Edge[] = [];

  for (const loc of chosen) {
    const id = makeId();
    const baseText = String(sourceNode.data.text ?? sourceNode.data.params?.prompt ?? "").trim();
    const promptText = baseText ? `[${loc.code.toUpperCase()} · ${loc.label}] ${loc.directive}\n\n${baseText}` : `[${loc.code.toUpperCase()} · ${loc.label}] ${loc.directive}`;

    const clone: FlowNode = {
      id,
      type: sourceNode.type === "model" ? "model" : "prompt",
      position: { x: startX, y: startY },
      width: sourceNode.width ?? 320,
      height: sourceNode.height ?? 200,
      selected: false,
      data:
        sourceNode.type === "model"
          ? {
              ...structuredClone(sourceNode.data),
              title: `${String(sourceNode.data.title || "Localized")} · ${loc.code.toUpperCase()}`,
              params: { ...(sourceNode.data.params ?? {}), prompt: promptText, ...(sourceNode.data.modelId === "tts" ? { country: loc.code } : {}) },
            }
          : {
              title: `${String(sourceNode.data.title || "Script")} · ${loc.code.toUpperCase()}`,
              text: promptText,
            },
    };
    nodes.push(clone);

    if (sourceNode.type === "model") {
      // Preserve reference handle link if source is a prompt? Usually source is cloned directly.
      void edges;
    }
  }

  const { positions } = computeGrid(nodes, { gap: 40, cols: Math.min(3, Math.max(1, Math.ceil(Math.sqrt(nodes.length)))) });
  const laidOut = nodes.map((n) => ({ ...n, position: positions.get(n.id) ?? n.position }));
  const bounds = fitFrameBounds(laidOut);
  const frame: FlowNode = {
    id: makeId(),
    type: "frame",
    position: { x: bounds.x, y: bounds.y },
    width: bounds.width,
    height: bounds.height,
    zIndex: -1,
    data: { title: `Localized (${chosen.map((c) => c.code.toUpperCase()).join(", ")})`, color: "#38bdf8" },
  };
  return { nodes: laidOut, edges, frame };
}
