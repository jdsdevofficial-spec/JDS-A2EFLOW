import { useStore } from "./store";
import { getDef, normalizeParams, portMin, visiblePorts } from "./registry";
import { outputsOf, textsForEdge } from "./build";

/**
 * Which model nodes are *dormant* — able to be wired, but with nothing to run on.
 *
 * The motivating shape: five text→image nodes wired to a parser holding three prompts. Three get a
 * prompt and produce an image; two get nothing. Downstream, a video node wired to all five was
 * "supplied with all the five" — but only three can ever hand it a frame.
 *
 * Before this, the two empty branches *ran anyway* and failed, and the video node then failed with
 * "an upstream node failed". Three failures, one because of nothing at all. The parser already solves
 * this for its own outputs by never running out of prompts; this does the same for the graph: a
 * branch with nothing to work on is dropped from the flow rather than run and failed.
 *
 * Two rules, and they are deliberately the same rule as `needsUpstream`:
 *
 *   1. Only *required* ports decide viability. An optional box left empty is a choice, not an error.
 *   2. A port is fed by what can actually arrive — real text in a prompt node, real URLs in a media
 *      node, and an upstream model's *declared* output when that upstream is itself viable. A dormant
 *      upstream contributes nothing, which is what makes the judgement transitive: two empty
 *      text→image nodes drag nothing downstream, so the video node simply sees three frames.
 *
 * Nothing here calls the API or reads a price: it is a projection of the graph as configured.
 */
export interface Viability {
  /** False when a required port has nothing behind it. */
  ok: boolean;
  /** Which required port, in the user's words. Undefined when ok. */
  reason?: string;
}

const st = () => useStore.getState();

/**
 * Viability for every model node, in one memoised pass.
 *
 * Returns a Map so callers can ask about a node and the nodes it depends on without recomputing, and
 * so a whole workflow can be judged once per run rather than per node.
 */
export function viability(nodes = st().nodes, edges = st().edges, runtime = st().runtime): Map<string, Viability> {
  const out = new Map<string, Viability>();
  const modelNodes = nodes.filter((n) => n.type === "model");

  // Guards against a cycle in a hand-wired graph: a node cannot be its own input, and treating the
  // in-progress node as viable keeps the walk finite. The build itself rejects real cycles.
  const inProgress = new Set<string>();

  const judge = (id: string): Viability => {
    const seen = out.get(id);
    if (seen) return seen;
    const node = nodes.find((n) => n.id === id);
    if (!node || node.type !== "model") return { ok: true };
    if (inProgress.has(id)) return { ok: true };
    inProgress.add(id);

    const def = getDef(node.data.modelId);
    if (!def) {
      // A node with no model is not dormant — it is broken, and `exec` fails it by name.
      const v = { ok: true };
      inProgress.delete(id);
      out.set(id, v);
      return v;
    }

    const params = normalizeParams(def, node.data.params);
    const verdict = ((): Viability => {
      for (const port of visiblePorts(def, params)) {
        const lo = portMin(port, params);
        if (lo <= 0) continue;
        const want = (Array.isArray(port.type) ? port.type : [port.type]) as string[];
        const mine = edges.filter((e) => e.target === id && e.targetHandle === port.id);

        // A prompt can also be typed into the node itself (every text port has a textKey field).
        let arrives = port.textKey ? String(params[port.textKey] ?? "").trim().length > 0 : false;

        for (const e of mine) {
          const src = nodes.find((n) => n.id === e.source);
          if (!src) continue;
          if (want.includes("text")) {
            // Prompt nodes and parsers hand over real text, so this is the honest count: a prompt
            // node with an empty body delivers nothing to whoever is wired eighth.
            if (textsForEdge(e.source, e.sourceHandle).some((t) => t.trim())) arrives = true;
            continue;
          }
          if (src.type === "model") {
            const rt = runtime[e.source];
            const have = (rt?.results ?? []).filter((r) => want.includes(r.type) && !!r.url);
            if (have.length) { arrives = true; continue; }
            // No result yet: count on it only if that branch can produce at all.
            if (judge(e.source).ok) arrives = true;
            continue;
          }
          // Media nodes hold URLs; previews pass through whatever is behind them.
          const urls = outputsOf(e.source).filter((r) => r.url);
          if (src.type === "preview") {
            const behind = edges.filter((x) => x.target === src.id);
            if (behind.some((x) => (nodes.find((n) => n.id === x.source)?.type === "model" ? judge(x.source).ok : true))) arrives = true;
          }
          if (urls.length) arrives = true;
        }

        if (!arrives) {
          inProgress.delete(id);
          out.set(id, { ok: false, reason: `${port.label} is required but nothing reaches it` });
          return { ok: false, reason: `${port.label} is required but nothing reaches it` };
        }
      }
      return { ok: true };
    })();

    inProgress.delete(id);
    out.set(id, verdict);
    return verdict;
  };

  modelNodes.forEach((n) => judge(n.id));
  return out;
}

/** Is this one node dormant, and why? */
export function dormantReason(id: string): string | undefined {
  const v = viability().get(id);
  return v && !v.ok ? v.reason : undefined;
}

/**
 * Which nodes should be dropped from a request built for `id`.
 *
 * Used by the request builder so a URL is never pulled from a branch that produced nothing — the
 * "disconnect the dead flow" half of the rule. Without it, skipping the empty branches at run time
 * would still leave their connections in the body.
 */
export function deadSources(id: string): Set<string> {
  const v = viability();
  const dead = new Set<string>();
  for (const [nodeId, verdict] of v) if (!verdict.ok && nodeId !== id) dead.add(nodeId);
  return dead;
}
