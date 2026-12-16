import { memo, useEffect, useMemo, useState } from "react";
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { Check, Copy, Download, ListOrdered, Plus, Trash2, Wand2 } from "lucide-react";
import type { FlowNode } from "../lib/types";
import { KIND_COLORS, MEDIA_COLORS, useNodeData, useStore } from "../lib/store";
import { DEFAULT_PARSE, MAX_PROMPTS, MODE_LABEL, distribute, parsePrompts, sepList, type Overflow, type ParseOpts, type SplitMode } from "../lib/prompts";
import { getDef } from "../lib/registry";
import { handleIndex } from "../lib/engine";
import { NodeShell } from "./NodeShell";
import { CaretSafeTextarea } from "./inputs";
import { Switch, cx } from "./ui";
import { TextInputPort } from "./TextInputPort";

const COLOR = "#22d3ee";

const EXAMPLES = `1. A neon-lit Tokyo street at night, rain on the pavement, cinematic
2. A hot-air balloon drifting over a lavender field at sunrise
3. Close-up of a hummingbird hovering in slow motion, shallow depth of field`;

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      className="nodrag flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-[10px] text-mute transition hover:bg-panel2 hover:text-ink"
      onClick={() => onChange(!on)}
      title={`${label}: ${on ? "on" : "off"}`}
    >
      <span className="truncate">{label}</span>
      <Switch on={on} onChange={onChange} color={COLOR} />
    </button>
  );
}

