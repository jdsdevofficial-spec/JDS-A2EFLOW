import type { Edge } from "@xyflow/react";
import type { FlowNode, Media, ModelDef, Params, Port } from "./types";
import { MODELS, defaultParams, getDef, normalizeParams, portMax, visiblePorts } from "./registry";
import { readCachedPrices, type PriceTable } from "./api";
import { estimateFromUsdCatalog, type UsdCatalogEstimate } from "./usdPricing";

export interface EdgeRemapPlan {
  /** Edges preserved on the same handle id. */
  keep: Edge[];
  /** Edges automatically promoted/remapped to a compatible handle id on the target model. */
  remap: { edge: Edge; fromHandle: string; toHandle: string; label: string }[];
  /** Edges that have no compatible handle on the target model. */
  drop: { edge: Edge; fromHandle: string; reason: string }[];
}

export interface SwitchCandidate {
  def: ModelDef;
  group: "direct" | "remap";
  defaultParams: Params;
  edgePlan: EdgeRemapPlan;
  estimate: UsdCatalogEstimate | null;
  deltaUsd: number | null;
}

const SHARED_PARAM_KEYS = ["duration", "video_time", "resolution", "aspect_ratio", "ratio", "prompt", "negative_prompt", "sound", "generate_audio", "auto_add_audio", "fps", "seed", "cfg_scale"];

/** Map common semantic port roles so e.g. `refImages` promotes cleanly to `image` or `firstFrame`. */
const PORT_ALIASES: string[][] = [
  ["prompt", "text", "script"],
  ["image", "firstFrame", "first_frame", "start_frame", "refImages", "ref_images", "images", "image_url", "image_urls"],
  ["lastFrame", "last_frame", "end_frame", "tail_image"],
  ["video", "refVideos", "ref_videos", "source_video", "input_video", "motion_video"],
  ["audio", "refAudios", "ref_audios", "sound", "voice"],
];

function portTypes(p: Port): Media[] {
  return Array.isArray(p.type) ? p.type : [p.type];
}

function sameAliasGroup(a: string, b: string): boolean {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  if (la === lb) return true;
  return PORT_ALIASES.some((g) => g.some((x) => x.toLowerCase() === la) && g.some((x) => x.toLowerCase() === lb));
}

/** Merge shared parameters (duration, resolution, ratio, prompt text, audio flags) onto the target model's defaults. */
export function transferParams(fromDef: ModelDef, fromParams: Params, toDef: ModelDef): Params {
  const next = defaultParams(toDef);
  const src = normalizeParams(fromDef, fromParams);
  const targetFieldKeys = new Set(toDef.fields.map((f) => f.key));
  const targetTextKeys = new Set(toDef.ports.map((p) => p.textKey).filter(Boolean) as string[]);

  for (const key of SHARED_PARAM_KEYS) {
    if (!(key in src)) continue;
    if (targetFieldKeys.has(key) || targetTextKeys.has(key)) {
      next[key] = src[key];
    }
  }
  // Cross-map duration <-> video_time when target uses the other key.
  if ("video_time" in src && !("video_time" in next) && targetFieldKeys.has("duration")) {
    next.duration = src.video_time;
  } else if ("duration" in src && !("duration" in next) && targetFieldKeys.has("video_time")) {
    next.video_time = src.duration;
  }
  // Copy inline prompt text when the prompt port textKey differs.
  const fromPromptKey = fromDef.ports.find((p) => p.id === "prompt" && p.textKey)?.textKey;
  const toPromptKey = toDef.ports.find((p) => p.id === "prompt" && p.textKey)?.textKey;
  if (fromPromptKey && toPromptKey && src[fromPromptKey] && !next[toPromptKey]) {
    next[toPromptKey] = src[fromPromptKey];
  }
  return normalizeParams(toDef, next);
}

/**
 * Compute how incoming edges on `nodeId` would keep, remap, or drop when switching from
 * `fromDef` to `toDef`. Outgoing edges stay untouched when output media types overlap.
 */
