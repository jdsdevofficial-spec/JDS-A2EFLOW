import type { Params } from "./types";

/**
 * Settings named *inside a prompt*.
 *
 * A pasted reference block often carries its own direction: "…photorealistic, 9:16 vertical, 3 seconds."
 * The parser already splits that text across nodes; it should also read the settings the text states,
 * so a workflow does not need the same aspect ratio set by hand on eight nodes.
 *
 * Two rules keep this honest:
 *
 *  1. **The text is not rewritten.** "9:16 vertical" stays in the prompt that is sent. This is not a
 *     text filter pretending to be a transform; it is the parser noticing what the user already wrote.
 *  2. **The control still wins.** A setting is only applied when the node is still on its default —
 *     a value the user set by hand is never overwritten by a phrase in a prompt. `applyDirectives`
 *     takes the params *as they were*, so it can tell the two apart.
 *
 * Nothing here invents a value: a duration the model does not offer is left alone, and a ratio the
 * model has no field for is reported as unapplied rather than silently dropped.
 */

export interface Directive {
  /** `aspect`, `duration` or `resolution`. */
  kind: "aspect" | "duration" | "resolution";
  /** What the prompt asked for: "9:16", 3. */
  value: string | number;
  /** The words in the prompt that stated it, for the node to show. */
  phrase: string;
}

const RATIO = /\b(\d{1,2}:\d{1,2})\b/g;

/**
 * Resolution phrases: "8K", "4k", "2K resolution", "1080p", "1080P".
 *
 * Deliberately strict about the suffix, because the letters collide with ordinary words: "4k" is a
 * resolution, but a bare "2k" in "2 000" is not, and "8-bit" must not read as 8K. A resolution is
 * only found when it is written as one — a digit run followed by K or P, standing alone.
 *
 * The value is kept *as written* rather than normalised, because every model spells its options its
 * own way: A2E Image offers "1080P", Kling Image offers "8k". Matching is case-insensitive; the
 * string that goes into the request is the model's own spelling, never the prompt's.
 */
const RESOLUTION = /(?<![\w.])(\d{3,4}\s*[pP]|\d\s*[kK])(?![\w-])/g;

/** Spoken ratios: "vertical", "portrait", "landscape", "square". */
const WORDED: [RegExp, string][] = [
  [/\b(vertical|portrait)\b/i, "9:16"],
  [/\b(landscape|widescreen|horizontal)\b/i, "16:9"],
  [/\bsquare\b/i, "1:1"],
];

/**
 * Duration phrases. Deliberately narrow: a bare number would match "3 characters" or "9 seconds into
 * the shot", so a unit or an explicit "duration" label is required.
 */
const DURATION = [
  /\bduration\s*[:=]?\s*(\d{1,3})\s*(?:s\b|sec\b|secs\b|seconds?\b)?/i,
  /(\d{1,3})\s*(?:s|sec|secs|seconds?)\b/i,
];

/** Read the settings a prompt states. Returns them in the order they appear, without duplicates. */
export function readDirectives(prompt: string): Directive[] {
  const text = String(prompt ?? "");
  const found: Directive[] = [];
  const seen = new Set<string>();

  // Duration first: a ratio like "9:16" can never be mistaken for seconds, but "3 seconds" inside a
  // bracket is worth finding before a generic ratio scan touches the same sentence.
  for (const re of DURATION) {
    const m = re.exec(text);
    if (!m) continue;
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0 || n > 300) break;
    if (!seen.has(`duration:${n}`)) {
      seen.add(`duration:${n}`);
      found.push({ kind: "duration", value: n, phrase: m[0].trim() });
    }
    break;
  }

  for (const m of text.matchAll(RESOLUTION)) {
    const value = m[1].replace(/\s+/g, "").toUpperCase();
    if (!seen.has(`resolution:${value}`)) {
      seen.add(`resolution:${value}`);
      found.push({ kind: "resolution", value, phrase: m[0].trim() });
    }
  }

  for (const [re, ratio] of WORDED) {
    const m = re.exec(text);
    // A worded ratio only counts when no explicit ratio was written.
    if (!m || RATIO.test(text)) continue;
    RATIO.lastIndex = 0;
    if (!seen.has(`aspect:${ratio}`)) {
      seen.add(`aspect:${ratio}`);
      found.push({ kind: "aspect", value: ratio, phrase: m[0].trim() });
    }
  }
  RATIO.lastIndex = 0;
  for (const m of text.matchAll(RATIO)) {
    const ratio = m[1];
    const [a, b] = ratio.split(":").map(Number);
    // "3:16" is a typo or a time; only plausible frame shapes count.
    if (!a || !b || a > 32 || b > 32 || a === b * 8 || b === a * 8) continue;
    if (!seen.has(`aspect:${ratio}`)) {
      seen.add(`aspect:${ratio}`);
      found.push({ kind: "aspect", value: ratio, phrase: m[0].trim() });
    }
  }

  return found;
}

