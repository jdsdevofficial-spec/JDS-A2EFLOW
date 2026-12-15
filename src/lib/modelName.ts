/**
 * The exact model behind a node's output.
 *
 * A node's registry entry is a *family* — "Nano Banana" covers five models, "GPT Image" covers
 * seven, "A2E Image" covers four variants. Labelling a result "GPT Image" when it was
 * `gpt-image-2.6-flare` throws away the one fact a user needs when two outputs of the same family
 * sit next to each other and look different.
 *
 * The family entry keeps the tier in its `model`, `model_version` or `model_type` parameter (the
 * field labelled "Model" in the node). This module reads that parameter and resolves it to the
 * option's own label — `"Nano Banana Pro"`, not `"nano-banana-pro"` and not `"Nano Banana"` —
 * falling back to the value when a label isn't declared.
 */

type AnyDef = {
  name: string;
  fields?: { key: string; label?: string; type?: string; options?: unknown }[];
} | undefined;

/** Parameter keys that select the concrete model inside a family, in priority order. */
export const MODEL_PARAM_KEYS = ["model", "model_version", "model_type"] as const;

/** The first field that selects the model tier — identified by key, not by its label text. */
function modelField(def: AnyDef) {
  if (!def?.fields) return undefined;
  for (const key of MODEL_PARAM_KEYS) {
    const f = def.fields.find((x) => x.key === key);
    if (f && f.type === "select") return f;
  }
  // No tier parameter: a single-model family. Nothing to resolve.
  return undefined;
}

function optionLabel(field: { options?: unknown }, value: string): string | undefined {
  const opts = typeof field.options === "function" ? undefined : field.options;
  if (!Array.isArray(opts)) return undefined; // dynamic options: the value is the only truth we have
  const hit = opts.find((o: any) => String(o?.value) === value);
  return hit?.label ? String(hit.label) : undefined;
}

/**
 * "GPT Image · gpt-image-2.6-flare" — the family, then the exact tier.
 *
 * Returns just the family name for a single-model family, so the label stays short when there is
 * nothing extra to say. Cached per (def, param) pair because this runs in render paths.
 */
const cache = new WeakMap<object, Map<string, string>>();

export function exactModelName(def: AnyDef, params: Record<string, unknown> = {}): string {
  if (!def) return "Unknown model";
  const field = modelField(def);
  if (!field) return def.name;

  const key = MODEL_PARAM_KEYS.find((k) => params[k] !== undefined && params[k] !== null && params[k] !== "");
  if (!key) return def.name;

  const value = String(params[key]);
  let byParam = cache.get(def as object);
  if (!byParam) {
    byParam = new Map();
    cache.set(def as object, byParam);
  }
  const hit = byParam.get(value);
  if (hit) return hit;

  // The value is already the friendly name when the option declared no separate label.
  const label = optionLabel(field as { options?: unknown }, value) ?? value;
  const out = `${def.name} · ${label}`;
  byParam.set(value, out);
  return out;
}

/**
 * Older saved task records may include legacy credit-rate annotations in the selected tier label.
 * Strip those when rendering compact history/download rows; new catalog options keep price separate.
 */
const RATE_SUFFIX = /\s*·\s*\d+\s*cr(?:\s*\/\s*[^\s·]+)?\s*$/i;

/** Just the exact tier, for places that already show the family ("Model" row on a node). */
export function exactModelTier(def: AnyDef, params: Record<string, unknown> = {}): string | undefined {
  const full = exactModelName(def, params);
  const sep = full.indexOf(" · ");
  return sep === -1 ? undefined : full.slice(sep + 3);
}

/** The exact tier with any trailing credit-rate annotation removed — for compact lists. */
export function exactModelTierLabel(def: AnyDef, params: Record<string, unknown> = {}): string | undefined {
  const tier = exactModelTier(def, params);
  if (!tier) return undefined;
  const clean = tier.replace(RATE_SUFFIX, "").trim();
  return clean || tier;
}