export function planEdgeRemap(
  edges: Edge[],
  nodeId: string,
  fromDef: ModelDef,
  fromParams: Params,
  toDef: ModelDef,
  toParams: Params,
): EdgeRemapPlan {
  const incoming = edges.filter((e) => e.target === nodeId);
  const fromPorts = visiblePorts(fromDef, fromParams);
  const toPorts = visiblePorts(toDef, toParams);
  const used = new Map<string, number>();
  const keep: Edge[] = [];
  const remap: EdgeRemapPlan["remap"] = [];
  const drop: EdgeRemapPlan["drop"] = [];

  const canTake = (target: Port, srcPort?: Port): boolean => {
    const cap = portMax(target, toParams);
    if ((used.get(target.id) ?? 0) >= cap) return false;
    if (!srcPort) return true;
    const st = portTypes(srcPort);
    const tt = portTypes(target);
    return st.some((t) => tt.includes(t));
  };

  for (const edge of incoming) {
    const fromHandle = edge.targetHandle ?? "prompt";
    const srcPort = fromPorts.find((p) => p.id === fromHandle);

    // 1. Exact id match with compatible media types.
    const exact = toPorts.find((p) => p.id === fromHandle && canTake(p, srcPort));
    if (exact) {
      used.set(exact.id, (used.get(exact.id) ?? 0) + 1);
      keep.push(edge);
      continue;
    }

    // 2. Semantic alias promotion (e.g. refImages -> image / firstFrame).
    const alias = toPorts.find((p) => sameAliasGroup(fromHandle, p.id) && canTake(p, srcPort));
    if (alias) {
      used.set(alias.id, (used.get(alias.id) ?? 0) + 1);
      remap.push({ edge, fromHandle, toHandle: alias.id, label: alias.label });
      continue;
    }

    // 3. Fallback: first available port accepting the same media type.
    const fallback = toPorts.find((p) => canTake(p, srcPort));
    if (fallback && srcPort) {
      used.set(fallback.id, (used.get(fallback.id) ?? 0) + 1);
      remap.push({ edge, fromHandle, toHandle: fallback.id, label: fallback.label });
      continue;
    }

    drop.push({
      edge,
      fromHandle,
      reason: `No free ${srcPort ? portTypes(srcPort).join("/") : "compatible"} input on ${toDef.name}`,
    });
  }

  return { keep, remap, drop };
}

/**
 * Build a minimal request-shaped body from params alone so synchronous catalog lookups work
 * across model switchers, route optimizers, and template cost badges without firing network calls.
 */
export function synthCatalogBody(def: ModelDef, params: Params): Record<string, any> {
  const p = normalizeParams(def, params);
  const body: Record<string, any> = { ...p };
  // Normalize common field aliases expected by `exactCatalogKey`.
  if (p.model_version !== undefined && body.model === undefined) body.model = String(p.model_version);
  if (p.gmode !== undefined && body.generation_mode === undefined) body.generation_mode = String(p.gmode);
  if (p.duration === undefined && p.video_time !== undefined) body.duration = Number(p.video_time);
  if (body.duration !== undefined) body.duration = Number(body.duration);
  if (p.sound !== undefined) body.sound = Boolean(p.sound);
  if (p.generate_audio !== undefined && body.sound === undefined) body.sound = Boolean(p.generate_audio);
  if (p.auto_add_audio !== undefined && body.audio === undefined) body.audio = Boolean(p.auto_add_audio);
  const gm = String(body.generation_mode ?? body.mode ?? "");
  if (gm === "image-to-video" && !body.image_url && !body.first_frame) body.image_url = "https://placeholder.local/frame.png";
  return body;
}

/**
 * Synchronously compute a live USD catalog estimate from the cached Cheap.dev price table
 * (or an explicit table supplied by tests / MCP / server callers). Never invents fallback prices.
 */
export function estimateModelUsd(def: ModelDef, params: Params, table?: PriceTable | null): UsdCatalogEstimate | null {
  const t = table ?? readCachedPrices();
  if (!t?.usdPrices || !t?.units) return null;
  const body = synthCatalogBody(def, params);
  return estimateFromUsdCatalog(t.usdPrices, t.units, def, body, t.multipliers);
}

/** Return alternative models grouped into direct swaps vs cross-mode remaps, with live USD deltas. */
export function compatibleModels(
  node: FlowNode,
  edges: Edge[],
  currentQuoteUsd?: number | null,
  table?: PriceTable | null,
  catalog: ModelDef[] = MODELS,
): SwitchCandidate[] {
  const fromDef = getDef(node.data.modelId);
  if (!fromDef) return [];
  const fromParams = normalizeParams(fromDef, node.data.params);
  const baseline = currentQuoteUsd ?? estimateModelUsd(fromDef, fromParams, table)?.totalUsd ?? null;

  const out: SwitchCandidate[] = [];
  for (const def of catalog) {
    if (def.id === fromDef.id || def.kind !== fromDef.kind) continue;
    const nextParams = transferParams(fromDef, fromParams, def);
    const edgePlan = planEdgeRemap(edges, node.id, fromDef, fromParams, def, nextParams);
    const group: "direct" | "remap" = edgePlan.remap.length === 0 && edgePlan.drop.length === 0 ? "direct" : "remap";
    const estimate = estimateModelUsd(def, nextParams, table);
    const deltaUsd = baseline != null && estimate != null ? Number((estimate.totalUsd - baseline).toFixed(4)) : null;
    out.push({ def, group, defaultParams: nextParams, edgePlan, estimate, deltaUsd });
  }

  return out.sort((a, b) => {
    if (a.group !== b.group) return a.group === "direct" ? -1 : 1;
    const au = a.estimate?.totalUsd ?? Infinity;
    const bu = b.estimate?.totalUsd ?? Infinity;
    if (au !== bu) return au - bu;
    return a.def.name.localeCompare(b.def.name);
  });
}
