import { guessType, probeDuration, probeImage } from "./api";
import { defaultParams, getDef, normalizeParams, portMax, portMin, visiblePorts } from "./registry";
import { stripBlockedBody } from "./safety";
import { clean } from "./registry/helpers";
import { overLabel, overLimit, overNote, textLimits, type Over } from "./limits";
import { distribute, parsePrompts, type Overflow } from "./prompts";
import { applyDirectives } from "./directives";
import { useStore } from "./store";
import { deadSources } from "./dormant";
import type { BuildCtx, FlowNode, Inputs, Media, ModelDef, Result, Params } from "./types";

const st = () => useStore.getState();

/** Stand-in URLs so a preview body is complete before anything has been generated. */
export const PLACEHOLDER: Record<string, string> = {
  image: "https://placehold.co/1024x1024.png",
  video: "https://example.com/placeholder.mp4",
  audio: "https://example.com/placeholder.mp3",
};

/* ───────── outputs of any node ───────── */
export function outputsOf(id: string, seen = new Set<string>()): Result[] {
  if (seen.has(id)) return [];
  seen.add(id);
  const n = st().nodes.find((x) => x.id === id);
  if (!n) return [];
  if (n.type === "prompt") return [{ type: "text", text: promptText(n, seen) }];
  if (n.type === "parser") return parserPrompts(n).map((text) => ({ type: "text" as Media, text }));
  if (n.type === "media") return (n.data.items ?? []).filter((i: any) => i.url).map((i: any, index: number) => ({ assetId: String(i.id ?? `input:${n.id}:${index}`), type: n.data.media as Media, url: i.url }));
  if (n.type === "character") {
    const name = String(n.data.title ?? "").trim();
    const description = String(n.data.description ?? "").trim();
    const text = [name && `Character identity: ${name}`, description].filter(Boolean).join("\n");
    return [
      ...(text ? [{ type: "text" as const, text }] : []),
      ...(n.data.items ?? []).filter((i: any) => i.url).map((i: any, index: number) => ({ assetId: String(i.id ?? `input:${n.id}:${index}`), type: "image" as const, url: i.url })),
    ];
  }
  if (n.type === "preview") return st().edges.filter((e) => e.target === id).flatMap((e) => outputsOf(e.source, seen));
  if (n.type === "model") return st().runtime[id]?.results ?? [];
  return [];
}

function promptText(n: FlowNode, seen = new Set<string>()): string {
  const up = st().edges
    .filter((e) => e.target === n.id)
    .flatMap((e) => textsForEdge(e.source, e.sourceHandle, new Set(seen)));
  return [...up, n.data.text ?? ""].map((s: string) => s.trim()).filter(Boolean).join("\n");
}

/** Parsed prompts of a Prompt Parser node (recomputed, so text edits are always live). */
export function parserPrompts(n: FlowNode): string[] {
  return parsePrompts(String(n.data.text ?? ""), n.data.parse ?? {}).prompts;
}

/** Number of text outputs a node publishes (parser nodes emit one per parsed prompt). */
/** The parser's own choice of what an address with no prompt receives. Empty unless asked otherwise. */
function overflowOf(n: FlowNode): Overflow {
  const mode = (n.data.parse ?? {}).overflow;
  return mode === "cycle" || mode === "clamp" ? mode : "empty";
}

export function outputCount(id: string): number {
  const n = st().nodes.find((x) => x.id === id);
  if (!n) return 0;
  if (n.type === "parser") {
    // Every wired handle is a real output: prompts are distributed across them, so a parser feeding
    // five nodes has five addresses even when it parsed three prompts.
    const wired = st().edges.reduce((max, e) => {
      if (e.source !== n.id) return max;
      const i = handleIndex(e.sourceHandle);
      return i == null ? max : Math.max(max, i + 1);
    }, 0);
    return Math.max(1, parserPrompts(n).length, wired);
  }
  return 1;
}

/**
 * Text result for output #index of a source node.
 *
 * The cycle guard lives in `outputsOf`, which records the node it is expanding: this function must
 * pass `seen` *without* itself in it or that guard rejects the very lookup being asked for.
 */
export function textAt(id: string, index = 0, seen = new Set<string>()): string {
  const n = st().nodes.find((x) => x.id === id);
  if (!n) return "";
  if (n.type === "parser") {
    return distribute(parserPrompts(n), index, overflowOf(n));
  }
  return outputsOf(id, seen).filter((r) => r.type === "text").map((r) => r.text ?? "").join("\n");
}

