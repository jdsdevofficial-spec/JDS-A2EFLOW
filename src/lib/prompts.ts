/**
 * Prompt list parsing for the Prompt Parser node.
 *
 * Splits one pasted block of text into individual prompts. Splitting is driven by
 * an ordered list of rules; each rule can be toggled on the node so every paste
 * style (blank lines, `1.` / `2)` numbering, `---` separators, `#` lines, JSON or
 * CSV columns) can be handled without reformatting the text first.
 */

export type SplitMode = "auto" | "blank" | "lines" | "numbered" | "separator" | "json" | "csv";

export interface ParseOpts {
  /** How prompts are delimited (auto tries separator → numbered → blank line → line). */
  mode: SplitMode;
  /** Custom separator, one per line. Ignored when empty. */
  separator?: string;
  /** Drop lines whose first character is `#` before splitting. */
  hashComments?: boolean;
  /** Drop lines that start with `//` before splitting. */
  slashComments?: boolean;
  /** Remove a leading bullet marker (`-`, `*`, `•`, `1.`, `2)`) from each prompt. */
  stripBullets?: boolean;
  /** Collapse inner whitespace/newlines into single spaces (off = keep line breaks). */
  joinLines?: boolean;
  /** Drop repeated prompts, keeping first occurrences. */
  dedupe?: boolean;
  /** Ignore case when de-duplicating. */
  caseInsensitive?: boolean;
  /** Cap the number of prompts returned. 0 = no cap. */
  limit?: number;
  /**
   * When splitting on a bracket (`[` or `{`), keep only the bracketed text.
   *
   * Pasted reference blocks look like `LOCATION — NAME [the prompt]`, one per paragraph. Splitting
   * on `[` alone leaves the label stranded at the head of the previous segment and appends the
   * *next* prompt's label to the end of this one — so the label is sent to the model as part of the
   * prompt. With this on, each segment contributes its bracket body and its trailing label is
   * dropped. Defaults on for the parser node.
   */
  bracketBlocks?: boolean;
  /**
   * What an output address with no prompt of its own carries.
   *
   * Omitted means "empty": three prompts and four nodes leaves the fourth node skipped, so the
   * requests made are exactly the prompts written. A workflow that genuinely wants a wide fan-out can
   * ask for "cycle" (start the list again) or "clamp" (repeat the last prompt) on the node itself.
   */
  overflow?: Overflow;
}

export const DEFAULT_PARSE: Required<Omit<ParseOpts, "limit" | "overflow">> & { limit: number; overflow: Overflow } = {
  mode: "auto",
  separator: "",
  hashComments: false,
  slashComments: false,
  stripBullets: true,
  joinLines: true,
  dedupe: true,
  caseInsensitive: true,
  limit: 0,
  bracketBlocks: true,
  overflow: "empty",
};

export const MAX_PROMPTS = 50;

/**
 * One prompt per handle, however many handles there are.
 *
 * Three prompts and four nodes is a normal shape, and the fourth address has no prompt of its own.
 * What it gets is a decision, not an accident:
 *
 *   "empty" (default) — nothing. The node downstream is skipped rather than run on a borrowed prompt,
 *                        so the requests made are exactly the prompts written.
 *   "cycle"           — starts the list again, so a fan-out wider than the list still runs every
 *                        branch. Useful for variants of the same inputs, and the reason it is offerable.
 *   "clamp"           — repeats the last prompt.
 *
 * Default changed from cycling to empty: filling a node with a prompt the user did not write for it
 * is a quiet way to bill them twice for one line of text.
 */
export type Overflow = "empty" | "cycle" | "clamp";

export function distribute(prompts: string[], index: number, mode: Overflow = "empty"): string {
  if (!prompts.length) return "";
  const i = Math.max(0, Math.floor(index));
  if (mode === "cycle") return prompts[i % prompts.length];
  if (mode === "clamp") return promptAt(prompts, i);
  return prompts[i] ?? "";
}