/**
 * Which parameter carries the aspect ratio for this model — models disagree on the key.
 *
 * The unambiguous keys are tried first, followed by `ratio` (used as the aspect-ratio control on
 * Wan 3.0, Wan 2.7, HappyHorse, and HappyWan).
 */
const ASPECT_KEYS = ["aspect_ratio", "aspectRatio", "image_ratio", "size_ratio", "ratio"];
const RESOLUTION_KEYS = ["resolution", "image_size", "quality", "size"];

/**
 * Which option value the model offers that means what the prompt said.
 *
 * Decorative suffixes from restored legacy options are ignored, case is folded, and a leading "1" is added where
 * one side writes it ("K" / "1K"), because the prompt is prose: "8k" is what a person types, "8k" is
 * what Kling Image calls it, and "1K" is what Seedream calls the same kind of choice. Returns
 * `undefined` when nothing matches — the caller turns that into a visible refusal, never a guess.
 */
export function offeredValue(offered: string[] | undefined, want: string): string | undefined {
  if (!offered?.length) return undefined;
  const norm = (s: string) => {
    const base = String(s).split("·")[0].trim().toUpperCase().replace(/\s+/g, "");
    return /^K$/.test(base) ? "1K" : base;
  };
  const target = norm(want);
  const exact = offered.find((o) => norm(o) === target);
  if (exact) return exact;
  // "8K" against "8k" is handled by case; this covers "K" written against "1K" and vice versa.
  const withOne = target.startsWith("1") ? target.slice(1) : `1${target}`;
  return offered.find((o) => norm(o) === withOne);
}

/** Format a value list for a message, ignoring any decorative option-label suffix. */
const shown = (offered: string[]) => offered.map((o) => String(o).split("·")[0].trim()).join(", ");
const DURATION_KEYS = ["duration", "duration_s", "video_time", "video_time_sel", "duration_sel"];

/** Option values for a field, resolving the dynamic form (`options` may be a function of params). */
function optsOf(field: { options?: any } | undefined, params: Params): string[] | undefined {
  const o = field?.options;
  if (!o) return undefined;
  const list = typeof o === "function" ? o(params) : o;
  return Array.isArray(list) ? list.map((x: any) => String(x.value)) : undefined;
}

/**
 * Which of a model's candidate keys to use.
 *
 * Prefers the control that is **on screen in the current mode**, and only then one that merely exists
 * in the defaults. A2E Video has two duration controls — `video_time` for its image modes and
 * `video_time_sel` for text-to-video — and the first key in the list won every time: a prompt saying
 * "3 seconds" changed a slider the user could not see, while the request, which reads
 * `video_time_sel` in that mode, went out with 5. A setting applied to a hidden control is a setting
 * that was not applied.
 */
function resolveKey(
  keys: string[],
  fields: { key: string; show?: (p: Params) => boolean }[],
  defaults: Params,
  params: Params,
): string | undefined {
  // On screen first: a control the user cannot see is one whose change will never be noticed, and the
  // model's body is written to read the control its mode actually shows.
  const shown = fields.find((f) => keys.includes(f.key) && (!f.show || f.show(params)));
  if (shown) return shown.key;
  return keys.find((k) => k in defaults);
}

export interface Applied {
  params: Params;
  /** What was taken from the prompt and set on the node. */
  applied: { field: string; value: string | number; phrase: string }[];
  /**
   * What the prompt asked for that this node cannot express.
   *
   * Carries `phrase` and `kind` as well as the value, because a caller matching these back to the
   * directive that produced them was string-comparing a formatted value ("3s" against "3 s") and
   * silently failing — which turned "this model has no duration control" into a phantom conflict with
   * a node value of "—".
   */
  ignored: { kind: Directive["kind"]; value: string | number; phrase: string; reason: string }[];
}

/**
 * Apply a prompt's stated settings to a node's params.
 *
 * `current` is the node's params *before* this prompt arrived, which is what makes the "already set by
 * hand" check possible: a field listed in `pinned` or whose value differs from the model default was
 * chosen deliberately.
 */
