import type { Edge } from "@xyflow/react";
import type { FlowNode } from "./types";
import { parsePrompts } from "./prompts";

export interface ParserBatchExpansion {
  nodes: FlowNode[];
  edges: Edge[];
  itemIds: string[];
  skippedOutgoing: number;
  error?: string;
}

/**
 * Turn one model wired to a Prompt Parser into one model item per parsed prompt. Cloned nodes keep
 * identical model parameters and non-text inputs; parser outputs are addressed explicitly by out-N.
 * Outgoing fan-in edges are copied only while their destination port has room.
 */
export function expandModelForParser(
  nodes: FlowNode[],
  edges: Edge[],
  modelId: string,
  makeId: () => string,
  canAddEdge: (nodes: FlowNode[], edges: Edge[], edge: Edge) => boolean,
): ParserBatchExpansion {
  const target = nodes.find((node) => node.id === modelId);
  if (!target || target.type !== "model") return { nodes, edges, itemIds: [], skippedOutgoing: 0, error: "Choose a model node to expand." };
  const parserEdges = edges.filter((edge) => edge.target === modelId && nodes.find((node) => node.id === edge.source)?.type === "parser");
  const parserIds = [...new Set(parserEdges.map((edge) => edge.source))];
  if (!parserEdges.length) return { nodes, edges, itemIds: [], skippedOutgoing: 0, error: "Connect a Prompt Parser to this model first." };
  if (parserIds.length !== 1) return { nodes, edges, itemIds: [], skippedOutgoing: 0, error: "For-each expansion needs exactly one connected Prompt Parser." };
  const parser = nodes.find((node) => node.id === parserIds[0])!;
  const prompts = parsePrompts(String(parser.data.text ?? ""), parser.data.parse ?? {}).prompts;
  if (!prompts.length) return { nodes, edges, itemIds: [], skippedOutgoing: 0, error: "The connected Prompt Parser has no parsed items." };
  if (prompts.length > 50) return { nodes, edges, itemIds: [], skippedOutgoing: 0, error: "For safety, one expansion is limited to 50 prompt items." };

  const itemIds = prompts.map((_, index) => index === 0 ? modelId : makeId());
  const title = String(target.data.title ?? "").trim() || String(target.data.modelId ?? "Model");
  const copies = itemIds.map((id, index) => ({
    ...target,
    id,
    position: { x: target.position.x + index * ((target.width ?? 300) + 36), y: target.position.y },
    selected: true,
    data: { ...target.data, title: `${title} · item ${index + 1}` },
  }));
  const nextNodes = nodes
    .map((node) => node.id === modelId ? { ...node, ...copies[0] } : { ...node, selected: false })
    .concat(copies.slice(1));

  const incoming = edges.filter((edge) => edge.target === modelId);
  const outgoing = edges.filter((edge) => edge.source === modelId);
  const kept = edges.filter((edge) => edge.target !== modelId && edge.source !== modelId);
  const nextEdges: Edge[] = [...kept];
  for (const [index, itemId] of itemIds.entries()) {
    for (const edge of incoming) {
      const parserSource = parserIds.includes(edge.source);
      nextEdges.push({
        ...edge,
        id: index === 0 ? edge.id : `e-${makeId()}`,
        target: itemId,
        ...(parserSource ? { sourceHandle: `out-${index}` } : {}),
        selected: false,
      });
    }
  }
  let skippedOutgoing = 0;
  for (const [index, itemId] of itemIds.entries()) {
    for (const edge of outgoing) {
      if (index === 0) {
        nextEdges.push(edge);
        continue;
      }
      const candidate = { ...edge, id: `e-${makeId()}`, source: itemId, selected: false };
      if (!canAddEdge(nextNodes, nextEdges, candidate)) {
        skippedOutgoing++;
        continue;
      }
      nextEdges.push(candidate);
    }
  }
  return { nodes: nextNodes, edges: nextEdges, itemIds, skippedOutgoing };
}