const BULLET = /^\s*(?:[-*•‣–—]|\d{1,3}[.)]|\(\d{1,3}\)|\[\d{1,3}\])\s+/;
const NUMBERED_LINE = /^\s*(?:\d{1,3}[.)]|\(\d{1,3}\)|\[\d{1,3}\])\s+\S/;
const RULE_LINE = /^\s*(?:[-=*_~#]{3,})\s*$/;
const JSON_LINE = /^\s*[[{]/;

export const sepList = (raw?: string): string[] =>
  String(raw ?? "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Split on a literal separator, also accepting the common `\n`-style escapes. */
function splitBy(text: string, seps: string[]): string[] {
  if (!seps.length) return [text];
  const pattern = seps
    .map((s) => s.replace(/\\n/g, "\n").replace(/\\t/g, "\t"))
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  return text.split(new RegExp(pattern));
}

const clean = (s: string, opts: ParseOpts): string => {
  let out = s.replace(/\r\n?/g, "\n");
  if (opts.stripBullets ?? DEFAULT_PARSE.stripBullets) {
    // strip one bullet marker per line so multi-line prompts keep their shape
    out = out
      .split("\n")
      .map((l) => l.replace(BULLET, ""))
      .join("\n");
  }
  out = (opts.joinLines ?? true) ? out.replace(/\s*\n\s*/g, " ").replace(/[ \t]{2,}/g, " ") : out.replace(/[ \t]+$/gm, "");
  return out.trim();
};

/**
 * Split on an opening bracket and return only what is inside each bracket pair.
 *
 * `LOCATION — X [body]` / `T-REX — Y [body]` split on `[` gives
 * `["LOCATION — X ", "body]… T-REX — Y ", "body]…"]`. Taking each segment's `[`…`]` body discards
 * both the stranded leading label and the next label glued to the tail, which is what turns a
 * reference list into clean prompts. Falls back to the plain split when no segment is bracketed,
 * so turning this on can never lose text that had no brackets in it.
 */
function byBracket(text: string, seps: string[]): string[] | null {
  // The closing character must match whichever bracket was used to split.
  const open = seps.includes("[") ? "[" : "{";
  const close = open === "[" ? "]" : "}";
  const segs = text.split(open);
  if (segs.length < 2) return null;
  const bodies: string[] = [];
  for (let i = 1; i < segs.length; i++) {
    const at = segs[i].indexOf(close);
    // An unclosed bracket at the end is still a prompt — take the rest.
    bodies.push(at === -1 ? segs[i] : segs[i].slice(0, at));
  }
  const kept = bodies.filter((b) => b.trim());
  return kept.length ? kept : null;
}

/** True when the custom separators are bracket-only, i.e. `[`, `{` or both. */
const isBracketSeparator = (seps: string[]): boolean =>
  seps.length > 0 && seps.every((s) => s === "[" || s === "{");

const stripComments = (text: string, opts: ParseOpts): string =>
  text
    .split("\n")
    .filter((l) => !((opts.hashComments && /^\s*#/.test(l)) || (opts.slashComments && /^\s*\/\//.test(l))))
    .join("\n");

/** Flatten a JSON payload into a list of prompt strings. */
function fromJSON(text: string): string[] | null {
  const trimmed = text.trim();
  const body = trimmed.startsWith("[") ? trimmed : trimmed.slice(trimmed.indexOf("["));
  try {
    const parsed = JSON.parse(body.slice(0, lastBalanced(body) + 1));
    const out: string[] = [];
    const push = (v: any) => {
      if (typeof v === "string") out.push(v);
      else if (v && typeof v === "object") {
        for (const k of ["prompt", "text", "content", "value", "description", "title"]) if (typeof v[k] === "string") { out.push(v[k]); return; }
      }
    };
    if (Array.isArray(parsed)) parsed.forEach(push);
    else if (parsed && typeof parsed === "object") {
      for (const k of ["prompts", "items", "list", "data"]) if (Array.isArray(parsed[k])) { parsed[k].forEach(push); return out.length ? out : null; }
      push(parsed);
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

function lastBalanced(s: string): number {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "[") depth++;
    else if (s[i] === "]" && --depth === 0) return i;
  }
  return s.length - 1;
}

/** Minimal CSV / TSV reader: honours quotes, and picks the prompt-bearing column. */
function fromCSV(text: string): string[] | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;
  const delim = (lines[0].match(/\t/) ? "\t" : ",");
  const rows = lines.map((line) => {
    const cells: string[] = [];
    let cell = "", quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delim) { cells.push(cell); cell = ""; }
      else cell += ch;
    }
    cells.push(cell);
    return cells.map((c) => c.trim());
  });
  const head = rows[0].map((h) => h.toLowerCase());
  const hasHeader = head.some((h) => /^(prompt|text|content|value|description)/.test(h));
  const col = hasHeader ? head.findIndex((h) => /^(prompt|text|content|value|description)/.test(h)) : rows[0].length > 1 ? 0 : -1;
  if (col < 0) return null;
  const body = hasHeader ? rows.slice(1) : rows;
  const out = body.map((r) => r[col]).filter(Boolean);
  return out.length ? out : null;
}

/** Split into paragraphs on one or more blank lines. */
const byBlank = (text: string): string[] => text.split(/\n\s*\n+/);

/** Split per line (each non-empty line is one prompt). */
const byLine = (text: string): string[] => text.split(/\n/);

/** Split wherever a new line starts with a numbering marker. */
function byNumbered(text: string): string[] {
  const lines = text.split("\n");
  const blocks: string[] = [];
  let buf: string[] = [];
  for (const line of lines) {
    if (NUMBERED_LINE.test(line) && buf.join("").trim()) {
      blocks.push(buf.join("\n"));
      buf = [line];
    } else buf.push(line);
  }
  blocks.push(buf.join("\n"));
  return blocks;
}

/** Split on rule lines like `---`, `***`, `___`, `####`. */
function byRule(text: string): string[] {
  const out: string[] = [];
  let buf: string[] = [];
  for (const line of text.split("\n")) {
    if (RULE_LINE.test(line)) { out.push(buf.join("\n")); buf = []; }
    else buf.push(line);
  }
  out.push(buf.join("\n"));
  return out;
}

/** Apply every selected rule, in a sensible order, and report which one split the text. */
export function parsePrompts(raw: string, opts: ParseOpts): { prompts: string[]; mode: string; dropped: number } {
  const o: ParseOpts = { ...DEFAULT_PARSE, ...opts };
  let text = String(raw ?? "").replace(/\r\n?/g, "\n");
  if (!text.trim()) return { prompts: [], mode: "empty", dropped: 0 };
  text = stripComments(text, o);

  const seps = sepList(o.separator);
  const numbered = text.split("\n").filter((l) => NUMBERED_LINE.test(l)).length;
  const ruled = text.split("\n").filter((l) => RULE_LINE.test(l)).length;
  const blank = /\n\s*\n/.test(text.trim());
  const trimmed = text.trim();

  // A bracket separator means "these are bracketed reference blocks": take the block bodies, not
  // the labels between them. Only when every separator is a bracket, so a mixed list is untouched.
  const bracket = (o.bracketBlocks ?? true) && isBracketSeparator(seps);

  const tryModes: [string, () => string[] | null][] = [
    ["separator", () => (seps.length ? (bracket ? byBracket(text, seps) ?? splitBy(text, seps) : splitBy(text, seps)) : null)],
    ["json", () => (JSON_LINE.test(trimmed) ? fromJSON(trimmed) : null)],
    ["csv", () => (trimmed.split("\n").length > 1 && (trimmed.includes(",") || trimmed.includes("\t")) ? fromCSV(trimmed) : null)],
    ["rule", () => (ruled ? byRule(text) : null)],
    ["numbered", () => (numbered >= 2 ? byNumbered(text) : null)],
    ["blank", () => (blank ? byBlank(text) : null)],
    ["lines", () => byLine(text)],
  ];

  const wanted: string[] =
    o.mode === "auto" ? tryModes.map(([k]) => k) : o.mode === "separator" ? ["separator", "blank"] : o.mode === "blank" ? ["blank", "lines"] : o.mode === "lines" ? ["lines"] : o.mode === "numbered" ? ["numbered", "blank"] : o.mode === "json" ? ["json"] : ["csv"];

  // A bracketed reference block yields its body whether there is one block or ten.
  //
  // The loop below only accepts a split that produced more than one part, which meant a single
  // `LOCATION — NAME [the prompt]` kept its label: the label is exactly what `bracketBlocks` exists to
  // drop, and it was dropped for a list of two but not for a list of one.
  const bracketed = bracket ? byBracket(text, seps) : null;

  let parts: string[] = bracketed ?? [text];
  let mode = bracketed?.length ? "separator" : "single";
  for (const key of wanted) {
    if (mode === "separator") break;
    const fn = tryModes.find(([k]) => k === key)?.[1];
    if (!fn) continue;
    const res = fn();
    if (res && res.filter((x) => x.trim()).length > (o.mode === "lines" || o.mode === "blank" ? 0 : 1)) {
      parts = res;
      mode = key;
      break;
    }
  }

  let prompts = parts.map((p) => clean(p, o)).filter(Boolean);
  const before = prompts.length;
  if (o.dedupe) {
    const seen = new Set<string>();
    prompts = prompts.filter((p) => {
      const key = o.caseInsensitive ? p.toLowerCase() : p;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const dropped = before - prompts.length;
  const cap = Math.min(MAX_PROMPTS, o.limit && o.limit > 0 ? o.limit : MAX_PROMPTS);
  return { prompts: prompts.slice(0, cap), mode, dropped };
}

/** The prompt a given output index emits (index falls back to the last one that exists). */
export function promptAt(prompts: string[], index: number): string {
  if (!prompts.length) return "";
  const i = Math.min(Math.max(0, index), prompts.length - 1);
  return prompts[i];
}

export const MODE_LABEL: Record<SplitMode, string> = {
  auto: "Auto-detect",
  blank: "Blank lines",
  lines: "Each line",
  numbered: "Numbering 1. 2. 3.",
  separator: "Custom separator",
  json: "JSON array",
  csv: "CSV / TSV column",
};