export function applyDirectives(
  opts: {
    prompt: string; params: Params; defaults: Params;
    /** Field keys explicitly edited by the user, so even the model's default value wins over a prompt. */
    pinned?: string[];
    fields: {
      key: string; def?: any; min?: any; max?: any;
      options?: { value: string }[] | ((p: Params) => { value: string }[]);
      /** Present when the control hides itself in some modes; a hidden control cannot be set. */
      show?: (p: Params) => boolean;
    }[];
  },
): Applied {
  const out: Params = { ...opts.params };
  const applied: Applied["applied"] = [];
  const ignored: Applied["ignored"] = [];
  const pinned = new Set(opts.pinned ?? []);
  const isManual = (key: string) =>
    pinned.has(key) || String(opts.params[key] ?? "") !== String(opts.defaults[key] ?? "");

  for (const d of readDirectives(opts.prompt)) {
    if (d.kind === "aspect") {
      const key = resolveKey(ASPECT_KEYS, opts.fields, opts.defaults, opts.params);
      if (!key) { ignored.push({ kind: d.kind, value: d.value, phrase: d.phrase, reason: "this model has no aspect-ratio control" }); continue; }
      const field = opts.fields.find((f) => f.key === key);
      if (field?.show && !field.show(opts.params)) {
        ignored.push({ kind: d.kind, value: String(d.value), phrase: d.phrase, reason: "this model has no aspect-ratio control in this mode" });
        continue;
      }
      const offered = optsOf(field, opts.params);
      const pick = offered?.length ? offeredValue(offered, String(d.value)) : String(d.value);
      if (!pick) {
        ignored.push({ kind: d.kind, value: String(d.value), phrase: d.phrase, reason: `this model offers ${shown(offered ?? [])}` });
        continue;
      }
      if (isManual(key)) continue; // set by hand
      out[key] = pick;
      applied.push({ field: key, value: String(d.value), phrase: d.phrase });
      continue;
    }

    if (d.kind === "resolution") {
      // A resolution is the one setting people write in a prompt that most models cannot express:
      // "8K" on a node whose top resolution is 2K is not a smaller request, it is a different model.
      // The node keeps its own value and the refusal is named — see the `ignored` list.
      const key = resolveKey(RESOLUTION_KEYS, opts.fields, opts.defaults, opts.params);
      if (!key) { ignored.push({ kind: d.kind, value: String(d.value), phrase: d.phrase, reason: "this model has no resolution control" }); continue; }
      const field = opts.fields.find((f) => f.key === key);
      // Not shown in the node's current mode (Kling Image 3.0 has no 8K, GPT Image 1.5 has no
      // resolution at all): say that rather than quiet success.
      if (field?.show && !field.show(opts.params)) {
        ignored.push({ kind: d.kind, value: String(d.value), phrase: d.phrase, reason: "this model has no resolution control in this mode" });
        continue;
      }
      const offered = optsOf(field, opts.params);
      const pick = offered?.length ? offeredValue(offered, String(d.value)) : String(d.value);
      if (!pick) {
        ignored.push({ kind: d.kind, value: String(d.value), phrase: d.phrase, reason: `this model offers ${shown(offered ?? [])}` });
        continue;
      }
      if (isManual(key)) continue; // set by hand
      out[key] = pick;
      applied.push({ field: key, value: String(pick), phrase: d.phrase });
      continue;
    }

    const key = resolveKey(DURATION_KEYS, opts.fields, opts.defaults, opts.params);
    if (!key) { ignored.push({ kind: d.kind, value: `${d.value}s`, phrase: d.phrase, reason: "this model has no duration control" }); continue; }
    const field = opts.fields.find((f) => f.key === key);
    if (field?.show && !field.show(opts.params)) {
      ignored.push({ kind: d.kind, value: `${d.value}s`, phrase: d.phrase, reason: "this model has no duration control in this mode" });
      continue;
    }
    const offered = optsOf(field, opts.params);
    if (offered?.length) {
      if (!offered.includes(String(d.value))) {
        ignored.push({ kind: d.kind, value: `${d.value}s`, phrase: d.phrase, reason: `this model offers ${shown(offered)}` });
        continue;
      }
    } else {
      // A slider has a range rather than a list. Without this branch a 40 s prompt was applied to a
      // 3–20 s control, because a field with no options never failed the option test.
      const min = Number(field?.min ?? NaN), max = Number(field?.max ?? NaN);
      if (Number.isFinite(min) && Number.isFinite(max) && (Number(d.value) < min || Number(d.value) > max)) {
        ignored.push({ kind: d.kind, value: `${d.value}s`, phrase: d.phrase, reason: `this model accepts ${min}–${max} s` });
        continue;
      }
    }
    if (isManual(key)) continue; // set by hand
    const nextValue = !offered?.length && typeof field?.def === "number" ? Number(d.value) : String(d.value);
    out[key] = nextValue;
    applied.push({ field: key, value: `${d.value}s`, phrase: d.phrase });
  }

  return { params: out, applied, ignored };
}
