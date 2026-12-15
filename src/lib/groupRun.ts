import type { FlowNode } from "./types";
import { groupsOf, membership, type GroupInfo } from "./edgeGroups";

/**
 * Which nodes a run covers.
 *
 * Asked for as "run node group 1 only, group 1 and 2, run the whole workflow". A group is a frame
 * node — that is what "grouped" already means on this canvas, and the frames in the screenshot are
 * what the question is about ("SHOT BREAKDOWN", "characters", "videos").
 *
 * Three scopes, because those are the three questions people actually ask:
 *
 *   everything   the whole canvas — today's "Run workflow"
 *   group        one group (or several, with shift-click) and whatever it needs upstream
 *   downstream   a group and everything it feeds — the second half of a flow, without re-running
 *                the part you are happy with
 *
 * Upstream is always included when it is needed, and that is not a convenience: a node whose input
 * is not there cannot be priced, cannot be built and cannot be sent. `exec` already re-uses an
 * upstream that has a finished result rather than re-billing it, so including it costs nothing when
 * it has already run and is the only way to run the group at all when it has not.
 *
 * Nodes outside the scope are reported, not silently ignored: `removed` is what the confirmation
 * names before a credit is spent.
 */

export type Scope = "everything" | "group" | "downstream";

export interface GroupRun {
  /** Model nodes this run will cover, in canvas order. */
  ids: string[];
  /** Model nodes the scope leaves out — reported so "why didn't that run?" has an answer. */
  removed: string[];
  /** The groups the scope started from, in frame order. */
  groups: GroupInfo[];
  /** Whether anything upstream had to be pulled in. */
  addedUpstream: string[];
  /**
   * Nodes the scope covers that **cannot run** — a required port with nothing behind it.
   *
   * Reported here rather than discovered on the press. `exec` already refuses these (a branch with no
   * prompt is skipped, not run and failed), which means a menu promising "10 nodes" over a plan where
   * 3 have no reference is wrong twice: it overstates the work and it overstates the price, then
   * produces three quiet skips. Naming them before the press is the same rule as the estimate.
   */
  blocked: { id: string; reason: string }[];
}

/** Every group on the canvas, in the same order the canvas colours them. */
export function canvasGroups(nodes: FlowNode[]): GroupInfo[] {
  return groupsOf(nodes.filter((n) => n.type === "frame") as any);
}

/** Model nodes in a group, by frame membership — the same test that decides edge colours. */
export function groupModels(nodes: FlowNode[], frameIds: string[]): string[] {
  const frames = nodes.filter((n) => n.type === "frame" && frameIds.includes(n.id)) as any[];
  if (!frames.length) return [];
  const member = membership(nodes as any, frames);
  return nodes
    .filter((n) => n.type === "model" && member.has(n.id) && frames.some((f) => f.id === member.get(n.id)!.id))
    .map((n) => n.id);
}

/**
 * Nodes that already hold a finished result — what a scoped run will reuse rather than re-bill.
 *
 * Exported because the scope menu has to be honest about it *before* the press. A scope that covers
 * ten nodes and reuses five of them is a five-node run; showing "10 nodes" next to a cost that only
 * five of them justify is the kind of number that makes people stop trusting the estimate.
 */
export function finishedOf(ids: string[], done: (id: string) => boolean): { willRun: string[]; reuse: string[] } {
  const willRun: string[] = [];
  const reuse: string[] = [];
  for (const id of ids) (done(id) ? reuse : willRun).push(id);
  return { willRun, reuse };
}