/** Output index encoded in a source handle id (`out-3` → 3). */
export const handleIndex = (handle?: string | null): number | null => {
  const m = String(handle ?? "").match(/^out-(\d+)$/);
  return m ? Number(m[1]) : null;
};

/** Text this edge carries: one parsed prompt for numbered handles, everything for the header handle. */
export function textsForEdge(source: string, handle?: string | null, seen = new Set<string>()): string[] {
  const n = st().nodes.find((x) => x.id === source);
  const idx = handleIndex(handle);
  if (n?.type === "parser") {
    const prompts = parserPrompts(n);
    if (idx == null) return prompts;
    return [distribute(prompts, idx, overflowOf(n))];
  }
  return [textAt(source, 0, seen)];
}

const isLocal = (u: string) => /^(blob:|data:)/i.test(u);

export interface TextContribution {
  portId: string;
  portLabel: string;
  sourceId?: string;
  sourceLabel: string;
  kind: "connected" | "node";
  text: string;
}

export function resolveInputs(node: FlowNode, def: ModelDef, preview: boolean): {
  inputs: Inputs;
  prompt: string;
  textContributions: TextContribution[];
  typeMap: Map<string, Media>;
  /**
   * Ports where more sources were connected than the port accepts, and the extras were left out.
   *
   * Reported rather than swallowed: five frames wired into a port that takes one means four
   * connections were silently doing nothing, and the run should say so once instead of failing the
   * node with "5 connected, max is 1".
   */
  trimmed: { port: string; used: number; connected: number }[];
  /**
   * The node's params after resolution — including any text a port supplied.
   *
   * Returned because the caller must build the request from these: a wired text port lives in
   * `params[textKey]`, which is where every model's `build` reads it from.
   */
  params: Params;
} {
  const params = normalizeParams(def, node.data.params);
  const dead = deadSources(node.id);
  const inputs: Inputs = {};
  const trimmed: { port: string; used: number; connected: number }[] = [];
  const typeMap = new Map<string, Media>();
  const textContributions: TextContribution[] = [];
  let prompt = "";
  for (const port of def.ports) inputs[port.id] = [];
  for (const port of visiblePorts(def, params)) {
    const want = Array.isArray(port.type) ? port.type : [port.type];
    const list: string[] = [];
    for (const e of st().edges.filter((x) => x.target === node.id && x.targetHandle === port.id)) {
      // An edge from a dormant branch supplies nothing — it is treated as disconnected, which is the
      // graph-level version of what the parser does with an unwritten prompt: the flow closes up
      // rather than carrying a hole. `preview` still stands in a placeholder for quoting.
      if (dead.has(e.source)) {
        if (preview && want[0] !== "text") list.push(PLACEHOLDER[want[0]]);
        continue;
      }
      const multiText = want.includes("text") && outputCount(e.source) > 1;
      const res = multiText ? [] : outputsOf(e.source).filter((r) => want.includes(r.type));
      if (!res.length && preview && want[0] !== "text") list.push(PLACEHOLDER[want[0]]);
      const edgeTexts = multiText
        ? textsForEdge(e.source, e.sourceHandle)
        : res.filter((r) => r.type === "text").map((r) => r.text ?? "");
      if (multiText) list.push(...edgeTexts);
      if (port.textKey) {
        const source = st().nodes.find((n) => n.id === e.source);
        const sourceLabel = source?.data.title || (source?.type === "model"
          ? getDef(source.data.modelId)?.name
          : source?.type === "prompt" ? "Prompt"
            : source?.type === "parser" ? "Prompt Parser"
              : source?.type === "character" ? "Character profile"
                : source?.type) || "Connected node";
        for (const text of edgeTexts) {
          if (text.trim()) textContributions.push({ portId: port.id, portLabel: port.label, sourceId: e.source, sourceLabel, kind: "connected", text: text.trim() });
        }
      }
      for (const r of res) {
        if (r.type === "text") list.push(r.text ?? "");
        else if (r.url && !isLocal(r.url)) { list.push(r.url); typeMap.set(r.url, r.type); }
      }
    }
    if (want[0] !== "text") {
      const manual = String(node.data.manual?.[port.id] ?? "").split(/\s+/).filter((u) => /^https?:\/\//i.test(u));
      manual.forEach((u) => typeMap.set(u, guessType(u, want[0] as any)));
      // A URL typed into the node is listed before the wires, so that on a one-slot port it is the
      // one that wins. The old order put wires first and then truncated: connecting an image node to
      // a video node that already held a pasted first frame dropped the frame without a word, while
      // the box went on showing it. A thing the user can see is the thing that gets sent.
      list.unshift(...manual);
      if (preview && portMin(port, params) > 0 && !list.length) list.push(PLACEHOLDER[want[0]]);
    }
    // A port that takes one frame cannot take five. Rather than refuse the node — which is what
    // "Start image: 5 connected, max is 1" did, for a graph the user had every reason to think was
    // fine — use as many as the port accepts and report the surplus.
    const hi = portMax(port, params);
    if (Number.isFinite(hi) && list.length > hi) {
      // Counted even in a preview: the panel quotes from a preview build, and "your pasted frame is
      // not being sent" is exactly the kind of thing that must not wait for a run.
      trimmed.push({ port: port.label, used: hi, connected: list.length });
      list.length = hi;
    }
    inputs[port.id] = list;
    // A text port's text belongs in `params` as well as in `inputs`.
    //
    // Every model's `build` reads its own field (`p.negative_prompt`), not `inputs`, so text that
    // arrived on a wire lived only in `inputs` and was silently dropped from the request. The main
    // prompt escaped this because it is assembled separately below; a negative prompt had no such
    // path, which is why the port was declared and still sent nothing.
    //
    // Wire first, then what was typed: the same order the prompt uses.
    if (port.textKey) {
      const wired = list.map((s) => s.trim()).filter(Boolean);
      const typed = String(params[port.textKey] ?? "").trim();
      if (typed) textContributions.push({ portId: port.id, portLabel: port.label, sourceLabel: "This node", kind: "node", text: typed });
      const joined = [...wired, typed].filter(Boolean).join("\n");
      params[port.textKey] = joined;
      if (port.id === "prompt") prompt = joined;
    }
  }
  return { inputs, prompt, textContributions, typeMap, trimmed, params };
}

export function parseExtra(raw: unknown): { ok: boolean; value: Record<string, any>; dropped: string[] } {
  const s = String(raw ?? "").trim();
  if (!s) return { ok: true, value: {}, dropped: [] };
  try {
    const v = JSON.parse(s);
    if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, value: {}, dropped: [] };
    // No documented wire field has whitespace in its name. Legacy exports stored UI labels as
    // keys ("generation mode", "image url", "video time"), and the imported node carrying them
    // was rejected by the gateway with a bare "Validation Failed" — drop them so such a node
    // still runs, and report them so the run log says what was removed.
    const value: Record<string, any> = {};
    const dropped: string[] = [];
    for (const [k, val] of Object.entries(v)) {
      if (/\s/.test(k)) dropped.push(k);
      else value[k] = val;
    }
    return { ok: true, value, dropped };
  } catch {
    return { ok: false, value: {}, dropped: [] };
  }
}

