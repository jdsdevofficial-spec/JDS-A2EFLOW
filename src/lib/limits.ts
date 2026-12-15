/**
 * Character limits, measured on what is actually sent.
 *
 * A prompt can arrive three ways — typed into the model's box, wired from a Prompt node, wired from
 * a parser address — and only the last one is invisible until it runs. Counting characters in any
 * one of those places would miss the other two, so nothing here reads a node's text. It reads the
 * **request body** that `buildRequest` already produced: whatever limit a provider enforces, it
 * enforces on that string, and so does this.
 *
 * That also settles what "too long" means for a wired graph. The parser's own text is not measured
 * anywhere: a parser holding 10,000 characters is not over anything, because a parser sends nothing
 * — it hands out addresses, and each address is measured when it reaches a model. A workflow whose
 * four nodes take four different prompts therefore gets four verdicts, not one.
 *
 * Only documented limits are encoded. A model with no `textLimits` says nothing rather than guessing,
 * because a warning invented from a round number is worse than no warning: it trains the user to
 * ignore the amber.
 */
import { resolveInputs } from "./build";
import type { FlowNode, ModelDef, Params } from "./types";

/**
 * The paths in a built body that carry prompt text. Everything else is settings.
 *
 * Dotted paths are allowed because a model may nest its prompt (`input.prompt` on Wan 3.0), and the
 * two are compared by path, not by shape.
 */
export const TEXT_KEYS = ["prompt"] as const;
export type TextKey = string;

export interface TextLimit {
  key: TextKey;
  max: number;
  /** Who publishes the number, in the form it should be shown back. */
  source: string;
  /**
   * True when the provider silently truncates instead of rejecting.
   *
   * The difference matters: a truncation loses the end of the prompt without saying so, while a
   * rejection costs the round trip. Both are worth stopping for, but only one is worth explaining.
   */
  truncates?: boolean;
}

export interface Over {
  key: TextKey;
  /** Characters in the body. */
  used: number;
  max: number;
  /** How many characters past the limit — the number the user has to cut. */
  excess: number;
  source: string;
  /** See `TextLimit.truncates`. */
  truncates: boolean;
  /** Which element, when the limit applies per-item (`multi_prompt[]`): 0-based. */
  index?: number;
}

const len = (s: unknown): number => (typeof s === "string" ? s.length : 0);

/**
 * Read a dotted key out of a body: `input.prompt` is a prompt.
 *
 * Not every model puts its prompt at the top level — Wan 3.0 sends `input: { prompt }` — and a check
 * that only looked at `body.prompt` would report nothing for exactly the model with the largest
 * limit. Dotted keys are the smallest change that lets a model say where its text actually is.
 */
const valueAt = (body: Record<string, any>, key: string): unknown =>
  key.split(".").reduce<any>((v, k) => (v && typeof v === "object" ? v[k] : undefined), body);

/**
 * Every string at a path, one entry per element when the path crosses an array.
 *
 * `multi_prompt[].prompt` on Kling Omni is one prompt per storyboard shot: each is checked on its own,
 * because each is sent on its own and any one of them can be refused. Reading only element zero would
 * pass a six-shot storyboard whose last shot is 30,000 characters.
 */
const valuesAt = (body: Record<string, any>, key: string): { value: unknown; index?: number }[] => {
  const parts = key.split(".");
  let cursor: { value: unknown; index?: number }[] = [{ value: body }];
  for (const part of parts) {
    const isArray = part.endsWith("[]");
    const name = isArray ? part.slice(0, -2) : part;
    const next: { value: unknown; index?: number }[] = [];
    for (const c of cursor) {
      const got = c.value && typeof c.value === "object" ? (c.value as any)[name] : undefined;
      if (isArray) {
        if (Array.isArray(got)) got.forEach((v, i) => next.push({ value: v, index: i }));
      }
      // The element's position has to survive the rest of the path: descending into
      // `multi_prompt[].prompt` replaces the value, and dropping the index with it would leave every
      // over-long shot unnamed.
      else if (got !== undefined) next.push({ value: got, index: c.index });
    }
    cursor = next;
  }
  return cursor;
};

