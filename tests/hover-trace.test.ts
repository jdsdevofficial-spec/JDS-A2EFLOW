import { describe, expect, it } from "vitest";
import { HOVER_HIGHLIGHT_DELAY_MS, connectedStream } from "../src/lib/hoverTrace";

describe("hover stream highlighting", () => {
  it("waits 0.8 seconds before highlighting", () => {
    expect(HOVER_HIGHLIGHT_DELAY_MS).toBe(800);
  });

  it("highlights only the hovered branch and shared upstream input in multi-stream graphs", () => {
    const edges = [
      { id: "e-p-a", source: "parser", target: "imgA" },
      { id: "e-a-va", source: "imgA", target: "vidA" },
      { id: "e-va-pa", source: "vidA", target: "prevA" },
      { id: "e-p-b", source: "parser", target: "imgB" },
      { id: "e-b-vb", source: "imgB", target: "vidB" },
      { id: "e-vb-pb", source: "vidB", target: "prevB" },
      { id: "e-ref-a", source: "refShared", target: "vidA" },
    ];

    const streamA = connectedStream("imgA", edges);
    expect([...streamA.nodeIds].sort()).toEqual(["imgA", "parser", "prevA", "vidA"]);
    expect([...streamA.edgeIds].sort()).toEqual(["e-a-va", "e-p-a", "e-va-pa"]);

    const fromVidA = connectedStream("vidA", edges);
    expect([...fromVidA.nodeIds].sort()).toEqual(["imgA", "parser", "prevA", "refShared", "vidA"]);
    expect([...fromVidA.edgeIds].sort()).toEqual(["e-a-va", "e-p-a", "e-ref-a", "e-va-pa"]);

    // Hovering the shared parser lights up every stream flowing out of it.
    const fromParser = connectedStream("parser", edges);
    expect([...fromParser.nodeIds].sort()).toEqual(["imgA", "imgB", "parser", "prevA", "prevB", "vidA", "vidB"]);
    expect(fromParser.edgeIds.has("e-ref-a")).toBe(false);
  });

  it("handles cycles and disconnected nodes safely", () => {
    const cyclic = [
      { id: "e1", source: "a", target: "b" },
      { id: "e2", source: "b", target: "c" },
      { id: "e3", source: "c", target: "a" },
    ];
    const res = connectedStream("b", cyclic);
    expect([...res.nodeIds].sort()).toEqual(["a", "b", "c"]);
    expect([...res.edgeIds].sort()).toEqual(["e1", "e2", "e3"]);

    const isolated = connectedStream("solo", cyclic);
    expect([...isolated.nodeIds]).toEqual(["solo"]);
    expect([...isolated.edgeIds]).toEqual([]);
  });
});
