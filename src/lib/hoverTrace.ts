export interface TraceEdge {
  id: string;
  source: string;
  target: string;
}

export interface StreamHighlight {
  nodeIds: Set<string>;
  edgeIds: Set<string>;
}

/**
 * Delay before hovering a node highlights its connected stream.
 * Long enough that passing the cursor across a busy graph never flickers the canvas.
 */
export const HOVER_HIGHLIGHT_DELAY_MS = 800;

/**
 * Collect the causal stream passing through `originId`: every upstream ancestor
 * feeding into it and every downstream descendant fed by it, plus the connecting edges.
 *
 * Walking upstream and downstream separately (instead of the whole undirected component)
 * keeps multi-stream workflows readable: hovering one branch behind a shared prompt
 * parser highlights that branch and its shared input without lighting up unrelated siblings.
 */
export function connectedStream(originId: string, edges: TraceEdge[]): StreamHighlight {
  const incoming = new Map<string, TraceEdge[]>();
  const outgoing = new Map<string, TraceEdge[]>();
  for (const e of edges) {
    let inList = incoming.get(e.target);
    if (!inList) { inList = []; incoming.set(e.target, inList); }
    inList.push(e);
    let outList = outgoing.get(e.source);
    if (!outList) { outList = []; outgoing.set(e.source, outList); }
    outList.push(e);
  }

  const nodeIds = new Set<string>([originId]);
  const edgeIds = new Set<string>();

  const walk = (adj: Map<string, TraceEdge[]>, nextOf: (e: TraceEdge) => string) => {
    const seen = new Set<string>([originId]);
    const stack = [originId];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const e of adj.get(cur) ?? []) {
        edgeIds.add(e.id);
        const next = nextOf(e);
        nodeIds.add(next);
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
  };

  walk(incoming, (e) => e.source);
  walk(outgoing, (e) => e.target);

  return { nodeIds, edgeIds };
}