/**
 * Limits that apply to this node, resolving any that depend on parameters.
 *
 * A limit can be a function of params because WAN 2.7's text-to-video and reference modes accept
 * different lengths, and offering the larger number in the smaller mode would be the same lie in
 * the opposite direction.
 */
export function textLimits(def: ModelDef, params: Params): TextLimit[] {
  const raw = def.textLimits;
  if (!raw) return [];
  const resolved = typeof raw === "function" ? raw(params) : raw;
  return (resolved ?? []).filter((l) => Number.isFinite(l.max) && l.max > 0);
}

/** Every text key in `body` that is past its limit, in the order the limits were declared. */
export function overLimit(body: Record<string, any> | undefined | null, limits: TextLimit[]): Over[] {
  if (!body) return [];
  const out: Over[] = [];
  for (const l of limits) {
    const values = l.key.includes("[]") ? valuesAt(body, l.key) : [{ value: valueAt(body, l.key) }];
    for (const v of values) {
      const used = len(v.value);
      if (used > l.max) {
        out.push({ key: l.key, used, max: l.max, excess: used - l.max, source: l.source, truncates: !!l.truncates, index: v.index });
      }
    }
  }
  return out;
}

/**
 * The field as a person would name it: last path segment, underscores to spaces.
 *
 * `input.prompt` is a path into the body, and the only part of it the user chose is `prompt`. Showing
 * the path would explain the code to them instead of the problem.
 */
export const fieldLabel = (key: string): string =>
  `${(key.split(".").pop() ?? key).replace(/_/g, " ").replace(/\[\]$/, "")}`;

/** `prompt`, or `prompt #3` for the third storyboard shot. */
export const namedField = (o: Over): string => `${fieldLabel(o.key)}${o.index != null ? ` #${o.index + 1}` : ""}`;

/** `negative prompt: 340 of 200 characters` — the field named the way it appears in the request. */
export const overLabel = (o: Over): string => `${namedField(o)}: ${o.used.toLocaleString()} of ${o.max.toLocaleString()} characters`;

/**
 * One sentence per field that is over, saying what will happen rather than what is wrong.
 *
 * `truncates` is stated as a fact ("A2E keeps the first N"), not a warning, because the user needs to
 * decide whether the cut matters — and only they know what is at the end of their prompt.
 */
export function overNote(o: Over): string {
  const what = o.truncates ? `A2E keeps the first ${o.max.toLocaleString()}` : `${o.source} rejects anything over ${o.max.toLocaleString()}`;
  return `${namedField(o)} is ${o.used.toLocaleString()} characters (${o.excess.toLocaleString()} over) — ${what}`;
}

/**
 * The text a node sends right now, key by key, without building a request.
 *
 * `buildRequest` remains the authority — it measures the body that is actually sent. This exists so a
 * box that is already over the limit says so while typing, and it deliberately calls the same
 * `resolveInputs` the build calls, so the number shown and the number checked cannot drift. Wired text
 * is included because the provider will receive it; a parser's own text is not, because a parser sends
 * nothing — it hands out addresses, and an address only counts once it is wired into this node.
 */
/**
 * Which box feeds a declared limit, for a limit whose key is not that box's own key.
 *
 * Motion Transfer's box is bound to `prompt` and its request sends `positive_prompt`. Pairing them by
 * name left the counter off the only box that carries the text, while the limit itself was measured
 * and enforced — the user could exceed 200 characters with nothing on screen saying so.
 *
 * Rather than encode a second naming convention, put a marker in every text box and read back where
 * it landed in a preview build. That is the same mapping the request uses, so a counter cannot point
 * at a key the body does not carry. Only called when some limit failed to match a box by name, so the
 * ordinary model pays nothing for it.
 */
