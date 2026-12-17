import type { Edge } from "@xyflow/react";
import type { FlowNode } from "./types";
import { frameBox, isInside } from "./edgeGroups";

export type AlignMode = "left" | "cx" | "right" | "top" | "cy" | "bottom" | "dx" | "dy" | "pack-row" | "pack-col";
export type LayoutDirection = "lr" | "tb";

export interface Point { x: number; y: number }
export interface LayoutOpts {
  gap?: number;
  gapX?: number;
  gapY?: number;
  cols?: number;
  direction?: LayoutDirection;
  scope?: "all" | "selection";
  maxPerLayer?: number;
  snap?: boolean;
  gridSize?: number;
}

const DEFAULT_W = 300;
const DEFAULT_H = 200;
const DEFAULT_FLOW_H = 240;
export const DEFAULT_GAP_X = 40;
export const DEFAULT_GAP_Y = 32;
const LAYER_GAP_X = 96;
const LAYER_GAP_Y = 64;
const FRAME_PAD = 36;
const FRAME_HEADER_PAD = 52;
const MIN_NODE_W = 220;
const MAX_NODE_W = 820;

export function nodeSize(n: FlowNode, fallbackH = DEFAULT_H): { w: number; h: number } {
  if (n.type === "frame") {
    const b = frameBox(n);
    return { w: b.w, h: b.h };
  }
  return {
    w: n.measured?.width ?? n.width ?? DEFAULT_W,
    h: n.measured?.height ?? n.height ?? fallbackH,
  };
}

export function snapVal(v: number, gridSize = 16, snap = false): number {
  const step = gridSize > 0 ? gridSize : 16;
  return snap ? Math.round(v / step) * step : Math.round(v);
}

function snapPos(p: Point, opts?: { snap?: boolean; gridSize?: number }): Point {
  return {
    x: snapVal(p.x, opts?.gridSize, opts?.snap),
    y: snapVal(p.y, opts?.gridSize, opts?.snap),
  };
}

/**
 * Resolve which nodes a layout command moves.
 * When non-frame nodes are selected alongside a wrapping frame, the frame stays out of
 * the move list so it never gets lined up like a child node (it re-fits afterward instead).
 */
export function selectLayoutTargets(nodes: FlowNode[], scope: "all" | "selection"): FlowNode[] {
  if (scope === "selection") {
    const sel = nodes.filter((n) => n.selected);
    const nonFrames = sel.filter((n) => n.type !== "frame");
    return nonFrames.length ? nonFrames : sel;
  }
  return nodes.filter((n) => n.type !== "frame" && n.type !== "note");
}

/** Record which frames currently contain each moving node before positions change. */
export function captureFrameMembers(nodes: FlowNode[], movingIds: Set<string>): Map<string, string[]> {
  const result = new Map<string, string[]>();
  const moving = nodes.filter((n) => movingIds.has(n.id) && n.type !== "frame");
  if (!moving.length) return result;
  for (const frame of nodes) {
    if (frame.type !== "frame") continue;
    const box = frameBox(frame);
    const members = moving.filter((n) => isInside(n, box)).map((n) => n.id);
    if (members.length) result.set(frame.id, members);
  }
  return result;
}

/** Compute tight bounds around a list of member nodes, leaving room for the frame header. */
export function fitFrameBounds(members: FlowNode[], pad = FRAME_PAD, headerPad = FRAME_HEADER_PAD): { x: number; y: number; width: number; height: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of members) {
    const { w, h } = nodeSize(n, DEFAULT_FLOW_H);
    minX = Math.min(minX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxX = Math.max(maxX, n.position.x + w);
    maxY = Math.max(maxY, n.position.y + h);
  }
  return {
    x: Math.round(minX - pad),
    y: Math.round(minY - headerPad),
    width: Math.max(240, Math.round(maxX - minX + pad * 2)),
    height: Math.max(160, Math.round(maxY - minY + headerPad + pad)),
  };
}

/** Update any tracked frames so they stay wrapped neatly around their moved member nodes. */
export function applyFrameFits(nodes: FlowNode[], frameMembers: Map<string, string[]>): FlowNode[] {
  if (!frameMembers.size) return nodes;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return nodes.map((n) => {
    const ids = frameMembers.get(n.id);
    if (!ids?.length) return n;
    const members = ids.map((id) => byId.get(id)).filter((m): m is FlowNode => !!m && m.type !== "frame");
    if (!members.length) return n;
    const b = fitFrameBounds(members);
    return { ...n, position: { x: b.x, y: b.y }, width: b.width, height: b.height };
  });
}

/** Return direct non-frame member nodes currently sitting inside `frame`. */
export function membersOfFrame(nodes: FlowNode[], frame: FlowNode): FlowNode[] {
  const box = frameBox(frame);
  return nodes.filter((n) => n.id !== frame.id && n.type !== "frame" && isInside(n, box));
}

/**
 * Align, distribute, or tightly pack a set of nodes.
 * Unlike naive distribute, overlapping nodes spread apart using a positive gap instead of
 * compressing further onto each other.
 */
