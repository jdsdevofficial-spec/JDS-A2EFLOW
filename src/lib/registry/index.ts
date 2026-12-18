import type { Field, ModelDef, Params, Port } from "../types";
import { rv } from "./helpers";
import { VIDEO_MODELS } from "./video";
import { IMAGE_MODELS } from "./image";
import { AUDIO_MODELS, TOOL_MODELS } from "./audio-tools";
import { describeGate, gateModels } from "../safety";

const RAW_MODELS: ModelDef[] = [...VIDEO_MODELS, ...IMAGE_MODELS, ...AUDIO_MODELS, ...TOOL_MODELS];

const ALL_MODELS: ModelDef[] = RAW_MODELS;

/**
 * Likeness-swap surface — owner override 2026-12-16 of the 2026-12-05 Paddle AUP removal.
 *
 * Paddle's website review rejected the product for "allowing face-swapping" and "allowing the
 * generation of images, videos or audio impersonating celebrities or other real people", which
 * deleted the four likeness nodes (face / head / actor swap, virtual try-on) from the registry.
 * The owner has since restored **actor swap and head swap** to the product surface — palette,
 * quotes, templates and request building all read this list, and `getDef` resolves from it.
 * Face swap and virtual try-on remain deleted.
 *
 * The sale's gated deliverable keeps its guarantee — the bundle a payment processor reviews names
 * none of the four — via `NEXT_PUBLIC_SAFE_GATE=1` plus the source-scanning loader, which throws
 * if any likeness id appears in the registry source (see src/lib/safety.ts and
 * scripts/safe-gate-loader.cjs); the block list folds to `[]` there, which is why `gateModels`
 * below is unconditional but not redundant.
 */
export const MODELS: ModelDef[] = gateModels(ALL_MODELS);

/** What the gate removed and stripped — kept as an audit value for build output. */
export const safeGateSummary = describeGate(ALL_MODELS);
const byId = new Map(MODELS.map((m) => [m.id, m]));
export const getDef = (id?: string) => (id ? byId.get(id) : undefined);

/**
 * How many distinct models one node can run. What counts is the Model / Version / Tier / Engine
 * selector: its value is the model identifier sent through the compatible API, so every option is
 * one model variant — A2E v1 / v2 / v2 Flash is three, Seedance 2.0 standard / fast / mini is three.
 * Modes, quality, resolution and duration are parameters of the same model, not models.
 */
export function variantCount(def: ModelDef): number {
  let n = 1;
  for (const f of def.fields) {
    const label = String((f as { label?: string }).label ?? "").toLowerCase();
    if (label !== "model" && label !== "version" && label !== "tier" && label !== "engine") continue;
    // Dynamic options depend on params; one resolved shape is enough to count.
    let opts: unknown;
    try {
      opts = typeof f.options === "function" ? (f.options as (p: Params) => unknown)({}) : f.options;
    } catch {
      continue;
    }
    const len = Array.isArray(opts) ? opts.length : 0;
    if (len > n) n = len;
  }
  return n;
}

/** Per-kind model counts, variants counted individually — what the landing claims. */
export function modelCounts(): { video: number; image: number; audio: number; tool: number; total: number } {
  const out = { video: 0, image: 0, audio: 0, tool: 0, total: 0 };
  for (const d of MODELS) {
    const n = variantCount(d);
    if (d.kind in out) (out as Record<string, number>)[d.kind] += n;
    out.total += n;
  }
  return out;
}

export function defaultParams(def: ModelDef): Params {
  const p: Params = {};
  for (const f of def.fields) p[f.key] = f.def !== undefined ? structuredClone(f.def) : f.type === "toggle" ? false : "";
  for (const port of def.ports) if (port.textKey && !(port.textKey in p)) p[port.textKey] = "";
  return p;
}

/** Clamp / repair values that fell out of range after another param changed. */
export function normalizeParams(def: ModelDef, params: Params): Params {
  const p: Params = { ...defaultParams(def), ...params };
  for (const f of def.fields) {
    if (f.type === "select") {
      const opts = rv(f.options, p) ?? [];
      if (opts.length && !opts.some((x) => x.value === String(p[f.key]))) p[f.key] = opts[0].value;
    } else if (f.type === "slider") {
      const lo = rv(f.min, p) ?? 0, hi = rv(f.max, p) ?? 100;
      const n = Number(p[f.key]);
      p[f.key] = Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : f.def;
    }
  }
  return p;
}

export const visibleFields = (def: ModelDef, p: Params): Field[] => def.fields.filter((f) => !f.show || f.show(p));
export const visiblePorts = (def: ModelDef, p: Params): Port[] => def.ports.filter((x) => !x.show || x.show(p));
export const portMax = (port: Port, p: Params) => rv(port.max, p) ?? 99;
export const portMin = (port: Port, p: Params) => rv(port.min, p) ?? 0;

export const GROUPS: { kind: ModelDef["kind"]; label: string }[] = [
  { kind: "video", label: "Video models" },
  { kind: "image", label: "Image models" },
  { kind: "audio", label: "Audio models" },
  { kind: "tool", label: "Tools" },
];
