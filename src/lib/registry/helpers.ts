import type { Dyn, Field, Opt, Params, Port } from "../types";
import { durationsFor } from "../videoDurations";

export const o = (...v: (string | [string, string])[]): Opt[] =>
  v.map((x) => (typeof x === "string" ? { value: x, label: x } : { value: x[0], label: x[1] }));

export const secs = (a: number, b: number): Opt[] =>
  Array.from({ length: b - a + 1 }, (_, i) => ({ value: String(a + i), label: `${a + i}s` }));

type More = Partial<Field>;
export const sel = (key: string, label: string, options: Dyn<Opt[]>, def: string, more: More = {}): Field => ({
  key, label, type: "select", options, def, ...more,
});
/** A duration select limited to the segments the model actually bills. */
export const dur = (modelId: string, max: Dyn<number>, def: number, more: More = {}): Field => ({
  key: "duration",
  label: "Duration",
  type: "select",
  options: (p: Params) => {
    const hi = typeof max === "function" ? (max as (p: Params) => number)(p) : max;
    return durationsFor(modelId, hi).map((d) => ({ value: String(d), label: `${d}s` }));
  },
  def,
  ...more,
});
export const sld = (key: string, label: string, min: Dyn<number>, max: Dyn<number>, def: number, more: More = {}): Field => ({
  key, label, type: "slider", min, max, step: 1, def, ...more,
});
export const num = (key: string, label: string, def: any, more: More = {}): Field => ({
  key, label, type: "number", def, ...more,
});
export const tog = (key: string, label: string, def: boolean, more: More = {}): Field => ({
  key, label, type: "toggle", def, ...more,
});
export const txt = (key: string, label: string, more: More = {}): Field => ({
  key, label, type: "text", def: "", ...more,
});
export const area = (key: string, label: string, more: More = {}): Field => ({
  key, label, type: "textarea", def: "", full: true, ...more,
});

type PMore = Partial<Port>;
export const pPrompt = (more: PMore = {}): Port => ({
  id: "prompt", type: "text", label: "Prompt", max: 99, textKey: "prompt", ...more,
});
export const pImg = (id: string, label: string, max: Dyn<number>, more: PMore = {}): Port => ({
  id, type: "image", label, max, ...more,
});
export const pVid = (id: string, label: string, max: Dyn<number>, more: PMore = {}): Port => ({
  id, type: "video", label, max, ...more,
});
export const pAud = (id: string, label: string, max: Dyn<number>, more: PMore = {}): Port => ({
  id, type: "audio", label, max, ...more,
});

/** A text port: prompts, id lists — joins upstream text with newlines. */
export const pTxt = (id: string, label: string, max: Dyn<number>, more: PMore = {}): Port => ({
  id, type: "text", label, max, ...more,
});

export const split = (s?: string): string[] =>
  (s || "").split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);

export const rv = <T,>(v: Dyn<T> | undefined, p: Params): T | undefined =>
  typeof v === "function" ? (v as (p: Params) => T)(p) : v;

export const clean = (obj: any): any => {
  if (Array.isArray(obj)) return obj.map(clean);
  if (obj && typeof obj === "object") {
    const r: any = {};
    for (const k of Object.keys(obj)) {
      const v = clean(obj[k]);
      if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) continue;
      if (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0) continue;
      r[k] = v;
    }
    return r;
  }
  return obj;
};

export const RATIOS = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"];
