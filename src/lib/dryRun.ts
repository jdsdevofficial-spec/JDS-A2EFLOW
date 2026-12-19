import type { FlowNode, RuntimeState } from "./types";
import { getDef } from "./registry";
import { nodeLabel } from "./store";
import type { Viability } from "./dormant";

export interface DryRunStep {
  index: number;
  id: string;
  label: string;
  model: string;
  state: "ready" | "reuse" | "blocked";
  reason?: string;
  dependencies: string[];
  quote?: number;
  /** For a step that will run: brand-new work, or a retry of a failed/interrupted attempt. */
  prior?: "new" | "retry";
  /** A kept result whose upstream is about to re-run — correct now, stale after this run. */
  staleUpstream?: boolean;
}

export interface DryRunPlan {
  steps: DryRunStep[];
  ready: number;
  reuse: number;
  blocked: number;
  estimatedCost?: number;
  unpriced: number;
  cycle: boolean;
}

/** Model ancestors reached through any number of non-model utility nodes. */
function modelDependencies(id: string, nodes: FlowNode[], edges: { source: string; target: string }[]): string[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const found = new Set<string>();
  const seen = new Set<string>();
  const visit = (target: string) => {
    for (const edge of edges) {
      if (edge.target !== target || seen.has(edge.source)) continue;
      seen.add(edge.source);
      const source = byId.get(edge.source);
      if (!source) continue;
      if (source.type === "model") found.add(source.id);
      else visit(source.id);
    }
  };
  visit(id);
  return [...found];
}

/**
 * A read-only, graph-level execution projection. It performs no API calls and never modifies runtime
 * state; the rows use the same viability and completed-result rules as the executor.
 */
export function createDryRunPlan(
  nodes: FlowNode[],
  edges: { source: string; target: string }[],
  runtime: Record<string, RuntimeState>,
  viability: (id: string) => Viability = () => ({ ok: true }),
): DryRunPlan {
  const models = nodes.filter((node) => node.type === "model");
  const canvasIndex = new Map(models.map((node, index) => [node.id, index]));
  const deps = new Map(models.map((node) => [node.id, modelDependencies(node.id, nodes, edges)]));
  const remaining = new Set(models.map((node) => node.id));
  const sorted: string[] = [];
  let cycle = false;

  // Stable Kahn ordering: upstream models precede consumers, with canvas order as the tie-breaker.
  while (remaining.size) {
    const ready = [...remaining]
      .filter((id) => (deps.get(id) ?? []).every((dep) => !remaining.has(dep)))
      .sort((a, b) => (canvasIndex.get(a) ?? 0) - (canvasIndex.get(b) ?? 0));
    if (!ready.length) {
      cycle = true;
      sorted.push(...[...remaining].sort((a, b) => (canvasIndex.get(a) ?? 0) - (canvasIndex.get(b) ?? 0)));
      break;
    }
    for (const id of ready) {
      sorted.push(id);
      remaining.delete(id);
    }
  }

  let readyCount = 0;
  let reuseCount = 0;
  let blockedCount = 0;
  let unpriced = 0;
  let estimatedCost = 0;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  // The set of steps this run will actually send — computed up front so a kept
  // result can tell whether its upstream is about to change underneath it.
  const readyIds = new Set(
    sorted.filter((id) => {
      const current = runtime[id];
      const done = current?.status === "done" && !!current.results?.length;
      return viability(id).ok && !done;
    }),
  );
  const steps = sorted.map((id, i): DryRunStep => {
    const node = byId.get(id)!;
    const def = getDef(node.data.modelId);
    const current = runtime[id];
    const verdict = viability(id);
    const done = current?.status === "done" && !!current.results?.length;
    const state = !verdict.ok ? "blocked" : done ? "reuse" : "ready";
    if (state === "blocked") blockedCount++;
    else if (state === "reuse") reuseCount++;
    else readyCount++;
    const quote = current?.quote;
    if (state === "ready") {
      if (typeof quote === "number" && Number.isFinite(quote)) estimatedCost += quote;
      else unpriced++;
    }
    const dependencies = (deps.get(id) ?? []).filter((dep) => byId.has(dep));
    return {
      index: i + 1,
      id,
      label: node.data.title || nodeLabel(node),
      model: def?.name ?? node.data.modelId ?? "Unavailable model",
      state,
      reason: verdict.reason,
      dependencies,
      quote: typeof quote === "number" && Number.isFinite(quote) ? quote : undefined,
      ...(state === "ready"
        ? { prior: (current?.status === "error" || current?.interruptedAt ? "retry" : "new") as "new" | "retry" }
        : {}),
      ...(state === "reuse" && dependencies.some((dep) => readyIds.has(dep))
        ? { staleUpstream: true }
        : {}),
    };
  });
  return {
    steps,
    ready: readyCount,
    reuse: reuseCount,
    blocked: blockedCount,
    estimatedCost: unpriced ? undefined : estimatedCost,
    unpriced,
    cycle,
  };
}
