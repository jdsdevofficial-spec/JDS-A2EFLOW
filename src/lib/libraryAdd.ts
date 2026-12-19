import { makeNode } from "./store";
import type { FlowNode, Media } from "./types";

/**
 * Building a node the way the library adds it — sidebar click, quick-add,
 * palette drop. One rule lives here rather than at each call site: **a model
 * node lands compact**. Its strip already carries what a fresh node is judged
 * by (model, ports, status, cost, run), its settings open in the side
 * inspector (or one expand away), and a canvas where every added model
 * arrives fully expanded is the density the review called out.
 *
 * Template graphs and guided flows build through `makeNode` directly and stay
 * expanded — they are the read-me, not the workbench.
 */
export function buildLibraryNode(
  spec: { type: string; modelId?: string; media?: string },
  pos: { x: number; y: number },
  width: number,
): FlowNode {
  const node = makeNode(spec.type, pos, {
    modelId: spec.modelId,
    media: spec.media as Media | undefined,
    width,
  });
  if (spec.type === "model") node.data = { ...node.data, collapsed: true };
  return node;
}
