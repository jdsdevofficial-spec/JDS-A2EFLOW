import { describe, expect, it } from "vitest";
import { makeNode } from "../src/lib/store";
import { diffRunSnapshots, snapshotDeltaCount } from "../src/lib/runSnapshots";
import type { WorkflowRunSnapshot } from "../src/lib/types";

const snap = (nodes: WorkflowRunSnapshot["graph"]["nodes"], edges: WorkflowRunSnapshot["graph"]["edges"]): WorkflowRunSnapshot => ({
  id: "run",
  startedAt: 1,
  status: "done",
  scope: "workflow",
  nodeIds: [],
  graph: { nodes, edges },
});

describe("run snapshot diffs", () => {
  it("reports added, removed, and config-changed nodes plus connection changes", () => {
    const retained = makeNode("prompt", { x: 0, y: 0 });
    retained.id = "retained";
    const removed = makeNode("note", { x: 1, y: 1 });
    removed.id = "removed";
    const oldGraph = snap([retained, removed], [{ id: "edge-old", source: "retained", target: "removed" }]);
    const changed = { ...retained, data: { ...retained.data, text: "updated" } };
    const added = makeNode("note", { x: 2, y: 2 });
    added.id = "added";
    const newGraph = snap([changed, added], [{ id: "edge-new", source: "retained", target: "added" }]);
    const diff = diffRunSnapshots(oldGraph, newGraph);
    expect(diff.addedNodes).toEqual(["added"]);
    expect(diff.removedNodes).toEqual(["removed"]);
    expect(diff.changedNodes).toEqual(["retained"]);
    expect(diff.addedEdges).toHaveLength(1);
    expect(diff.removedEdges).toHaveLength(1);
    expect(snapshotDeltaCount(diff)).toBe(5);
  });

  it("ignores canvas selection and measured layout metadata", () => {
    const node = makeNode("prompt", { x: 0, y: 0 });
    node.id = "same";
    const a = snap([node], []);
    const b = snap([{ ...node, selected: true, measured: { width: 123, height: 80 } }], []);
    expect(snapshotDeltaCount(diffRunSnapshots(a, b))).toBe(0);
  });
});