/** Model nodes reachable upstream from a set — the inputs a node cannot run without. */
function upstreamOf(nodes: FlowNode[], edges: { source: string; target: string }[], from: string[]): string[] {
  const targets = new Map<string, string[]>();
  for (const e of edges) targets.set(e.target, [...(targets.get(e.target) ?? []), e.source]);
  const seen = new Set<string>();
  const stack = [...from];
  while (stack.length) {
    const id = stack.pop()!;
    for (const src of targets.get(id) ?? []) {
      if (seen.has(src)) continue;
      seen.add(src);
      stack.push(src);
    }
  }
  const models = new Set(nodes.filter((n) => n.type === "model").map((n) => n.id));
  return [...seen].filter((id) => models.has(id));
}

/** Model nodes reachable downstream from a set. */
function downstreamOf(nodes: FlowNode[], edges: { source: string; target: string }[], from: string[]): string[] {
  const sources = new Map<string, string[]>();
  for (const e of edges) sources.set(e.source, [...(sources.get(e.source) ?? []), e.target]);
  const seen = new Set<string>();
  const stack = [...from];
  while (stack.length) {
    const id = stack.pop()!;
    for (const t of sources.get(id) ?? []) {
      if (seen.has(t)) continue;
      seen.add(t);
      stack.push(t);
    }
  }
  const models = new Set(nodes.filter((n) => n.type === "model").map((n) => n.id));
  return [...seen].filter((id) => models.has(id));
}

/**
 * Work out what a scope covers.
 *
 * `selectedGroups` are frame ids. With none chosen, `group` and `downstream` fall back to every group
 * on the canvas — the same as `everything` for the covered set, but reported honestly rather than
 * pretending a choice was made.
 */
export function planRun(
  nodes: FlowNode[],
  edges: { source: string; target: string }[],
  scope: Scope,
  selectedGroups: string[] = [],
  viable?: (id: string) => { ok: boolean; reason?: string },
): GroupRun {
  const models = nodes.filter((n) => n.type === "model").map((n) => n.id);
  const groups = canvasGroups(nodes);
  const blockedFor = (ids: string[]) =>
    viable
      ? ids.map((id) => ({ id, v: viable(id) })).filter((x) => !x.v.ok).map((x) => ({ id: x.id, reason: x.v.reason ?? "nothing reaches a required input" }))
      : [];
  if (scope === "everything" || !groups.length) {
    return { ids: models, removed: [], groups, addedUpstream: [], blocked: blockedFor(models) };
  }

  const chosen = selectedGroups.filter((id) => groups.some((g) => g.id === id));
  const frames = chosen.length ? chosen : groups.map((g) => g.id);
  const inGroups = groupModels(nodes, frames);
  // A group with no model nodes in it has nothing to run; saying so is better than an empty run.
  const upstream = scope === "downstream" ? [] : upstreamOf(nodes, edges, inGroups);
  const downstream = scope === "downstream" ? downstreamOf(nodes, edges, inGroups) : [];
  const covered = new Set([...inGroups, ...upstream, ...downstream]);
  // Canvas order, so a run reads the way the workflow does.
  const ids = models.filter((id) => covered.has(id));
  return {
    ids,
    removed: models.filter((id) => !covered.has(id)),
    groups: groups.filter((g) => frames.includes(g.id)),
    addedUpstream: upstream.filter((id) => !inGroups.includes(id)),
    blocked: blockedFor(ids),
  };
}

/**
 * What a group run would cost.
 *
 * Reuses the quotes the canvas already has — no request, no key needed — and returns `undefined` for
 * the total when any covered node has no quote. A partial number would be the same lie as an
 * invented price: "≈ $120" against a scope where three nodes are unpriced reads as "this run
 * costs 120".
 */
export function scopeEstimate(
  ids: string[],
  quoteOf: (id: string) => number | null | undefined,
): { total: number | undefined; priced: number; unpriced: number } {
  let total = 0;
  let priced = 0;
  let unpriced = 0;
  for (const id of ids) {
    const q = quoteOf(id);
    if (typeof q === "number" && Number.isFinite(q)) {
      total += q;
      priced++;
    } else unpriced++;
  }
  return { total: unpriced ? undefined : total, priced, unpriced };
}