/**
 * Fields A2E's OpenAPI schema declares as integers or numbers. Controls hold text, so these
 * arrive as "5" — which the API answers with a bare "Validation Failed" (that is exactly how
 * /v1/userImage2Video/start was failing). Converting here, at the boundary, keeps the UI's
 * string handling untouched and fixes every model at once.
 *
 * A non-numeric value is left alone: a model that wants a word in one of these fields is
 * better off getting its own error than a silently corrupted body.
 */
const NUMERIC_KEYS = new Set([
  "duration", "duration_s", "duration_sel", "video_time", "video_time_sel", "video_time_ext", "video_length",
  "number_of_images", "max_images", "n", "num_images", "num_outputs", "count",
  "width", "height", "seed", "fps", "frame_rate", "num_frames", "cfg_scale", "steps",
]);

/**
 * Routes whose OpenAPI schema explicitly declares `duration` as a string enum instead of a number:
 * - `/v1/grokVideo/start` (`grok-video`): `"6" | "10" | "15"`
 * - `/v1/hailuoVideo/start` (`hailuo-2.3`): `"6" | "10"`
 * - `/v1/userWan26R2V/start` (`wan-2.6-r2v`): `"2".."10"`
 * - `/v1/userWan25/start` (`wan-2.5`, `wan-2.6`, `wan-2.7`): `"5" | "10"` or `"2".."15"` (mode-dependent)
 * - `/v1/seedanceVideo/start` (`seedance-1.5`): `"5" | "10"`
 * Note `/v1/userWanSpicy/start` (`wan-spicy`) declares `duration` as a number, so it stays numeric.
 */
const STRING_DURATION_MODELS = new Set(["grok-video", "hailuo-2.3", "wan-2.6-r2v", "wan-2.5", "wan-2.6", "wan-2.7", "seedance-1.5"]);

