import { beforeEach, describe, expect, it } from "vitest";
import type { Edge } from "@xyflow/react";
import {
  applyFrameFits,
  captureFrameMembers,
  computeAlign,
  computeAutoLayout,
  computeGrid,
  computeMatchWidth,
  fitFrameBounds,
  selectLayoutTargets,
} from "../src/lib/layout";
import type { FlowNode } from "../src/lib/types";
import { fresh, makeNode, useStore } from "./helpers";

function box(id: string, x: number, y: number, w = 300, h = 200, selected = false): FlowNode {
  return {
    id,
    type: "model",
    position: { x, y },
    width: w,
    height: h,
    selected,
    data: { modelId: "seedance", params: {} },
  } as FlowNode;
}

function overlaps(nodes: { x: number; y: number; w: number; h: number }[]): boolean {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const sepX = a.x + a.w <= b.x || b.x + b.w <= a.x;
      const sepY = a.y + a.h <= b.y || b.y + b.h <= a.y;
      if (!sepX && !sepY) return true;
    }
  }
  return false;
}

describe("canvas layout engine", () => {
  beforeEach(() => fresh());

  it("excludes frames when non-frames are selected alongside them", () => {
    const f = makeNode("frame", { x: 0, y: 0 });
    f.selected = true;
    const a = box("a", 40, 60, 300, 200, true);
    const b = box("b", 400, 60, 300, 200, true);
    expect(selectLayoutTargets([f, a, b], "selection").map((n) => n.id)).toEqual(["a", "b"]);
    expect(selectLayoutTargets([f], "selection").map((n) => n.id)).toEqual([f.id]);
  });

  it("aligns edges and centers accurately", () => {
    const a = box("a", 100, 50, 200, 100);
    const b = box("b", 400, 250, 300, 200);
    const left = computeAlign([a, b], "left");
    expect(left.get("a")?.x).toBe(100);
    expect(left.get("b")?.x).toBe(100);
    const right = computeAlign([a, b], "right");
    expect(right.get("a")?.x).toBe(500);
    expect(right.get("b")?.x).toBe(400);
    const cx = computeAlign([a, b], "cx");
    expect(cx.get("a")!.x + 100).toBe(cx.get("b")!.x + 150);
    const cy = computeAlign([a, b], "cy");
    expect(cy.get("a")!.y + 50).toBe(cy.get("b")!.y + 100);
  });

  it("unlaps overlapping nodes on distribute instead of pulling them tighter", () => {
    const a = box("a", 0, 0, 300, 200);
    const b = box("b", 100, 0, 300, 200);
    const dx = computeAlign([a, b], "dx", { gap: 40 });
    expect(dx.get("a")?.x).toBe(0);
    expect(dx.get("b")?.x).toBe(340);

    const c = box("c", 0, 0, 300, 200);
    const d = box("d", 0, 40, 300, 200);
    const dy = computeAlign([c, d], "dy", { gap: 32 });
    expect(dy.get("c")?.y).toBe(0);
    expect(dy.get("d")?.y).toBe(232);
  });

  it("packs selected nodes into a clean row or column", () => {
    const nodes = [box("b", 500, 200, 200, 100), box("a", 50, 90, 300, 150)];
    const row = computeAlign(nodes, "pack-row", { gap: 24 });
    expect(row.get("a")).toEqual({ x: 50, y: 90 });
    expect(row.get("b")).toEqual({ x: 374, y: 90 });

    const col = computeAlign(nodes, "pack-col", { gap: 24 });
    expect(col.get("a")).toEqual({ x: 50, y: 90 });
    expect(col.get("b")).toEqual({ x: 50, y: 264 });
  });

  it("arranges 17 overlapping nodes into a zero-overlap 5x4 grid", () => {
    const nodes = Array.from({ length: 17 }, (_, i) => box(`n${i}`, (i % 3) * 80, (i % 4) * 60, 320, 220));
    const { positions, cols, rows } = computeGrid(nodes, { gap: 40 });
    expect(cols).toBe(5);
    expect(rows).toBe(4);
    const placed = nodes.map((n) => ({ ...positions.get(n.id)!, w: 320, h: 220 }));
    expect(overlaps(placed)).toBe(false);
  });

  it("wraps large fan-out layers into sub-columns on auto-layout and supports TB", () => {
    const prompt = makeNode("prompt", { x: 0, y: 0 });
    const models = Array.from({ length: 17 }, (_, i) => box(`m${i}`, 400 + (i % 5) * 40, i * 10, 320, 220));
    const edges: Edge[] = models.map((m) => ({ id: `e-${m.id}`, source: prompt.id, target: m.id }));
    const lr = computeAutoLayout([prompt, ...models], edges, { direction: "lr", scope: "all" });
    const xs = new Set(models.map((m) => lr.get(m.id)?.x));
    expect(xs.size).toBeGreaterThan(1);
    const placedLr = [prompt, ...models].map((n) => ({
      ...lr.get(n.id)!,
      w: n.width ?? 300,
      h: n.height ?? 200,
    }));
    expect(overlaps(placedLr)).toBe(false);

    const tb = computeAutoLayout([prompt, ...models], edges, { direction: "tb", scope: "all" });
    const ys = new Set(models.map((m) => tb.get(m.id)?.y));
    expect(ys.size).toBeGreaterThan(1);
    expect(tb.get(prompt.id)!.y).toBeLessThan(Math.min(...models.map((m) => tb.get(m.id)!.y)));
  });

  it("clamps and rounds matched node widths", () => {
    expect(computeMatchWidth([box("a", 0, 0, 300, 100), box("b", 0, 0, 514, 100)], "max")).toBe(510);
    expect(computeMatchWidth([box("a", 0, 0, 100, 100), box("b", 0, 0, 150, 100)], "min")).toBe(220);
    expect(computeMatchWidth([box("a", 0, 0, 950, 100), box("b", 0, 0, 300, 100)], "max")).toBe(820);
  });

  it("re-fits wrapping frames around moved member nodes", () => {
    const f = makeNode("frame", { x: 0, y: 0 });
    f.width = 520;
    f.height = 360;
    const a = box("a", 50, 80, 200, 120);
    const b = box("b", 260, 80, 200, 120);
    const map = captureFrameMembers([f, a, b], new Set(["a", "b"]));
    expect(map.get(f.id)).toEqual(["a", "b"]);
    const moved = [f, { ...a, position: { x: 50, y: 80 } }, { ...b, position: { x: 400, y: 300 } }];
    const fitted = applyFrameFits(moved, map).find((n) => n.id === f.id)!;
    const expected = fitFrameBounds([moved[1], moved[2]]);
    expect(fitted.position).toEqual({ x: expected.x, y: expected.y });
    expect(fitted.width).toBe(expected.width);
    expect(fitted.height).toBe(expected.height);
  });

  it("runs store layout actions with undo and frame fitting", () => {
    const f = makeNode("frame", { x: 0, y: 0 });
    f.width = 600;
    f.height = 400;
    const a = box("a", 40, 60, 300, 200, true);
    const b = box("b", 90, 90, 300, 200, true);
    useStore.setState({ nodes: [f, a, b], edges: [] });

    useStore.getState().arrangeGrid({ cols: 2, gap: 40, scope: "selection" });
    const afterGrid = useStore.getState().nodes;
    const na = afterGrid.find((n) => n.id === "a")!;
    const nb = afterGrid.find((n) => n.id === "b")!;
    const nf = afterGrid.find((n) => n.id === f.id)!;
    expect(nb.position.x - (na.position.x + 300)).toBe(40);
    expect(nf.width!).toBeGreaterThanOrEqual(712);

    useStore.getState().undo();
    const afterUndo = useStore.getState().nodes;
    expect(afterUndo.find((n) => n.id === "b")?.position).toEqual({ x: 90, y: 90 });

    useStore.setState({ nodes: [a, b], edges: [] });
    const gid = useStore.getState().groupInFrame("Batch");
    expect(gid).toBeTruthy();
    const created = useStore.getState().nodes.find((n) => n.id === gid)!;
    expect(created.type).toBe("frame");
    expect(created.data.title).toBe("Batch");
    expect(useStore.getState().nodes[0].id).toBe(gid);
  });
});