export function limitPorts(node: FlowNode, def: ModelDef): Record<string, TextLimit> {
  const out: Record<string, TextLimit> = {};
  const ls = textLimits(def, node.data.params ?? {}).filter((l) => !l.key.includes("[]"));
  const boxes = def.ports.filter((p) => p.textKey);
  if (!ls.length || !boxes.length) return out;

  const { inputs: real, params: base } = resolveInputs(node, def, false);
  const probe: Params = { ...base };
  // Start from the node's real inputs and override only the text boxes. A build that iterates its
  // media ports must still find an array there: handing it a partial map threw inside render and took
  // the whole node down with it, for a model whose only sin was a limit key that is not a box name.
  const inputs: Record<string, string[]> = { ...real };
  // Distinct markers, so a build that concatenates two boxes still says which one a key came from.
  const tags = boxes.map((p, n) => ({ portId: p.id, key: p.textKey!, tag: `zzlimitprobe${n}zz` }));
  for (const t of tags) { probe[t.key] = t.tag; inputs[t.portId] = [t.tag]; }

  let built: any;
  try {
    built = def.build(probe, inputs, {
      prompt: String(probe.prompt ?? ""), title: def.name, preview: true,
      typeOf: () => "image" as const,
      duration: async () => 5,
      imageSize: async () => ({ w: 1, h: 1 }),
    }) as any;
  } catch {
    // Nothing here is worth breaking a node over. The name match in the caller still stands.
    return out;
  }
  // A build that goes async cannot answer during render; the caller keeps the name match.
  if (!built || typeof built.then === "function") return out;

  for (const l of ls) {
    const v = valueAt(built, l.key);
    if (typeof v !== "string") continue;
    const hit = tags.find((t) => v.includes(t.tag));
    if (hit) out[hit.portId] = l;
  }
  return out;
}

export function textLengths(node: FlowNode, def: ModelDef): Partial<Record<TextKey, number>> {
  const { inputs, params: resolved } = resolveInputs(node, def, false);
  const out: Partial<Record<TextKey, number>> = {};
  // A port whose text is measured: either one of the two classic prompt fields, or whatever a
  // declared limit points at. TTS sends `msg` and Seed Audio sends `text_prompt`, and a box the limits
  // never look at would show a counter stuck at zero while the request carried 5,000 characters.
  const measured = new Set<string>([...TEXT_KEYS, ...textLimits(def, {} as Params).map((l) => l.key)]);
  for (const port of def.ports) {
    const key = port.textKey;
    if (!key || !measured.has(key)) continue;
    const wired = (inputs[port.id] ?? []).map((s) => s.trim()).filter(Boolean).join("\n");
    const typed = String(resolved[key] ?? "").trim();
    // `resolved[key]` already contains the wired text, so the body's length is simply what is there —
    // but only when something is wired. Otherwise it is the box.
    out[key] = (wired ? String(resolved[key] ?? "") : typed).length;
  }

  // A limit's key is a path into the body, and it does not have to match the port's `textKey`: Wan 3.0
  // sends `input.prompt` and Motion Transfer sends `positive_prompt`, while both boxes are bound to
  // `prompt`. Pairing them by name would leave those counters stuck at 0.
  //
  // Rather than guess at a second naming convention, ask the build: it is a preview build, so nothing
  // is sent, and `build` already knows which input lands on which key. That makes this the same
  // mapping the request uses — a counter that disagrees with the body is worse than no counter.
  // `textLimits` is resolved against the node's own params, not the normalised ones: a version-dependent
  // limit must read the same selection the box is showing.
  const unresolved = textLimits(def, node.data.params ?? {}).map((l) => l.key).filter((k) => !k.includes("[]") && out[k] == null);
  if (unresolved.length) {
    const built = def.build(resolved, inputs, {
      prompt: String(resolved.prompt ?? ""), title: def.name, preview: true,
      typeOf: () => "image" as const,
      duration: async () => 5,
      imageSize: async () => ({ w: 1, h: 1 }),
    }) as any;
    for (const key of unresolved) {
      const v = valueAt(built ?? {}, key);
      if (typeof v === "string") out[key] = v.length;
    }
  }

  // A model whose `build` is async returns a promise here, and this runs during render, so it cannot
  // wait. Those fall back to the port whose `textKey` is the last segment of the limit's path — true
  // for Wan 3.0, whose `input.prompt` is the `prompt` box.
  for (const l of textLimits(def, node.data.params ?? {})) {
    if (out[l.key] != null || l.key.includes("[]")) continue;
    const port = def.ports.find((p) => p.textKey && l.key.split(".").pop() === p.textKey);
    if (port?.textKey) out[l.key] = out[port.textKey] ?? 0;
  }
  return out;
}