function numericBody(value: any, key?: string, keepDurationString = false): any {
  if (Array.isArray(value)) return value.map((v) => numericBody(v, key, keepDurationString));
  if (value && typeof value === "object") {
    const out: any = {};
    for (const k of Object.keys(value)) out[k] = numericBody(value[k], k, keepDurationString);
    return out;
  }
  // Do not coerce schema-declared string-enum duration fields to numbers: the API rejects them as "Validation Failed".
  if (key === "duration" && keepDurationString) return value;
  if (typeof value === "string" && key && NUMERIC_KEYS.has(key)) {
    const trimmed = value.trim();
    if (trimmed !== "" && !Number.isNaN(Number(trimmed))) return Number(trimmed);
  }
  return value;
}

export async function buildRequest(id: string, preview: boolean, opts?: { noExtra?: boolean; node?: FlowNode }): Promise<{ def: ModelDef; body: any; error?: string; note?: string; over: Over[]; textContributions: TextContribution[]; extraKeys: string[] }> {
  const node = opts?.node ?? st().nodes.find((n) => n.id === id);
  const def = getDef(node?.data.modelId);
  if (!node || !def) throw new Error("Unknown node");
  const params = normalizeParams(def, node.data.params);
  const { inputs, prompt, textContributions, typeMap, trimmed, params: resolved } = resolveInputs(node, def, preview);

  /**
   * Settings the prompt itself states — "…photorealistic, 9:16 vertical, 3 seconds."
   *
   * Applied here rather than when the prompt was written, because the parser fans text across many
   * nodes of different models: the same block may ask for 9:16 and 3 s, an A2E Image node can honour
   * both, and a Kling node may only honour the duration. `applyDirectives` leaves a field alone when
   * the node's value was set by hand, so this can never overwrite a deliberate choice.
   *
   * The phrase stays in the text that is sent: this reads the prompt, it does not edit it.
   */
  const defaults = defaultParams(def);
  // From `resolved`, not the raw params: `resolveInputs` writes a wired text port's text back into
  // its field (that is how a negative prompt arrives), and re-deriving from the untouched params
  // threw those away — the port existed, the text resolved, and the request still went out without it.
  const pinned = Array.isArray(node.data.pinned) ? (node.data.pinned as string[]) : undefined;
  const directed = applyDirectives({ prompt, params: resolved, defaults, pinned, fields: def.fields as any });
  const effective = { ...resolved, ...directed.params };
  const title = node.data.title || def.name;
  // A request carries the selected model duration as-is. Price-unit rounding belongs to the
  // provider's billing calculation, not request construction; the USD estimate uses the same
  // selected duration and Cheap.dev's catalog billing unit.
  let error: string | undefined;
  for (const port of visiblePorts(def, effective)) {
    const n = inputs[port.id].length;
    const lo = portMin(port, params), hi = portMax(port, params);
    if (port.id === "prompt") { if (lo > 0 && !prompt) error ??= `${port.label} is required.`; continue; }
    if (n < lo) error ??= `${port.label}: needs ${lo === 1 ? "at least 1" : lo}, has ${n}.`;
    // Surplus inputs are trimmed in resolveInputs, so this can only fire for a port whose limits
    // move with a parameter set after the inputs were gathered.
    if (n > hi) error ??= `${port.label}: ${n} connected, max is ${hi}.`;
  }
  error ??= def.validate?.(effective, inputs) || undefined;
  if (!error) {
    const n = visiblePorts(def, params).find((p) => p.id === "prompt");
    if (n && (Array.isArray(n.type) ? n.type : [n.type]).includes("text")) {
      for (const e of st().edges.filter((x) => x.target === node.id && x.targetHandle === n.id)) {
        const idx = handleIndex(e.sourceHandle);
        // A parser distributes its prompts across handles, so it never runs out of outputs.
        const distributes = st().nodes.find((x) => x.id === e.source)?.type === "parser";
        if (!distributes && idx != null && idx >= outputCount(e.source)) {
          const src = st().nodes.find((x) => x.id === e.source);
          error = `${n.label}: the connected output #${idx + 1} no longer exists (${src?.data.title || "the source"} now has ${outputCount(e.source)}).`;
        }
      }
    }
  }
  // One sentence per trimmed port, attached to a successful build. "It ran with 3 of your 5 frames"
  // is information the user needs; silence would let four dead connections go unnoticed.
  const notes = trimmed.map((t) => `${t.port}: used ${t.used} of ${t.connected} supplied — the rest are not sent`);
  // Say what the prompt set, so a node visibly changing its settings is explained rather than
  // mysterious — and say what it could not, so an aspect ratio is not silently dropped.
  for (const a of directed.applied) notes.push(`${a.field} ${a.value} — from “${a.phrase}”`);
  for (const i of directed.ignored) notes.push(`${i.value} not applied — ${i.reason}`);
  let note = notes.length ? notes.join(" · ") : undefined;
  const extra = parseExtra(opts?.noExtra ? "" : node.data.extra);
  if (!extra.ok) error ??= "Extra JSON override is invalid.";
  const ctx: BuildCtx = {
    prompt, title, preview,
    typeOf: (u) => typeMap.get(u) ?? (guessType(u) as Media),
    duration: preview ? async () => 5 : probeDuration,
    imageSize: preview ? async () => ({ w: 1024, h: 1024 }) : probeImage,
  };
  const built = await def.build(effective, inputs, ctx);
  // The gated build strips filter-disabling parameters at the boundary as well as in the UI, so an
  // imported or restored workflow cannot reintroduce one. No-op in the full build.
  const body = stripBlockedBody(numericBody(
    clean({ ...(def.named === false ? {} : { name: title }), ...built, ...extra.value }),
    undefined,
    STRING_DURATION_MODELS.has(def.id),
  ), def.group);
  // What the override actually put on the wire — named in the run log so a rejection is
  // diagnosable from the log alone, and handed back so the engine can retry without it.
  const extraKeys = Object.keys(body ?? {}).filter((k) => Object.prototype.hasOwnProperty.call(extra.value, k));
  if (extraKeys.length) notes.push(`Extra JSON override sent: ${extraKeys.join(", ")}`);
  if (extra.dropped.length) notes.push(`Extra JSON override dropped (not a field name): ${extra.dropped.join(", ")}`);
  // Enforce Wan 3.0 / Wan 3.0 Prime reference-video duration rules from the live OpenAPI schema
  // using probed media durations (preview mode substitutes a synthetic 5s duration).
  if (!preview && !error && def.endpoint === "/v1/userWan30/start") {
    const media = Array.isArray(body.input?.media) ? body.input.media : [];
    const refVids = media.filter((m: any) => m?.type === "reference_video" && typeof m.duration === "number" && m.duration > 0);
    const badClip = refVids.find((m: any) => m.duration < 1 || m.duration > 15);
    if (badClip) {
      error = `Wan 3.0 reference videos must each be 1–15s (got ${badClip.duration}s).`;
    } else if (refVids.length) {
      const totalRef = Math.round(refVids.reduce((sum: number, m: any) => sum + m.duration, 0) * 10) / 10;
      const outDur = Number(body.parameters?.duration);
      if (totalRef > 15) {
        error = `Wan 3.0 reference videos total ${totalRef}s (max 15s).`;
      } else if (outDur > 0 && totalRef + outDur > 30) {
        error = `Wan 3.0 reference videos (${totalRef}s) + output (${outDur}s) = ${Math.round((totalRef + outDur) * 10) / 10}s (max 30s).`;
      }
    }
  }
  // Character limits, measured on the body that is about to be sent.
  //
  // Not on the prompt node's text, and not on the parser's: a parser sends nothing — it hands out
  // addresses — and a prompt node's text can be one of several feeding one model. The body is the
  // only place where "how long is this" has an answer the provider would agree with, and it is the
  // same place whether the text was typed, wired, or both.
  const limits = textLimits(def, effective);
  const over = overLimit(body, limits);
  for (const o of over) notes.push(overNote(o));
  // A prompt the provider will silently cut is a prompt the user cannot reason about, so it is an
  // error rather than a note: the run stops with the sentence in the node instead of incurring a charge
  // on a request whose second half never arrives. Preview still builds, so the note is visible while
  // editing.
  if (!preview) {
    for (const o of over) {
      if (!o.truncates) continue;
      error ??= `${overLabel(o)} — ${o.excess.toLocaleString()} over the ${o.max.toLocaleString()} ${o.source} accepts. Shorten it, or the request will be refused.`;
    }
    if (!error && over.length) error = over.map(overNote).join(" ");
  }
  // Rebuilt after the length notes: the first join happened before they existed, which would have
  // dropped them from a body that built fine.
  note = notes.length ? notes.join(" · ") : undefined;
  return { def, body, error, note, over, textContributions, extraKeys };
}
