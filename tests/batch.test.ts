import { describe, expect, it } from "vitest";
import { expandModelForParser } from "../src/lib/batch";
import type { Edge } from "@xyflow/react";
import { canConnect, inPorts, makeNode, portMaxFor } from "../src/lib/store";
import type { FlowNode } from "../src/lib/types";

const parser = (id: string, text: string): FlowNode => ({ id, type: "parser", position: { x: 0, y: 0 }, data: { text, parse: {} } });
const model = (id: string): FlowNode => ({ id, type: "model", position: { x: 300, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {} } });

let seq = 0;
const makeId = () => `new-${++seq}`;
const canAdd = (nodes: FlowNode[], edges: Edge[], edge: Edge) => {
  const target = nodes.find((node) => node.id === edge.target);
  const port = target && inPorts(target).find((candidate) => candidate.id === edge.targetHandle);
  if (target && port && portMaxFor(target, port) === 1 && edges.some((existing) => existing.target === edge.target && existing.targetHandle === edge.targetHandle)) return false;
  return canConnect(nodes, edges, edge);
};

describe("parser per-item model expansion", () => {
  it("creates one independent model node per parser item and copies safe inputs", () => {
    seq = 0;
    const p = parser("parser", "A [fox]\nB [owl]");
    const m = model("model");
    const reference = makeNode("media", { x: 0, y: 200 }, { media: "image" });
    reference.id = "reference";
    const edges: Edge[] = [
      { id: "prompt", source: "parser", sourceHandle: "out-0", target: "model", targetHandle: "prompt" },
      { id: "image", source: "reference", target: "model", targetHandle: "images" },
    ];
    const result = expandModelForParser([p, m, reference], edges, "model", makeId, canAdd);
    expect(result.error).toBeUndefined();
    expect(result.itemIds).toHaveLength(2);
    expect(result.nodes.filter((node) => node.type === "model")).toHaveLength(2);
    expect(result.nodes.find((node) => node.id === "new-1")?.data.title).toContain("item 2");
    expect(result.edges.filter((edge) => edge.targetHandle === "prompt").map((edge) => edge.sourceHandle)).toEqual(["out-0", "out-1"]);
    expect(result.edges.filter((edge) => edge.targetHandle === "images")).toHaveLength(2);
  });

  it("does not copy downstream edges into single-slot destinations for every item", () => {
    seq = 0;
    const p = parser("parser", "A [fox]\nB [owl]");
    const m = model("model");
    const preview = makeNode("preview", { x: 700, y: 0 });
    preview.id = "preview";
    const edges: Edge[] = [
      { id: "prompt", source: "parser", sourceHandle: "out-0", target: "model", targetHandle: "prompt" },
      { id: "preview-edge", source: "model", target: "preview", targetHandle: "in" },
    ];
    const result = expandModelForParser([p, m, preview], edges, "model", makeId, canAdd);
    expect(result.skippedOutgoing).toBe(1);
    expect(result.edges.filter((edge) => edge.target === "preview")).toHaveLength(1);
  });

  it("requires exactly one connected parser and parsed items", () => {
    const m = model("model");
    expect(expandModelForParser([m], [], "model", makeId, canAdd).error).toMatch(/connect a Prompt Parser/i);
    const p = parser("parser", "");
    expect(expandModelForParser([p, m], [{ id: "e", source: "parser", target: "model", targetHandle: "prompt" }], "model", makeId, canAdd).error).toMatch(/no parsed items/i);
  });
});
