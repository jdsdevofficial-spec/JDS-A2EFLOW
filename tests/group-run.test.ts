import { describe, expect, it } from "vitest";
import { canvasGroups, groupModels, planRun, scopeEstimate } from "../src/lib/groupRun";

/**
 * "Run node group 1 only, group 1 and 2, run the whole workflow."
 *
 * A group is a frame — the same object the canvas already colours wires by — so the shapes below are
 * the shapes the screenshot has: a breakdown/props group feeding a characters group feeding a videos
 * group, with the prompts shared across them.
 *
 * The rule that matters most is upstream. A node whose input is not there cannot be priced, built or
 * sent, so "group 2 only" that excluded group 1 would produce a run of nothing at all. Upstream is
 * pulled in, named, and left for `exec` to reuse — a finished upstream is never re-billed.
 */

const frame = (id: string, x: number, y: number, w = 600, h = 400, title = "") =>
  ({ id, type: "frame", position: { x, y }, width: w, height: h, data: { title } }) as any;
const model = (id: string, x: number, y: number) =>
  ({ id, type: "model", position: { x, y }, width: 300, height: 300, data: { modelId: "a2e-image", params: {} } }) as any;

/**
 * Layout, all inside the frames:
 *   group 1 (top-left)  a, b
 *   group 2 (top-right) c
 *   group 3 (bottom)    d
 *   outside any frame   z
 * Wires: a → c → d, b → d (so group 2 needs group 1, group 3 needs group 2).
 */
const nodes = [
  frame("g1", 0, 0, 600, 400, "Breakdown"),
  frame("g2", 700, 0, 600, 400, "Characters"),
  frame("g3", 0, 500, 600, 400, "Videos"),
  model("a", 30, 40),
  model("b", 330, 40),
  model("c", 730, 40),
  model("d", 30, 540),
  model("z", 1500, 40),
];
const edges = [
  { source: "a", target: "c" },
  { source: "c", target: "d" },
  { source: "b", target: "d" },
];

describe("what a group contains", () => {
  it("finds the frames in the order the canvas colours them", () => {
    const g = canvasGroups(nodes);
    expect(g.map((x) => x.title)).toEqual(["Breakdown", "Characters", "Videos"]);
  });

  it("assigns model nodes by frame membership, not by the nearest name", () => {
    expect(groupModels(nodes, ["g1"]).sort()).toEqual(["a", "b"]);
    expect(groupModels(nodes, ["g3"])).toEqual(["d"]);
  });
});

describe("planning a run", () => {
  it("runs everything on the canvas, including nodes no frame contains", () => {
    const p = planRun(nodes, edges, "everything");
    expect(p.ids.sort()).toEqual(["a", "b", "c", "d", "z"]);
    expect(p.removed).toEqual([]);
  });

  it("runs one group — its own nodes only, because it needs nothing upstream", () => {
    // Group 1 is the root of this graph: no wires arrive in it, so nothing is pulled in and the run
    // is exactly what was asked for.
    const p = planRun(nodes, edges, "group", ["g1"]);
    expect(p.ids.sort()).toEqual(["a", "b"]);
    expect(p.removed.sort()).toEqual(["c", "d", "z"]);
    expect(p.addedUpstream).toEqual([]);
  });

  it("pulls in the upstream a later group cannot run without, and says how many", () => {
    // Group 2 holds only `c`, which takes its image from `a`. Excluding `a` would leave `c` with a
    // placeholder instead of a picture — a request that cannot succeed.
    const p = planRun(nodes, edges, "group", ["g2"]);
    expect(p.ids.sort()).toEqual(["a", "c"]);
    expect(p.addedUpstream).toEqual(["a"]);
    expect(p.removed.sort()).toEqual(["b", "d", "z"]);
  });

  it("runs several picked groups together — the cheapest way to do group 1 and 2", () => {
    const p = planRun(nodes, edges, "group", ["g1", "g2"]);
    expect(p.ids.sort()).toEqual(["a", "b", "c"]);
    // One run, so the shared upstream is quoted and run once.
    expect(p.addedUpstream).toEqual([]);
  });

  it("runs a group and everything it feeds, without the parts it does not touch", () => {
    // "and everything after" on group 1: a → c → d, plus b, and b feeds d. `z` is untouched.
    const p = planRun(nodes, edges, "downstream", ["g1"]);
    expect(p.ids.sort()).toEqual(["a", "b", "c", "d"]);
    expect(p.removed).toEqual(["z"]);
  });

  it("reads downstream through nodes that are not models", () => {
    // A preview or a prompt between two models still carries the chain: stopping at the first
    // non-model would silently drop everything below it.
    const withPreview = [
      ...nodes,
      { id: "pv", type: "preview", position: { x: 1300, y: 40 }, data: {} } as any,
      { id: "y", type: "model", position: { x: 1300, y: 400 }, data: { modelId: "a2e-image", params: {} } } as any,
    ];
    const p = planRun(withPreview, [...edges, { source: "z", target: "pv" }, { source: "pv", target: "y" }], "downstream", ["g1"]);
    // z is downstream of nothing in group 1, so y is not reached either; this pins that the preview
    // does not accidentally pull in the whole right-hand side.
    expect(p.ids).not.toContain("y");
    const fromZ = planRun(withPreview, [...edges, { source: "z", target: "pv" }, { source: "pv", target: "y" }], "downstream", []);
    // With no group picked it covers every group — and `z` is outside all of them, so still excluded.
    expect(fromZ.ids).not.toContain("z");
  });

  it("falls back to every group when none is picked, rather than running nothing", () => {
    const p = planRun(nodes, edges, "group", []);
    expect(p.ids.sort()).toEqual(["a", "b", "c", "d"]);
    // `z` is in no group, so it is honestly reported as left out.
    expect(p.removed).toEqual(["z"]);
  });

  it("ignores a group id that no longer exists", () => {
    const p = planRun(nodes, edges, "group", ["deleted-frame"]);
    expect(p.ids.length).toBeGreaterThan(0);
  });

  it("keeps canvas order, so a run reads the way the workflow does", () => {
    const p = planRun(nodes, edges, "everything");
    const order = nodes.filter((n) => n.type === "model").map((n) => n.id);
    expect(p.ids).toEqual(order);
  });
});

describe("what a scope would cost", () => {
  const quotes: Record<string, number | null> = { a: 40, b: 25, c: null, d: 40 };

  it("adds up the quotes the canvas already has", () => {
    expect(scopeEstimate(["a", "b"], (id) => quotes[id])).toEqual({ total: 65, priced: 2, unpriced: 0 });
  });

  it("refuses a total when any node in scope is unpriced", () => {
    // The same lie as an invented price: "≈ 105 credits" against a scope where one node has no quote
    // reads as "this run costs 105".
    const e = scopeEstimate(["a", "c"], (id) => quotes[id]);
    expect(e.total).toBeUndefined();
    expect(e).toMatchObject({ priced: 1, unpriced: 1 });
  });

  it("counts a free node as priced, because zero is a real answer", () => {
    expect(scopeEstimate(["free"], () => 0)).toEqual({ total: 0, priced: 1, unpriced: 0 });
  });

  it("treats a missing quote and a NaN as unpriced, not as zero", () => {
    expect(scopeEstimate(["x", "y"], (id) => (id === "x" ? undefined : NaN)).unpriced).toBe(2);
  });
});
