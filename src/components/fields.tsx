import { useState } from "react";
import { Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import type { Field, Opt, Params } from "../lib/types";
import { rv } from "../lib/registry/helpers";
import { a2e } from "../lib/api";
import { useStore } from "../lib/store";
import { CaretSafeInput, CaretSafeTextarea } from "./inputs";
import { Switch, cx } from "./ui";

const voiceCache: Record<string, Opt[]> = {};
function flatten(nodes: any[], trail: string[] = []): Opt[] {
  const out: Opt[] = [];
  for (const n of nodes ?? []) {
    if (n.children?.length) out.push(...flatten(n.children, [...trail, n.label]));
    else if (n.value) out.push({ value: String(n.value), label: [...trail.slice(-1), n.label].filter(Boolean).join(" · ") });
  }
  return out;
}

function VoicePicker({ value, params, onChange }: { value: string; params: Params; onChange: (v: string) => void }) {
  const loc = `${params.country || "en"}-${params.region || "US"}`;
  const [opts, setOpts] = useState<Opt[]>(voiceCache[loc] ?? []);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const S = useStore.getState();
    if (!S.apiKeySet) { S.set({ modal: "key" }); return; }
    setBusy(true);
    try {
      const r = await a2e("/v1/anchor/voice_list", { method: "POST", body: { country: params.country || "en", region: params.region || "US", voice_map_type: loc } });
      const list = flatten(r.data);
      voiceCache[loc] = list;
      setOpts(list);
      S.toast(list.length ? `Loaded ${list.length} voices` : "No voices found for this locale", list.length ? "ok" : "info");
    } catch (e: any) {
      S.toast(e.message, "err");
    }
    setBusy(false);
  };
  const all = value && !opts.some((o) => o.value === value) ? [{ value, label: `Voice ${value.slice(-6)}` }, ...opts] : opts;
  return (
    <div className="flex gap-1.5">
      <select className="a2e-field nodrag" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{opts.length ? "— choose a voice —" : "Load voices →"}</option>
        {all.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <button type="button" onClick={load} className="nodrag grid h-[30px] w-[30px] shrink-0 place-items-center rounded-lg border border-line bg-field text-mute hover:text-ink" title={`Load voices for ${loc}`}>
        {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
      </button>
    </div>
  );
}

function Shots({ value, max, onChange }: { value: { prompt: string; duration: string }[]; max: number; onChange: (v: any[]) => void }) {
  const set = (i: number, patch: object) => onChange(value.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <div className="space-y-1.5">
      {value.map((s, i) => (
        <div key={i} className="flex items-start gap-1.5">
          <span className="mt-1.5 w-4 text-[10px] font-semibold text-mute">{i + 1}</span>
          <CaretSafeTextarea className="a2e-field nodrag nowheel min-h-[44px] flex-1 resize-none" maxLength={512} placeholder="Shot prompt…" value={s.prompt} onValue={(v) => set(i, { prompt: v })} />
          <CaretSafeInput className="a2e-field nodrag !w-12 text-center" type="number" min={1} max={15} value={s.duration} onValue={(v) => set(i, { duration: v })} title="seconds" />
          <button type="button" aria-label={`Remove shot ${i + 1}`} className="nodrag mt-1 text-mute hover:text-red-400" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 size={13} /></button>
        </div>
      ))}
      {value.length < max && (
        <button type="button" onClick={() => onChange([...value, { prompt: "", duration: "3" }])} className="nodrag flex items-center gap-1 text-[11px] text-mute hover:text-ink">
          <Plus size={12} /> Add shot
        </button>
      )}
    </div>
  );
}

export function FieldInput({ field, params, onChange, mark }: { field: Field; params: Params; onChange: (patch: Params) => void; mark?: { status: "applied" | "conflict" | "unsupported"; asked: string; value?: string | number } }) {
  const locked = field.disabled?.(params) ?? false;
  const hint = rv(field.hint, params);
  const v = locked && field.disabledValue !== undefined
    ? field.disabledValue
    : mark?.status === "applied" && mark.value !== undefined
      ? mark.value
      : params[field.key];
  const set = (x: any) => onChange({ [field.key]: x });
  let control: React.ReactNode = null;
  switch (field.type) {
    case "select": {
      const opts = rv(field.options, params) ?? [];
      const sv = String(v ?? "");
      const missing = sv !== "" && !opts.some((o) => o.value === sv);
      control = (
        <select className="a2e-field nodrag" value={sv} onChange={(e) => set(e.target.value)}>
          {missing && <option value={sv} disabled>{sv} (unsupported)</option>}
          {opts.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      );
      break;
    }
    case "slider": {
      const lo = rv(field.min, params) ?? 0, hi = rv(field.max, params) ?? 100;
      control = (
        <div className="flex items-center gap-2">
          <input
            type="range"
            className="a2e-range nodrag nowheel w-full"
            min={lo}
            max={hi}
            step={field.step ?? 1}
            value={Number.isFinite(Number(v)) ? Number(v) : lo}
            onChange={(e) => set(Number(e.target.value))}
            onInput={(e) => set(Number((e.target as HTMLInputElement).value))}
            aria-label={field.label}
          />
          {/* Typing a value should always work, even if a drag is fiddly. */}
          <CaretSafeInput
            type="number"
            className="a2e-field nodrag h-6 !w-14 shrink-0 px-1 text-right font-mono text-[11px]"
            min={lo}
            max={hi}
            step={field.step ?? 1}
            value={String(Number.isFinite(Number(v)) ? Number(v) : lo)}
            onValue={(x) => set(Math.min(hi, Math.max(lo, Number(x) || lo)))}
            title={field.unit ? `seconds (${field.unit})` : field.label}
          />
        </div>
      );
      break;
    }
    case "number":
      control = <CaretSafeInput type="number" className="a2e-field nodrag" value={String(v ?? "")} min={rv(field.min, params)} max={rv(field.max, params)} step={field.step} placeholder={field.placeholder ?? "auto"} onValue={set} />;
      break;
    case "text":
      control = <CaretSafeInput type="text" className="a2e-field nodrag" value={String(v ?? "")} placeholder={field.placeholder} onValue={set} />;
      break;
    case "textarea":
      control = <CaretSafeTextarea className="a2e-field nodrag nowheel min-h-[40px] resize-none" value={String(v ?? "")} placeholder={field.placeholder} onValue={set} />;
      break;
    case "toggle":
      control = (
        <div className="flex min-h-[26px] items-center gap-2">
          <Switch on={!!v} onChange={set} color="var(--nc)" disabled={locked} label={field.label} />
          {hint && <span className="min-w-0 text-[10px] leading-tight text-mute">{hint}</span>}
        </div>
      );
      break;
    case "shots":
      control = <Shots value={v ?? []} max={Number(rv(field.max, params) ?? 6)} onChange={set} />;
      break;
    case "voice":
      control = <VoicePicker value={v ?? ""} params={params} onChange={set} />;
      break;
  }
  return (
    <div className={cx(field.full || field.type === "textarea" || field.type === "shots" || field.type === "slider" ? "col-span-2" : "", locked && "opacity-45")} title={hint}>
      <div className="mb-0.5 flex min-w-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-mute">
        <span className="shrink-0">{field.label}</span>
        {hint && field.type !== "toggle" && <span className="min-w-0 truncate font-normal normal-case tracking-normal opacity-60">· {hint}</span>}
        {/* The control's own mark, so a value that came from the prompt is visible where the value
            is — not only in the strip below it. A refusal is marked too, because "the prompt asked
            for 8K and this stayed at 2K" is exactly what must not be silent. */}
        {mark && (
          <span
            className={cx(
              "ml-auto shrink-0 rounded px-1 py-px font-mono text-[8px] normal-case tracking-normal",
              mark.status === "applied" ? "bg-ok-soft text-ok"
                : "bg-warn-soft text-warn",
            )}
            title={mark.status === "applied" ? `Set from the prompt: ${mark.asked}` : `The prompt asks for ${mark.asked}; this node keeps its own value`}
          >
            {mark.status === "applied" ? `prompt ${mark.asked}` : `asked ${mark.asked}`}
          </span>
        )}
      </div>
      {control}
    </div>
  );
}