export const ParserNode = memo(function ParserNode({ id, data, selected }: NodeProps<FlowNode>) {
  const upd = useStore((s) => s.updateData);
  const toast = useStore((s) => s.toast);
  // Text and parse come from the live store, not the `data` prop: this node subscribes to the
  // whole nodes array (for wired handles), so it re-renders every keystroke — and ReactFlow's
  // `data` prop lags one render behind (xyflow #5504), which makes a prop-bound textarea rewrite
  // the DOM and throw the caret to the end on every letter.
  const live = useNodeData(id);
  const text = String(live?.text ?? "");
  // Stable options object: own memo keyed on the stored value, so the parse
  // memo below can depend on it directly (no JSON.stringify-in-deps).
  const parse: ParseOpts = useMemo(() => ({ ...DEFAULT_PARSE, ...(live?.parse ?? {}) }), [live?.parse]);
  const [open, setOpen] = useState(true);
  const updateInternals = useUpdateNodeInternals();
  const { prompts, dropped } = useMemo(() => parsePrompts(text, parse), [text, parse]);
  const edges = useStore((st) => st.edges);
  const nodes = useStore((st) => st.nodes);
  // A handle exists for every prompt, and for every address already wired even if there is no prompt
  // for it yet — otherwise the node silently drops connections it is holding.
  // Derived from the same `edges` array this component already subscribes to, rather than a second
  // selector: two selectors meant the count could lag the edge by a render, and it made the value
  // impossible to test without a live subscription.
  const wiredHandles = useMemo(
    () =>
      edges.reduce((max, e) => {
        if (e.source !== id) return max;
        const m = /^out-(\d+)$/.exec(String(e.sourceHandle ?? ""));
        return m ? Math.max(max, Number(m[1]) + 1) : max;
      }, 0),
    [edges, id],
  );
  const handleCount = Math.max(prompts.length, wiredHandles);
  const overLimit = prompts.length >= Math.min(MAX_PROMPTS, parse.limit && parse.limit > 0 ? parse.limit : MAX_PROMPTS) && text.length > 0;
  const setParse = (patch: Partial<ParseOpts>) => upd(id, { parse: { ...parse, ...patch } }, `parse:${id}`);
  const collapsed = !!live?.collapsed;
  const overflow: Overflow = parse.overflow === "cycle" || parse.overflow === "clamp" ? parse.overflow : "empty";

  /** Which node each parsed prompt (handle index) is wired into — "A2E Image", "Seedance 2.5"… */
  const shared = useMemo(() => {
    const set = new Set<string>();
    for (const e of edges.filter((x) => x.source === id && handleIndex(x.sourceHandle) == null)) set.add(e.target);
    return set;
  }, [edges, id]);
  const routes = useMemo(() => {
    const map = new Map<number, { id: string; label: string; color: string }[]>();
    for (const e of edges.filter((x) => x.source === id)) {
      const idx = handleIndex(e.sourceHandle);
      const target = nodes.find((n) => n.id === e.target);
      if (!target) continue;
      const def = target.type === "model" ? getDef(target.data.modelId) : undefined;
      const label = target.data.title || def?.name || (target.type === "preview" ? "Preview" : target.type === "prompt" ? "Prompt" : "node");
      const color = target.data.color || (def?.kind === "image" ? MEDIA_COLORS.image : def?.kind === "video" ? MEDIA_COLORS.video : def?.kind === "audio" ? MEDIA_COLORS.audio : KIND_COLORS.input);
      if (idx == null) continue; // the header handle feeds everything — shown as "all"
      for (const k of [idx]) {
        const list = map.get(k) ?? [];
        if (!list.some((x) => x.id === target.id)) list.push({ id: target.id, label, color });
        map.set(k, list);
      }
    }
    return map;
  }, [edges, nodes, id]);

  // handleCount, not prompts.length: a newly wired address adds a handle without changing the prompt
  // count, and React Flow has to be told or the new handle is measured at the wrong place.
  useEffect(() => { updateInternals(id); }, [handleCount, collapsed, id, updateInternals]);
  const totalChars = prompts.reduce((a, p) => a + p.length, 0);

  const copy = (all = true) => {
    const body = all ? prompts.join("\n\n") : prompts.join(",");
    navigator.clipboard?.writeText(body);
    toast(`Copied ${prompts.length} prompt${prompts.length === 1 ? "" : "s"}`, "ok");
  };
  const save = () => {
    const blob = new Blob([prompts.join("\n\n")], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "prompts.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };

  return (
    <NodeShell
      id={id}
      selected={!!selected}
      color={COLOR}
      icon={<ListOrdered size={15} />}
      title={data.title ?? ""}
      placeholderTitle="Prompt Parser"
      sub={`${prompts.length} prompt${prompts.length === 1 ? "" : "s"}`}
      collapsed={collapsed}
      out="text"
      resize="both"
      minW={300}
      minH={160}
      fillBody
    >
      {/*
        One handle per output address. That is the parsed prompts, or the number already wired —
        whichever is larger — so a parser with three prompts feeding five nodes still shows five
        addresses instead of two dangling connections. Extra addresses repeat the prompts (see
        `distribute`), which is what makes "more nodes than prompts" a usable shape.
      */}
      {handleCount > 0 && (
        <div
          className={cx("relative", collapsed && "border-t border-line bg-panel2/40")}
          // Collapsed, these handles used to be unmounted entirely: only the header handle existed,
          // so every numbered connection had nowhere to attach and simply disappeared from the
          // canvas — the wiring looked lost even though it was intact. They are now always mounted,
          // and collapsed gets a compact strip tall enough to hold them at separate heights.
          style={collapsed ? { height: 14 + handleCount * 18 } : undefined}
        >
          {Array.from({ length: handleCount }, (_, i) => {
            // What this address actually carries — the same function the request builder uses, so the
            // label cannot disagree with what gets sent. With the default, an address past the end is
            // empty on purpose, and its node is skipped rather than filled with a prompt it was not
            // given.
            const p = distribute(prompts, i, overflow);
            const empty = prompts.length > 0 && i >= prompts.length && p === "";
            const repeated = !empty && prompts.length > 0 && i >= prompts.length;
            const top = collapsed ? 12 + i * 18 : 24 + i * 18;
            return (
              <div key={i} className="contents">
                {collapsed && (
                  <span
                    className="pointer-events-none absolute left-2 right-1 flex items-center gap-1.5 text-[9px] leading-[18px]"
                    style={{ top: top - 9 }}
                    title={p || "no prompt parsed for this address yet"}
                  >
                    <span className={cx("font-mono", empty ? "text-warn" : repeated ? "text-mute/60" : "text-info")}>{String(i + 1).padStart(2, "0")}</span>
                    <span className={cx("truncate", empty ? "text-warn/85" : repeated ? "text-mute/50" : "text-mute")}>
                      {p || <em className="not-italic opacity-70" data-empty="1">no prompt — skipped</em>}
                    </span>
                  </span>
                )}
                <Handle
                  id={`out-${i}`}
                  type="source"
                  position={Position.Right}
                  className="a2e-handle"
                  style={{ background: empty ? "#f59e0b" : MEDIA_COLORS.text, top, opacity: repeated ? 0.55 : 1 }}
                  title={`${empty ? `Address ${i + 1}: no prompt — the node here is skipped` : `Prompt ${i + 1}${repeated ? ` (repeats #${(i % prompts.length) + 1})` : ""}: ${p.slice(0, 60)}`} · double-click to list compatible nodes`}
                />
              </div>
            );
          })}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col px-2.5 pt-1.5">
        <div className="relative flex min-h-0 flex-1 flex-col">
          <TextInputPort
            nodeId={id}
            portId="in"
            label="Extra text"
            hint={`Connect a Prompt node here and its text is added to the list before parsing · Split into ${prompts.length || "—"} output${prompts.length === 1 ? "" : "s"}`}
          />
          <CaretSafeTextarea
            className="a2e-field nodrag nowheel min-h-[96px] flex-1 resize-none leading-relaxed"
            placeholder={"Paste several prompts here — one per line, or separated by blank lines, numbers or ---\n\n" + EXAMPLES}
            value={text}
            onValue={(v) => upd(id, { text: v }, `text:${id}`)}
          />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-mute">
          <span className={cx("rounded px-1", prompts.length ? "bg-info-soft text-info" : "")}>{prompts.length} parsed</span>
          <span>{text.length} chars</span>
          <span className="opacity-60">{totalChars} kept</span>
          {dropped > 0 && <span className="text-amber-400">{dropped} duplicate{dropped > 1 ? "s" : ""} dropped</span>}
          {overLimit && <span className="text-amber-400">capped at {prompts.length}</span>}
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="mt-1.5 flex flex-wrap items-center gap-1 px-2.5">
            <button className="nodrag flex items-center gap-1 rounded-md border border-line bg-field px-1.5 py-1 text-[10px] text-mute hover:text-ink" onClick={() => copy()} title="Copy every prompt"><Copy size={11} /> Copy all</button>
            <button className="nodrag flex items-center gap-1 rounded-md border border-line bg-field px-1.5 py-1 text-[10px] text-mute hover:text-ink" onClick={save} title="Download as .txt"><Download size={11} /> .txt</button>
            <button className="nodrag flex items-center gap-1 rounded-md border border-line bg-field px-1.5 py-1 text-[10px] text-mute hover:text-ink" onClick={() => upd(id, { parse: { ...DEFAULT_PARSE } }, `parse:${id}`)} title="Reset split rules"><Wand2 size={11} /> Auto</button>
            <span className="flex-1" />
            <button className="nodrag flex items-center gap-1 rounded-md border border-line bg-field px-1.5 py-1 text-[10px] text-mute hover:text-ink" onClick={() => setOpen(!open)}>
              {open ? "Hide list" : "Show list"}
            </button>
          </div>

          <div className="mt-1.5 grid grid-cols-2 gap-1.5 border-t border-line px-2.5 py-2">
            <label className="col-span-2 text-[10px] font-semibold uppercase tracking-wider text-mute">
              Split by
              <select className="a2e-field nodrag mt-1" value={parse.mode} onChange={(e) => setParse({ mode: e.target.value as SplitMode })}>
                {(Object.keys(MODE_LABEL) as SplitMode[]).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
              </select>
            </label>
            {parse.mode === "separator" && (
              <label className="col-span-2 text-[10px] font-semibold uppercase tracking-wider text-mute">
                Separator
                <input
                  className="a2e-field nodrag mt-1 font-mono"
                  placeholder="---  or  ###  or  \\n"
                  value={parse.separator ?? ""}
                  onChange={(e) => setParse({ separator: e.target.value })}
                />
                {sepList(parse.separator).length > 1 && <span className="mt-1 block font-normal normal-case text-mute opacity-70">{sepList(parse.separator).length} separators — any of them splits</span>}
              </label>
            )}
            {parse.mode === "separator" && sepList(parse.separator).length > 0
              && sepList(parse.separator).every((x) => x === "[" || x === "{") && (
              <div className="col-span-2">
                <Toggle
                  label="Bracketed blocks"
                  on={parse.bracketBlocks ?? true}
                  onChange={(v) => setParse({ bracketBlocks: v })}
                />
                <p className="mt-0.5 px-1.5 text-[9px] leading-snug text-mute opacity-70">
                  Keeps only the text inside each bracket, so a label like “LOCATION — NAME” before it
                  is dropped instead of being sent as part of the prompt. Turn off to keep the labels.
                </p>
              </div>
            )}
            <Toggle label="# comments" on={!!parse.hashComments} onChange={(v) => setParse({ hashComments: v })} />
            <Toggle label="// comments" on={!!parse.slashComments} onChange={(v) => setParse({ slashComments: v })} />
            <Toggle label="Strip bullets" on={!!parse.stripBullets} onChange={(v) => setParse({ stripBullets: v })} />
            <Toggle label="One-line join" on={!!parse.joinLines} onChange={(v) => setParse({ joinLines: v })} />
            <Toggle label="De-duplicate" on={!!parse.dedupe} onChange={(v) => setParse({ dedupe: v })} />
            <Toggle label="Ignore case" on={!!parse.caseInsensitive} onChange={(v) => setParse({ caseInsensitive: v })} />
            <label className="col-span-2 text-[10px] font-semibold uppercase tracking-wider text-mute">
              Extra nodes, no prompt
              <select className="a2e-field nodrag mt-1" value={overflow} onChange={(e) => setParse({ overflow: e.target.value as Overflow })}>
                <option value="empty">Leave them empty (skip the node)</option>
                <option value="cycle">Repeat prompts 1, 2, 3…</option>
                <option value="clamp">Repeat the last prompt</option>
              </select>
              <span className="mt-1 block font-normal normal-case tracking-normal text-mute opacity-70">
                {overflow === "empty"
                  ? `Nodes past #${prompts.length || "—"} get nothing and are skipped, so you pay only for the ${prompts.length || 0} prompt${prompts.length === 1 ? "" : "s"} written.`
                  : overflow === "cycle"
                    ? "Every wired node runs, cycling through the list — each repeat may incur another usage charge."
                    : "Every wired node runs, using the last prompt — each repeat may incur another usage charge."}
              </span>
            </label>
            <label className="col-span-2 flex items-center justify-between gap-2 px-1.5 text-[10px] text-mute">
              <span>Max prompts</span>
              <input
                className="a2e-field nodrag !h-[26px] !w-16 text-center font-mono"
                type="number" min={0} max={MAX_PROMPTS} placeholder="all"
                value={parse.limit ?? 0}
                onChange={(e) => setParse({ limit: Math.max(0, Math.min(MAX_PROMPTS, Number(e.target.value) || 0)) })}
              />
            </label>
          </div>

          {open && (
            <div className="max-h-[240px] overflow-y-auto border-t border-line px-2.5 py-2">
              {prompts.length === 0 ? (
                <div className="rounded-lg border border-dashed border-line py-4 text-center text-[11px] text-mute">Paste prompts above — they appear here as separate outputs.</div>
              ) : (
                <ol className="space-y-1">
                  {prompts.map((p, i) => {
                    const route = routes.get(i);
                    const showRoutes = routes.size > 0 || shared.size > 0;
                    return (
                    <li key={i} className="group flex items-start gap-1.5 rounded-md border border-line bg-field px-1.5 py-1">
                      <span className="mt-px font-mono text-[9px] text-cyan-400" title={`Source handle #${i + 1}`}>{String(i + 1).padStart(2, "0")}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] text-ink" title={p}>{p}</span>
                        {showRoutes && (
                          <span className="mt-0.5 flex flex-wrap items-center gap-1">
                            {(route ?? []).map((r) => (
                              <span key={r.id} className="rounded px-1 text-[9px] font-medium" style={{ background: `${r.color}22`, color: r.color }} title={`Prompt ${i + 1} → ${r.label}`}>{r.label}</span>
                            ))}
                            {shared.size > 0 && <span className="rounded bg-panel2 px-1 text-[9px] text-mute" title="This node's header handle is connected — every prompt is also sent there">all</span>}
                            {!route && shared.size === 0 && <span className="text-[9px] text-amber-400/80" title="Drag this row's numbered handle on the right edge into a node">unrouted</span>}
                          </span>
                        )}
                      </span>
                      <button
                        className="nodrag shrink-0 text-mute opacity-0 transition hover:text-ink group-hover:opacity-100"
                        title="Copy this prompt"
                        onClick={() => { navigator.clipboard?.writeText(p); toast(`Prompt ${i + 1} copied`, "ok"); }}
                      ><Copy size={10} /></button>
                      <button
                        className="nodrag shrink-0 text-mute opacity-0 transition hover:text-red-400 group-hover:opacity-100"
                        title="Remove this prompt"
                        onClick={() => {
                          const kept = prompts.filter((_, j) => j !== i);
                          upd(id, { text: kept.join("\n\n"), parse: { ...parse, mode: parse.mode === "auto" ? "blank" : parse.mode } }, `text:${id}`);
                        }}
                      ><Trash2 size={10} /></button>
                    </li>
                    );
                  })}
                </ol>
              )}
              {prompts.length > 0 && (
                <p className="mt-1.5 text-[10px] leading-snug text-mute">
                  Drag from the <b className="text-ink">numbered handles</b> on the right edge (one per prompt) into different model nodes, or wire the header handle into one node to send every prompt.
                </p>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5 rounded-b-2xl border-t border-line bg-panel2/60 px-2.5 py-1.5">
            <button
              className="nodrag flex items-center gap-1 rounded-md border border-line bg-field px-1.5 py-1 text-[10px] text-mute hover:text-ink"
              onClick={() => upd(id, { text: (text ? text + "\n\n" : "") + "" }, `text:${id}`)}
              title="Add a separator line for the next prompt"
            >
              <Plus size={11} /> Blank line
            </button>
            <span className="flex-1" />
            <span className="flex items-center gap-1 text-[10px]" style={{ color: prompts.length ? "#34d399" : "#8a93a8" }}>
              {prompts.length ? <><Check size={11} /> ready</> : "no prompts yet"}
            </span>
          </div>
        </>
      )}
    </NodeShell>
  );
});

export const PARSER_COLOR = COLOR;
export const PARSER_KIND_COLOR = KIND_COLORS.input;
