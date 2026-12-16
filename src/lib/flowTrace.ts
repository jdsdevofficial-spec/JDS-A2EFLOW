import type { Edge } from "@xyflow/react";
import type { FlowNode, RuntimeState } from "./types";
import { getDef, normalizeParams, portMin, visiblePorts } from "./registry";
import { outputsOf, textsForEdge } from "./build";
import { viability } from "./dormant";

/**
 * Which connections are actually carrying something.
 *
 * A finished workflow often looks like a hairball: five references feeding six nodes, four of which
 * had no prompt, lines crossing every which way. Most of those lines carried nothing. While the
 * workflow runs — and once it has — the canvas should show the paths that are live and let the rest
 * recede, because "which of these wires is real" is the question after every run.
 *
 * What counts as live is *not* re-decided here. It is the engine's own answer, in this order:
 *
 *   1. A source that errored or was skipped carries nothing. (Skipped is a branch with nothing to run
 *      on — the node never sent a request, so nothing came back along its wires.)
 *   2. A dormant source carries nothing, for the same reason: `viability` says it had an unfed
 *      required port, so it cannot produce.
 *   3. A media edge is live when the source's declared output type is one the target port accepts.
 *      A prompt-only node wired into an image port is a wire with nothing to give.
 *   4. A text edge from a parser is live up to the number of prompts it actually parsed — address 4
 *      of a three-prompt parser is empty, and its wire is not part of the run.
 *   5. Anything else that passes the type test is "live but idle": usable, not yet carrying a result.
 */

function accepts(node: FlowNode, handleId: string | null | undefined): string[] | null {
  if (node.type !== "model") return null;
  const def = getDef(node.data.modelId);
  if (!def) return null;
  const params = normalizeParams(def, node.data.params);
  const port = visiblePorts(def, params).find((p) => p.id === (handleId ?? ""));
  if (!port) return null;
  return (Array.isArray(port.type) ? port.type : [port.type]) as string[];
}

/** A node the run passed over: it errored, or it had nothing to run on. Both carry no output. */
export const say = (r: RuntimeState | undefined): boolean => r?.status === "error" || r?.status === "skipped";

/**
 * Is this edge part of the run?
 *
 * `state` is the view of the graph to judge — nodes, edges and runtime — so the same function serves
 * the canvas and a test without either owning the answers.
 */
export function edgeIsLive(e: Edge, state: { nodes: FlowNode[]; edges: Edge[]; runtime: Record<string, RuntimeState> }): boolean {
  const src = state.nodes.find((n) => n.id === e.source);
  const tgt = state.nodes.find((n) => n.id === e.target);
  if (!src || !tgt) return false;

  // 1–2: a source that did not produce cannot be feeding anything.
  if (say(state.runtime[src.id])) return false;
  const dormant = viability(state.nodes, state.edges, state.runtime).get(src.id);
  if (dormant && !dormant.ok) return false;

  const want = accepts(tgt, e.targetHandle);
  if (!want) return true; // not a typed model port (a preview or a note) — nothing to disprove

  // 4: a parser hands out one prompt per address, and an address past the last prompt is empty.
  if (want.includes("text")) return textsForEdge(src.id, e.sourceHandle).some((t) => t.trim());

  // 3: the source has to declare an output the port can take.
  const out = src.type === "model" ? getDef(src.data.modelId)?.out ?? [] : src.type === "media" ? [src.data.media] : src.type === "character" ? ["image", "text"] : src.type === "prompt" || src.type === "parser" ? ["text"] : [];
  const typed = out.some((o) => want.includes(o));
  if (!typed) return false;

  // A model that has not run yet may still fill this port, so it stays live-but-idle rather than dark.
  if (src.type === "model") {
    const done = state.runtime[src.id]?.results?.filter((r) => r.url) ?? [];
    if (done.length === 0) return true;
    return done.some((r) => want.includes(r.type));
  }
  // A media node with no items is empty regardless of type.
  if (src.type === "media" || src.type === "character") return outputsOf(src.id).some((r) => r.type !== "text" && !!r.url);
  return true;
}

/** The set of live edge ids, computed once per render rather than per edge. */
export function liveEdges(state: { nodes: FlowNode[]; edges: Edge[]; runtime: Record<string, RuntimeState> }): Set<string> {
  const out = new Set<string>();
  for (const e of state.edges) if (edgeIsLive(e, state)) out.add(e.id);
  return out;
}

/**
 * Should the canvas dim the nodes that are not part of the run?
 *
 * Only while there is something to compare against: a run in flight, or results on screen. Before
 * anything has run every node is "idle but usable", and dimming them all would just make the canvas
 * quiet for no reason.
 */
export function hasRun(runtime: Record<string, RuntimeState>): boolean {
  return Object.values(runtime).some((r) =>
    r?.status === "done" || r?.status === "error" || r?.status === "skipped" || r?.status === "processing" || r?.status === "submitting" || r?.status === "queued" || r?.status === "awaitingApproval",
  );
}

/** A node is part of the run when it is running, finished, or was deliberately skipped. */
export function nodeInRun(r: RuntimeState | undefined): boolean {
  return r?.status === "done" || r?.status === "processing" || r?.status === "submitting" || r?.status === "queued" || r?.status === "awaitingApproval" || r?.status === "skipped";
}

/**
 * Whether a model node should recede during/after a run.
 *
 * Skipped branches and nodes outside the run dim so live paths stand out; errored nodes stay at
 * full opacity so their error message and retry controls remain readable and opaque over wires.
 */
export function nodeFaded(r: RuntimeState | undefined, touched: boolean): boolean {
  return r?.status === "skipped" || (r?.status !== "error" && !nodeInRun(r) && !touched);
}

/** Only used to keep the port minimums honest for a caller that needs them; exported for tests. */
export const portMinimum = portMin;