export function computeAlign(targets: FlowNode[], mode: AlignMode, opts: LayoutOpts = {}): Map<string, Point> {
  const pos = new Map<string, Point>();
  if (targets.length < 2) return pos;
  const gapX = opts.gapX ?? opts.gap ?? DEFAULT_GAP_X;
  const gapY = opts.gapY ?? opts.gap ?? DEFAULT_GAP_Y;
  const boxes = targets.map((n) => ({ n, ...nodeSize(n) }));
  const minX = Math.min(...boxes.map((b) => b.n.position.x));
  const maxX = Math.max(...boxes.map((b) => b.n.position.x + b.w));
  const minY = Math.min(...boxes.map((b) => b.n.position.y));
  const maxY = Math.max(...boxes.map((b) => b.n.position.y + b.h));

  if (mode === "dx" || mode === "dy") {
    const horiz = mode === "dx";
    const sorted = [...boxes].sort((a, b) => (horiz ? a.n.position.x - b.n.position.x : a.n.position.y - b.n.position.y));
    const total = sorted.reduce((sum, b) => sum + (horiz ? b.w : b.h), 0);
    const span = horiz ? maxX - minX : maxY - minY;
    const rawGap = (span - total) / (sorted.length - 1);
    // If nodes overlap (negative gap), spread them cleanly instead of pulling them tighter.
    const stepGap = rawGap < 0 ? (horiz ? gapX : gapY) : rawGap;
    let cur = horiz ? minX : minY;
    for (const b of sorted) {
      pos.set(b.n.id, snapPos(horiz ? { x: cur, y: b.n.position.y } : { x: b.n.position.x, y: cur }, opts));
      cur += (horiz ? b.w : b.h) + stepGap;
    }
    return pos;
  }

  if (mode === "pack-row" || mode === "pack-col") {
    const horiz = mode === "pack-row";
    const sorted = [...boxes].sort((a, b) => (horiz ? a.n.position.x - b.n.position.x : a.n.position.y - b.n.position.y));
    let cur = horiz ? minX : minY;
    for (const b of sorted) {
      pos.set(b.n.id, snapPos(horiz ? { x: cur, y: minY } : { x: minX, y: cur }, opts));
      cur += (horiz ? b.w : b.h) + (horiz ? gapX : gapY);
    }
    return pos;
  }

  for (const b of boxes) {
    const p = { ...b.n.position };
    if (mode === "left") p.x = minX;
    if (mode === "right") p.x = maxX - b.w;
    if (mode === "cx") p.x = (minX + maxX) / 2 - b.w / 2;
    if (mode === "top") p.y = minY;
    if (mode === "bottom") p.y = maxY - b.h;
    if (mode === "cy") p.y = (minY + maxY) / 2 - b.h / 2;
    pos.set(b.n.id, snapPos(p, opts));
  }
  return pos;
}

/**
 * Arrange nodes into an overlap-free row-major grid, preserving their rough reading order.
 * Column widths match each column's widest node; row heights match each row's tallest node.
 */
export function computeGrid(targets: FlowNode[], opts: LayoutOpts = {}): { positions: Map<string, Point>; cols: number; rows: number } {
  const positions = new Map<string, Point>();
  if (!targets.length) return { positions, cols: 0, rows: 0 };
  const gapX = opts.gapX ?? opts.gap ?? DEFAULT_GAP_X;
  const gapY = opts.gapY ?? opts.gap ?? DEFAULT_GAP_Y;
  const cols = Math.max(1, Math.min(targets.length, opts.cols ?? Math.ceil(Math.sqrt(targets.length))));
  const rows = Math.ceil(targets.length / cols);

  const avgH = targets.reduce((s, n) => s + nodeSize(n, DEFAULT_FLOW_H).h, 0) / targets.length;
  const band = Math.max(80, avgH * 0.5);
  const sorted = [...targets].sort((a, b) => {
    const ba = Math.round(a.position.y / band);
    const bb = Math.round(b.position.y / band);
    return ba !== bb ? ba - bb : a.position.x - b.position.x;
  });

  const colW = Array.from({ length: cols }, () => 0);
  const rowH = Array.from({ length: rows }, () => 0);
  sorted.forEach((n, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const { w, h } = nodeSize(n, DEFAULT_FLOW_H);
    colW[c] = Math.max(colW[c], w);
    rowH[r] = Math.max(rowH[r], h);
  });

  const originX = Math.min(...targets.map((n) => n.position.x));
  const originY = Math.min(...targets.map((n) => n.position.y));
  const colX: number[] = [];
  const rowY: number[] = [];
  let cx = originX;
  for (let c = 0; c < cols; c++) { colX[c] = cx; cx += colW[c] + gapX; }
  let ry = originY;
  for (let r = 0; r < rows; r++) { rowY[r] = ry; ry += rowH[r] + gapY; }

  sorted.forEach((n, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    positions.set(n.id, snapPos({ x: colX[c], y: rowY[r] }, opts));
  });

  return { positions, cols, rows };
}

