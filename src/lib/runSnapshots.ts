import type { WorkflowRunSnapshot } from "./types";

export interface SnapshotDiff {
  addedNodes: string[];
  removedNodes: string[];
  changedNodes: string[];
  addedEdges: string[];
  removedEdges: string[];
}

function comparable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(comparable).join(",")}]`;
  if (!value || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).filter((key) => object[key] !== undefined && key !== "selected" && key !== "measured").sort().map((key) => `${JSON.stringify(key)}:${comparable(object[key])}`).join(",")}}`;
}

export function diffRunSnapshots(older: WorkflowRunSnapshot, newer: WorkflowRunSnapshot): SnapshotDiff {
  const oldNodes = new Map(older.graph.nodes.map((node) => [node.id, node]));
  const newNodes = new Map(newer.graph.nodes.map((node) => [node.id, node]));
  const oldEdges = new Map(older.graph.edges.map((edge) => [edgeKey(edge), edge]));
  const newEdges = new Map(newer.graph.edges.map((edge) => [edgeKey(edge), edge]));
  return {
    addedNodes: [...newNodes.keys()].filter((id) => !oldNodes.has(id)),
    removedNodes: [...oldNodes.keys()].filter((id) => !newNodes.has(id)),
    changedNodes: [...newNodes.keys()].filter((id) => oldNodes.has(id) && comparable(oldNodes.get(id)) !== comparable(newNodes.get(id))),
    addedEdges: [...newEdges.keys()].filter((key) => !oldEdges.has(key)),
    removedEdges: [...oldEdges.keys()].filter((key) => !newEdges.has(key)),
  };
}

function edgeKey(edge: WorkflowRunSnapshot["graph"]["edges"][number]): string {
  return [edge.source, edge.sourceHandle ?? "out", edge.target, edge.targetHandle ?? "in"].join("|");
}

export function snapshotDeltaCount(diff: SnapshotDiff): number {
  return diff.addedNodes.length + diff.removedNodes.length + diff.changedNodes.length + diff.addedEdges.length + diff.removedEdges.length;
}
