import { describe, expect, it } from "vitest";
import { MODELS } from "../src/lib/registry";
import type { ModelDef } from "../src/lib/types";
import {
  A2E_GROUP,
  GROUP_ORDER,
  applyGroupOrder,
  compareGroups,
  familiesFor,
  groupModels,
  groupOrder,
  moveGroup,
} from "../src/lib/order";

/**
 * The palette's ordering had two faults and no tests:
 *
 *  1. A2E's own endpoints sorted last, because families came out in registry order.
 *  2. A family could appear twice, because the sidebar printed a header every time
 *     `group` changed — so a model filed out of place split its family in two with the
 *     same heading repeated. That is what made "reorganising the models" look broken.
 */

const model = (id: string, group: string, kind: ModelDef["kind"] = "video"): ModelDef =>
  ({ id, name: id, group, kind, out: ["video"], desc: "", endpoint: "/x", fields: [], ports: [], build: () => ({}) }) as ModelDef;

describe("family order", () => {
  it("puts A2E first, whatever the alphabet says", () => {
    const ordered = groupOrder([model("a", "Zebra"), model("b", "Alibaba"), model("c", A2E_GROUP)]);
    expect(ordered[0]).toBe(A2E_GROUP);
  });

  it("ranks every family in GROUP_ORDER before any unlisted one", () => {
    const ordered = groupOrder([model("a", "Unlisted"), model("b", "Kling")]);
    expect(ordered).toEqual(["Kling", "Unlisted"]);
  });

  it("is alphabetical among unlisted families, so the order is never arbitrary", () => {
    expect(groupOrder([model("a", "Zeta"), model("b", "Beta")])).toEqual(["Beta", "Zeta"]);
  });

  it("compares groups consistently in both directions", () => {
    expect(compareGroups(A2E_GROUP, "Kling")).toBeLessThan(0);
    expect(compareGroups("Kling", A2E_GROUP)).toBeGreaterThan(0);
    expect(compareGroups("Kling", "Kling")).toBe(0);
  });

  it("lists every real family exactly once", () => {
    const rows = groupModels();
    const groups = rows.map((r) => r.group);
    expect(new Set(groups).size).toBe(groups.length);
    // No model is lost or double-counted by the grouping.
    expect(rows.reduce((n, r) => n + r.models.length, 0)).toBe(MODELS.length);
  });

  it("never splits a family — the bug that made reordering look broken", () => {
    for (const kind of ["video", "image", "audio", "tool"] as const) {
      const seen = new Set<string>();
      for (const { group } of familiesFor(kind)) {
        expect(seen.has(group), `${group} appeared twice in ${kind}`).toBe(false);
        seen.add(group);
      }
    }
  });

  it("starts the video section with A2E", () => {
    const video = familiesFor("video");
    expect(video[0].group).toBe(A2E_GROUP);
    expect(video[0].models.some((m) => m.id === "a2e-video")).toBe(true);
  });

  it("starts the image section with A2E", () => {
    expect(familiesFor("image")[0].group).toBe(A2E_GROUP);
  });

  it("keeps every family name in GROUP_ORDER, or at least sorts it last", () => {
    const known = new Set(MODELS.map((m) => m.group));
    for (const g of GROUP_ORDER) {
      if (g === A2E_GROUP) continue;
      expect(known.has(g), `${g} is listed but has no models`).toBe(true);
    }
    const unlisted = [...known].filter((g) => !GROUP_ORDER.includes(g));
    expect(unlisted).toEqual([]);
  });

  it("sorts models inside a family by name, numerically (Kling 2.6 before Kling 3.0)", () => {
    const defs = [model("k3", "Kling"), model("k26", "Kling")];
    defs[0].name = "Kling 3.0";
    defs[1].name = "Kling 2.6";
    const [row] = groupModels(defs);
    expect(row.models.map((m) => m.name)).toEqual(["Kling 2.6", "Kling 3.0"]);
  });
});

describe("moving a family", () => {
  const all = ["A2E", "Seedance", "Kling", "Wan"];

  it("moves a family up and down predictably", () => {
    expect(moveGroup(all, "Wan", -1, all)).toEqual(["A2E", "Seedance", "Wan", "Kling"]);
    expect(moveGroup(all, "Seedance", 1, all)).toEqual(["A2E", "Kling", "Seedance", "Wan"]);
  });

  it("clamps at the ends instead of wrapping", () => {
    expect(moveGroup(all, "Wan", 5, all)).toEqual(all);
    expect(moveGroup(all, "Seedance", -5, all)).toEqual(all);
  });

  it("keeps A2E first even when asked to move something above it", () => {
    // Clamped to index 1, so Kling trades places with Seedance but cannot pass A2E.
    const out = moveGroup(all, "Kling", -5, all);
    expect(out[0]).toBe(A2E_GROUP);
    expect(out).toEqual(["A2E", "Kling", "Seedance", "Wan"]);
  });

  it("cannot be asked to move A2E itself out of first place", () => {
    expect(moveGroup(all, A2E_GROUP, 3, all)[0]).toBe(A2E_GROUP);
  });

  it("still returns every family when the stored order is partial", () => {
    const out = moveGroup(["Kling"], "Kling", 1, all);
    expect(out.slice().sort()).toEqual(all.slice().sort());
  });

  it("applies a stored order to rows", () => {
    const rows = [{ group: "Wan" }, { group: "Kling" }, { group: "A2E" }];
    const out = applyGroupOrder(rows, ["A2E", "Wan", "Kling"]).map((r) => r.group);
    expect(out).toEqual(["A2E", "Wan", "Kling"]);
  });
});