/** Match width across selected non-frame nodes, clamped to the inspector slider bounds. */
export function computeMatchWidth(targets: FlowNode[], mode: "max" | "min" | "avg" | "first" = "max"): number | null {
  if (targets.length < 2) return null;
  const widths = targets.map((n) => nodeSize(n).w);
  const raw = mode === "min"
    ? Math.min(...widths)
    : mode === "avg"
      ? widths.reduce((a, b) => a + b, 0) / widths.length
      : mode === "first"
        ? widths[0]
        : Math.max(...widths);
  const rounded = Math.round(raw / 10) * 10;
  return Math.min(MAX_NODE_W, Math.max(MIN_NODE_W, rounded));
}

/**
 * Smart layered DAG auto-layout supporting left→right or top→bottom flow.
 * - Uses barycenter sorting across incoming neighbors to reduce wire crossings.
 * - Wraps large fan-out layers (e.g. 17 models fed by one Prompt) into balanced sub-columns
 *   or sub-rows instead of stacking them into an unusable single line.
 */
export function computeAutoLayout(allNodes: FlowNode[], edges: Edge[], opts: LayoutOpts = {}): Map<string, Point> {
  const direction: LayoutDirection = opts.direction ?? "lr";
  const scope = opts.scope ?? "all";
  const targets = selectLayoutTargets(allNodes, scope);
  const positions = new Map<string, Point>();
  if (!targets.length) return positions;

  const targetIds = new Set(targets.map((n) => n.id));
  const internalEdges = edges.filter((e) => targetIds.has(e.source) && targetIds.has(e.target));
  const incoming = new Map<string, string[]>();
  for (const e of internalEdges) incoming.set(e.target, [...(incoming.get(e.target) ?? []), e.source]);

  const depth = new Map<string, number>();
  const computeDepth = (id: string, stack = new Set<string>()): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (stack.has(id)) return 0;
    stack.add(id);
    const ins = incoming.get(id) ?? [];
    const d = ins.length ? Math.max(...ins.map((src) => computeDepth(src, stack))) + 1 : 0;
    stack.delete(id);
    depth.set(id, d);
    return d;
  };
  targets.forEach((n) => computeDepth(n.id));

  const layers = new Map<number, FlowNode[]>();
  for (const n of targets) {
    const d = depth.get(n.id) ?? 0;
    layers.set(d, [...(layers.get(d) ?? []), n]);
  }

  const gapCross = opts.direction === "tb" ? (opts.gapX ?? opts.gap ?? DEFAULT_GAP_X) : (opts.gapY ?? opts.gap ?? DEFAULT_GAP_Y);
  const gapMain = opts.gap !== undefined ? Math.max(opts.gap * 1.5, direction === "lr" ? 64 : 48) : (direction === "lr" ? LAYER_GAP_X : LAYER_GAP_Y);
  const subGap = opts.direction === "tb" ? (opts.gapY ?? opts.gap ?? DEFAULT_GAP_Y) : (opts.gapX ?? opts.gap ?? DEFAULT_GAP_X);

  const originX = scope === "selection" ? Math.min(...targets.map((n) => n.position.x)) : 0;
  const originY = scope === "selection" ? Math.min(...targets.map((n) => n.position.y)) : 0;
  const placedOrder = new Map<string, number>();

  let mainCursor = direction === "lr" ? originX : originY;
  const layerKeys = [...layers.keys()].sort((a, b) => a - b);

  for (const k of layerKeys) {
    const layer = layers.get(k)!;
    layer.sort((a, b) => {
      const bary = (n: FlowNode) => {
        const ins = (incoming.get(n.id) ?? []).map((id) => placedOrder.get(id)).filter((v): v is number => v !== undefined);
        if (ins.length) return ins.reduce((s, v) => s + v, 0) / ins.length;
        return direction === "lr" ? n.position.y : n.position.x;
      };
      const ba = bary(a);
      const bb = bary(b);
      if (ba !== bb) return ba - bb;
      return direction === "lr" ? a.position.y - b.position.y : a.position.x - b.position.x;
    });

    const limit = opts.maxPerLayer ?? (layer.length > 6 ? Math.ceil(Math.sqrt(layer.length)) : layer.length);
    const subCount = Math.max(1, Math.ceil(layer.length / limit));
    const perSub = Math.ceil(layer.length / subCount);

    for (let sIdx = 0; sIdx < subCount; sIdx++) {
      const slice = layer.slice(sIdx * perSub, (sIdx + 1) * perSub);
      let crossCursor = direction === "lr" ? originY : originX;
      let maxMain = 0;

      for (const n of slice) {
        const { w, h } = nodeSize(n, DEFAULT_FLOW_H);
        const p = direction === "lr"
          ? { x: mainCursor, y: crossCursor }
          : { x: crossCursor, y: mainCursor };
        positions.set(n.id, snapPos(p, opts));
        placedOrder.set(n.id, direction === "lr" ? p.y + h / 2 : p.x + w / 2);
        crossCursor += (direction === "lr" ? h : w) + gapCross;
        maxMain = Math.max(maxMain, direction === "lr" ? w : h);
      }

      mainCursor += maxMain + (sIdx < subCount - 1 ? subGap : gapMain);
    }
  }

  return positions;
}
