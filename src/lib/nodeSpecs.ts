import type { ModelDef, Params } from "./types";
import { defaultParams, visibleFields } from "./registry";
import { applyDirectives, readDirectives } from "./directives";

/**
 * What a prompt asks for, and whether *this* node can honour it.
 *
 * The parser hands one reference block to eight nodes of different models. The block says
 * "…9:16 vertical, 3 seconds, 4K". An A2E Image node can honour the ratio and the resolution, a Kling
 * node can honour the ratio and the duration, and a Wan 2.5 node can honour the ratio and nothing
 * else. Without a per-node reading, the phrase either looks applied everywhere (it is not) or
 * vanishes with no explanation (which is what the note written into the log effectively was).
 *
 * Two rules, and they are the whole design:
 *
 *  1. **The node's own settings win.** A statement is `conflict` — not applied, not suggested — when
 *     the node is set to something else on purpose. "Stick to the set parameters" is the same rule
 *     `applyDirectives` already follows for the request; this reports it instead of leaving the gap
 *     between what the prompt says and what will be sent invisible.
 *  2. **A model that cannot express the setting says so.** 8K on a 2K model is `unsupported`, with
 *     the model's own list in the reason. It is never rounded to the nearest thing and never sent as
 *     a value the model does not publish.
 *
 * Nothing here writes to the store: this is a reading, recomputed from the graph, so it cannot drift
 * from what the run will actually send — the same function the build calls decides `applied`.
 */

export type SpecStatus = "applied" | "conflict" | "unsupported";

export interface PromptSpec {
  /** `Aspect ratio`, `Duration`, `Resolution` — the control's own label. */
  label: string;
  /** What the prompt said: `9:16`, `3 s`, `8K`. */
  asked: string;
  /** The words in the prompt that said it. */
  phrase: string;
  status: SpecStatus;
  /** The node's value now, for a conflict. */
  current?: string;
  /** Why it could not be applied — the model's own list, or that it has no such control. */
  reason?: string;
  /** The control this belongs to, so the field itself can be marked as well as the strip. */
  field?: string;
  /** The effective option value selected when `status === "applied"`. */
  value?: string | number;
}

const LABEL: Record<string, string> = {
  aspect_ratio: "Aspect ratio",
  aspectRatio: "Aspect ratio",
  image_ratio: "Aspect ratio",
  size_ratio: "Aspect ratio",
  ratio: "Aspect ratio",
  duration: "Duration",
  duration_s: "Duration",
  video_time: "Duration",
  video_time_sel: "Duration",
  duration_sel: "Duration",
  resolution: "Resolution",
  image_size: "Resolution",
};

/** The human name of the control a directive landed on, for the row's label. */
const labelFor = (def: ModelDef, field: string) =>
  LABEL[field] ?? visibleFields(def, {}).find((f) => f.key === field)?.label ?? field;

/**
 * Read the settings a prompt states against one node.
 *
 * Runs `applyDirectives` with the node's real params: whatever it reports as `applied` is exactly what
 * the build will put in the request, so this panel and the run cannot disagree. The extra information
 * here is the *why* for the rest — the model cannot express it, or the node is set to something else.
 */
export function promptSpecs(def: ModelDef, params: Params, prompt: string, pinned?: string[]): PromptSpec[] {
  const text = String(prompt ?? "").trim();
  if (!text) return [];
  const directives = readDirectives(text);
  if (!directives.length) return [];
  const defaults = defaultParams(def);
  const current = { ...defaults, ...params };
  const r = applyDirectives({ prompt: text, params: current, defaults, pinned, fields: def.fields as any });
  const out: PromptSpec[] = [];

  for (const d of directives) {
    const asked = d.kind === "duration" ? `${d.value} s` : String(d.value);
    const applied = r.applied.find((a) => a.phrase === d.phrase);
    if (applied) {
      out.push({ label: labelFor(def, applied.field), asked, phrase: d.phrase, status: "applied", field: applied.field, value: r.params[applied.field] as string | number | undefined });
      continue;
    }
    // Matched on the phrase the directive came from, not on a formatted value: the refusals are
    // worded for a log line ("3s", "8K") and comparing those to the row's label ("3 s") failed.
    const ignored = r.ignored.find((i) => i.phrase === d.phrase);
    if (ignored) {
      // "this model has no duration control" is a fact about the model; "this model offers 5, 10" is
      // a fact about the value. Both are unsupported, and the reason distinguishes them.
      const k = keyFor(d.kind, def, current);
      out.push({ label: k ? labelFor(def, k) : DEFAULT_LABEL[d.kind], asked, phrase: d.phrase, status: "unsupported", reason: ignored.reason, field: k });
      continue;
    }
    // Neither applied nor refused by the directive pass: the node was set by hand. `applyDirectives`
    // keeps a hand-set value and says nothing about it, which is exactly the gap this fills.
    const key = keyFor(d.kind, def, current);
    out.push({
      label: key ? labelFor(def, key) : DEFAULT_LABEL[d.kind],
      asked,
      phrase: d.phrase,
      status: "conflict",
      current: key ? String(current[key] ?? "—") : "—",
      field: key,
    });
  }
  return out;
}

/**
 * Which control a directive would land on, without applying it.
 *
 * Mirrors `applyDirectives`' key order on purpose — the two have to agree, and the alternative is a
 * spec row naming "Resolution" while the value went to another field.
 */
const KEYS: Record<string, string[]> = {
  aspect: ["aspect_ratio", "aspectRatio", "image_ratio", "size_ratio", "ratio"],
  duration: ["duration", "duration_s", "video_time", "video_time_sel", "duration_sel"],
  resolution: ["resolution", "image_size", "quality", "size"],
};

function keyFor(kind: string, def: ModelDef, params: Params): string | undefined {
  const keys = KEYS[kind] ?? [];
  // Depth first, and *before* "is the key in defaults": A2E Video has two duration controls —
  // `video_time` for the image modes, `video_time_sel` for text-to-video — and only the second one is
  // on screen in the current mode. Asking "which key exists in defaults" first picked the hidden
  // slider every time, so the row named a control the user cannot see while the value went to another.
  const shown = def.fields.find((f) => keys.includes(f.key) && (!f.show || f.show(params)));
  if (shown) return shown.key;
  return keys.find((k) => k in defaultParams(def));
}

const DEFAULT_LABEL: Record<string, string> = { aspect: "Aspect ratio", duration: "Duration", resolution: "Resolution" };
