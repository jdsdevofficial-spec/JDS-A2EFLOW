import type { Edge } from "@xyflow/react";
import type { FlowNode, RuntimeState } from "./types";
import { getDef, normalizeParams } from "./registry";
import { readCachedPrices, type PriceTable } from "./api";
import { compatibleModels, estimateModelUsd, type EdgeRemapPlan } from "./modelSwitch";
import { membersOfFrame } from "./layout";

export type RouteProfile = "budget" | "balanced" | "hero";

export interface RouteChange {
  nodeId: string;
  nodeTitle: string;
  fromModelId: string;
  fromModelName: string;
  toModelId: string;
  toModelName: string;
  beforeUsd: number | null;
  afterUsd: number | null;
  deltaUsd: number | null;
  edgePlan: EdgeRemapPlan;
  nextParams: Record<string, any>;
  reason: string;
}

export interface RoutePlan {
  profile: RouteProfile;
  targetCount: number;
  pricedBeforeCount: number;
  beforeUsd: number;
  afterUsd: number;
  savingsUsd: number;
  savingsPct: number;
  maxBudgetUsd?: number;
  withinBudget: boolean;
  changes: RouteChange[];
}

const HERO_ORDER = ["seedance-2.5", "kling-3.0", "wan-3.0", "happyhorse", "happywan", "seedance-2.0", "nano-banana", "gpt-image"];

function heroScore(modelId: string): number {
  const idx = HERO_ORDER.findIndex((id) => modelId.includes(id));
  return idx === -1 ? 999 : idx;
}

export function optimizeRoutes(
  nodes: FlowNode[],
  edges: Edge[],
  runtime: Record<string, RuntimeState>,
  profile: RouteProfile,
  opts: { scope?: "all" | "selection" | "frame"; frameId?: string; maxBudgetUsd?: number; table?: PriceTable | null } = {},
): RoutePlan {
  const table = opts.table ?? readCachedPrices();
  let scopeNodes: FlowNode[];
  if (opts.scope === "frame" && opts.frameId) {
    const frame = nodes.find((n) => n.id === opts.frameId && n.type === "frame");
    scopeNodes = frame ? membersOfFrame(nodes, frame) : [];
  } else if (opts.scope === "selection") {
    scopeNodes = nodes.filter((n) => n.selected && n.type === "model");
  } else {
    scopeNodes = nodes.filter((n) => n.type === "model");
  }

  const targets = scopeNodes.filter((n) => n.type === "model" && (getDef(n.data.modelId)?.kind === "video" || getDef(n.data.modelId)?.kind === "image"));
  let beforeUsd = 0;
  let afterUsd = 0;
  let pricedBeforeCount = 0;
  const changes: RouteChange[] = [];

  for (const node of targets) {
    const fromDef = getDef(node.data.modelId);
    if (!fromDef) continue;
    const fromParams = normalizeParams(fromDef, node.data.params);
    const liveBefore = runtime[node.id]?.quote ?? estimateModelUsd(fromDef, fromParams, table)?.totalUsd ?? null;
    if (liveBefore != null) {
      beforeUsd += liveBefore;
      pricedBeforeCount++;
    }

    const candidates = compatibleModels(node, edges, liveBefore, table).filter((c) => c.edgePlan.drop.length === 0 && c.estimate != null);
    if (!candidates.length) {
      if (liveBefore != null) afterUsd += liveBefore;
      continue;
    }

    // For balanced profile, keep hero/multi-ref nodes (3+ incoming wires) untouched, optimize lighter draft shots.
    const incomingCount = edges.filter((e) => e.target === node.id).length;
    if (profile === "balanced" && (incomingCount >= 3 || node.data.role === "hero")) {
      if (liveBefore != null) afterUsd += liveBefore;
      continue;
    }

    let pick = null as typeof candidates[number] | null;
    if (profile === "budget" || profile === "balanced") {
      pick = candidates.reduce((best, cur) => (cur.estimate!.totalUsd < best.estimate!.totalUsd ? cur : best), candidates[0]);
      if (liveBefore != null && pick.estimate!.totalUsd >= liveBefore) pick = null;
    } else {
      const ranked = [...candidates].sort((a, b) => heroScore(a.def.id) - heroScore(b.def.id));
      const top = ranked[0];
      if (top && heroScore(top.def.id) < heroScore(fromDef.id)) pick = top;
    }

    if (!pick) {
      if (liveBefore != null) afterUsd += liveBefore;
      continue;
    }

    const nextUsd = pick.estimate!.totalUsd;
    afterUsd += nextUsd;
    changes.push({
      nodeId: node.id,
      nodeTitle: String(node.data.title || fromDef.name),
      fromModelId: fromDef.id,
      fromModelName: fromDef.name,
      toModelId: pick.def.id,
      toModelName: pick.def.name,
      beforeUsd: liveBefore,
      afterUsd: nextUsd,
      deltaUsd: liveBefore != null ? Number((nextUsd - liveBefore).toFixed(4)) : null,
      edgePlan: pick.edgePlan,
      nextParams: pick.defaultParams,
      reason: profile === "hero"
        ? `Upgrade to flagship ${pick.def.name} with zero dropped wires`
        : `Lowest live-priced ${fromDef.kind} route with zero dropped wires`,
    });
  }

  beforeUsd = Number(beforeUsd.toFixed(4));
  afterUsd = Number(afterUsd.toFixed(4));
  const savingsUsd = Number((beforeUsd - afterUsd).toFixed(4));
  const savingsPct = beforeUsd > 0 ? Math.round((savingsUsd / beforeUsd) * 100) : 0;
  const maxBudgetUsd = opts.maxBudgetUsd && opts.maxBudgetUsd > 0 ? opts.maxBudgetUsd : undefined;

  return {
    profile,
    targetCount: targets.length,
    pricedBeforeCount,
    beforeUsd,
    afterUsd,
    savingsUsd,
    savingsPct,
    maxBudgetUsd,
    withinBudget: maxBudgetUsd == null || afterUsd <= maxBudgetUsd,
    changes,
  };
}
