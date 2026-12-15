import { describe, expect, it } from "vitest";
import { GROUP_PALETTE, edgeGroupColor, frameBox, groupsOf, isInside, membership } from "../src/lib/edgeGroups";

/**
 * Colouring connections by the group frame they arrive in.
 *
 * The failure modes are all silent: a wrong containment rule paints lines the wrong colour, an
 * unstable ordering makes colours jump when a frame is renamed, and overlapping frames need a
 * deterministic answer or two nodes in the same place get different colours.
 */

const frame = (id: string, x: number, y: number, w = 500, h = 400, title?: string, color?: string) => ({
  id, position: { x, y }, width: w, height: h, data: { title, color },
});
const node = (id: string, x: number, y: number, w = 300) => ({ id, position: { x, y }, width: w });

describe("containment", () => {
  it("uses the same rule the drag code uses, so colours agree with what moves", () => {
    const box = frameBox(frame("f", 0, 0, 500, 400));
    // Centre at 150+150=... node at x=100 with width 300 → centre 250; y+30 = 130. Inside.
    expect(isInside(node("a", 100, 100), box)).toBe(true);
    // Node above the frame.
    expect(isInside(node("b", 100, -100), box)).toBe(false);
    // Node to the right: centre 800 + 150 = 950 > 500.
    expect(isInside(node("c", 800, 100), box)).toBe(false);
  });

  it("treats a node hanging over the edge as inside when its centre is", () => {
    const box = frameBox(frame("f", 0, 0, 500, 400));
    expect(isInside(node("a", 250, 100), box)).toBe(true); // centre 400, still within 500
  });

  it("falls back to sensible frame dimensions when unset", () => {
    const box = frameBox({ position: { x: 0, y: 0 } });
    expect(box.w).toBe(520);
    expect(box.h).toBe(360);
  });

  it("prefers the size React Flow measured over a default", () => {
    // A frame the user never resized has no width/height — only `measured`. Reading `width` alone
    // silently substituted 520×360 for a frame twice that tall, so nodes in its lower half were
    // judged "outside" and never took the frame's colour.
    const tall = { position: { x: 0, y: 0 }, measured: { width: 900, height: 820 } };
    expect(frameBox(tall).w).toBe(900);
    expect(frameBox(tall).h).toBe(820);

    // A node 700px down a 820px frame must be inside it, not outside a 360px default.
    expect(isInside({ position: { x: 100, y: 700 }, measured: { width: 300, height: 240 } }, frameBox(tall))).toBe(true);
  });

  it("uses the node's measured width for its centre", () => {
    // Drag/move code measures the rendered width; so must this, or the two disagree.
    const box = frameBox({ position: { x: 0, y: 0 }, measured: { width: 500, height: 400 } });
    const wide = { position: { x: 300, y: 100 }, measured: { width: 600, height: 200 } }; // centre 600 → outside 500
    expect(isInside(wide, box)).toBe(false);
    const narrow = { position: { x: 300, y: 100 }, measured: { width: 100, height: 200 } }; // centre 350 → inside
    expect(isInside(narrow, box)).toBe(true);
  });
});

describe("group colours", () => {
  it("gives each frame a distinct colour", () => {
    const g = groupsOf([frame("a", 0, 0), frame("b", 0, 600), frame("c", 0, 1200)]);
    expect(new Set(g.map((x) => x.color)).size).toBe(3);
  });

  it("prefers the colour the user set on the frame", () => {
    const g = groupsOf([frame("a", 0, 0, 500, 400, "Crew", "#00ff00")]);
    expect(g[0].color).toBe("#00ff00");
  });

  it("assigns colours by position, so renaming or reordering nodes does not repaint", () => {
    const top = frame("t", 0, 0);
    const bottom = frame("b", 0, 900);
    const first = groupsOf([top, bottom]);
    const again = groupsOf([bottom, top]); // different input order, same canvas
    expect(again.map((g) => [g.id, g.color])).toEqual(first.map((g) => [g.id, g.color]));
  });

  it("labels unnamed frames so the colour can be explained", () => {
    expect(groupsOf([frame("a", 0, 0)])[0].title).toBe("Group 1");
    expect(groupsOf([frame("a", 0, 0, 500, 400, "Robots")])[0].title).toBe("Robots");
  });

  it("has enough palette entries for a realistic canvas", () => {
    expect(GROUP_PALETTE.length).toBeGreaterThanOrEqual(6);
    expect(new Set(GROUP_PALETTE).size).toBe(GROUP_PALETTE.length);
  });
});

describe("membership", () => {
  it("maps a node to the frame that contains it", () => {
    const m = membership([node("n1", 100, 100), node("n2", 100, 1200)], [
      frame("top", 0, 0, 500, 400, "Top"),
      frame("bottom", 0, 1000, 500, 400, "Bottom"),
    ]);
    expect(m.get("n1")!.id).toBe("top");
    expect(m.get("n2")!.id).toBe("bottom");
  });

  it("leaves an ungrouped node out entirely", () => {
    const m = membership([node("loose", 5000, 5000)], [frame("top", 0, 0)]);
    expect(m.has("loose")).toBe(false);
  });

  it("picks the tighter frame when two overlap", () => {
    const big = frame("big", 0, 0, 1000, 1000, "Big");
    const small = frame("small", 100, 100, 200, 200, "Small");
    const m = membership([node("n", 120, 130)], [big, small]);
    expect(m.get("n")!.id).toBe("small");
  });
});

describe("edge colour", () => {
  const member = membership([node("src", 5000, 5000), node("a", 100, 100), node("b", 100, 1200)], [
    frame("top", 0, 0, 500, 400, "Top", "#111111"),
    frame("bottom", 0, 1000, 500, 400, "Bottom", "#222222"),
  ]);

  it("gives each fan-out branch the colour of the group it arrives in", () => {
    // One image feeding two grouped nodes — the case asked for.
    const top = edgeGroupColor({ source: "src", target: "a" }, member);
    const bottom = edgeGroupColor({ source: "src", target: "b" }, member);
    expect(top).toBe("#111111");
    expect(bottom).toBe("#222222");
    expect(top).not.toBe(bottom);
  });

  it("uses the source's group when the edge leaves a group", () => {
    const out = edgeGroupColor({ source: "a", target: "src" }, member);
    expect(out).toBe("#111111");
  });

  it("returns undefined for an edge with neither end grouped, so the caller keeps its own colour", () => {
    expect(edgeGroupColor({ source: "src", target: "src" }, member)).toBeUndefined();
  });
});
