import { memo, useEffect, useMemo, useState } from "react";
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { MinusCircle, AlertTriangle, AudioLines, ChevronDown, ChevronsRight, Film, Image as ImageIcon, Link2, Loader2, Play, RotateCcw, Square, Star, Wrench, X } from "lucide-react";
import type { FlowNode, ModelDef, Params, Port } from "../lib/types";
import { KIND_COLORS, MEDIA_COLORS, feedsPreview, useStore } from "../lib/store";
import { getDef, normalizeParams, portMax, portMin, visiblePorts } from "../lib/registry";
import { rv } from "../lib/registry/helpers";
import { decideApproval, handleIndex, outputCount, outputsOf, rerunFrom, rerunNode, runNode, stopNode } from "../lib/engine";
import { enhanceModelPrompt, isPositivePromptKey } from "../lib/enhance";
import { EnhanceButton } from "./EnhanceButton";
import { CostBadge, CostBasis } from "./CostBadge";
import { hasDroppedUrl, readDroppedUrl } from "../lib/media";
import { NodeShell } from "./NodeShell";
import { exactModelName } from "../lib/modelName";
import { formatUsd, gatewayCoinsToUsd } from "../lib/usdPricing";
import { FieldInput } from "./fields";
import { limitPorts, namedField, textLengths, textLimits, type TextLimit, type Over } from "../lib/limits";
import { buildRequest, textAt } from "../lib/build";
import { promptSpecs, type PromptSpec } from "../lib/nodeSpecs";
import { SpecStrip } from "./SpecStrip";
import { ResultView } from "./MediaView";
import { CaretSafeTextarea } from "./inputs";
import { cx } from "./ui";
import { apiGateway, apiGatewayLabel, featurePricing, readCachedPrices, type PriceTable } from "../lib/api";
import { isProviderPricedField, providerAwareFields } from "../lib/providerPricing";
import { useKeyProfiles } from "./useKeyProfiles";

export const KIND_ICON = { video: Film, image: ImageIcon, audio: AudioLines, tool: Wrench } as const;

function connKey(s: { edges: { id: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }[]; nodes: FlowNode[] }, nodeId: string, port: Port) {
  const want = Array.isArray(port.type) ? port.type : [port.type];
  return s.edges
    .filter((e) => e.target === nodeId && e.targetHandle === port.id)
    .map((e) => {
      const n = s.nodes.find((x) => x.id === e.source);
      const title = n?.data.title || (n?.type === "model" ? getDef(n.data.modelId)?.name : n?.type === "media" ? `${n.data.media} set` : n?.type === "character" ? "Character profile" : n?.type === "prompt" ? "Prompt" : "Preview") || "?";
      const outs = outputsOf(e.source).filter((r) => want.includes(r.type));
      const thumb = outs.find((r) => r.type === "image")?.url ?? "";
      const idx = handleIndex(e.sourceHandle);
      const cnt = idx != null ? 1 : n?.type === "parser" ? Math.max(1, outputCount(e.source)) : outs.length || (n?.type === "prompt" ? 1 : 0);
      return [e.id, e.source, title, cnt, thumb, idx ?? ""].join("\u0001");
    })
    .join("\n");
}

function PortRow({ nodeId, port, params, manual, collapsed, showHints, onParams, onManual, limits, lens, bound }: {
  nodeId: string; port: Port; params: Params; manual: string; collapsed: boolean; showHints: boolean;
  onParams: (p: Params) => void; onManual: (v: string) => void;
  /** Documented limits for this node; `lens` is what would be sent, keyed the same way. */
  limits: { key: string; max: number }[]; lens: Record<string, number>;
  /** Limits the build itself attributed to this box, which wins over matching on the name. */
  bound?: TextLimit;
}) {
  // A nested path (`input.prompt`) still belongs to this box: compare on the last segment.
  const lim = port.textKey ? bound ?? limits.find((l) => l.key === port.textKey || l.key.endsWith(`.${port.textKey}`)) : undefined;
  const len = lim ? lens[lim.key] ?? lens[port.textKey ?? ""] ?? 0 : 0;
  const isOver = !!lim && len > lim.max;
  const key = useStore((s) => connKey(s, nodeId, port));
  const conns = useMemo(() => (key ? key.split("\n").map((l) => { const [eid, sid, title, cnt, thumb, idx] = l.split("\u0001"); return { eid, sid, title, cnt: Number(cnt), thumb, idx: idx === "" || idx == null ? null : Number(idx) }; }) : []), [key]);
  const [open, setOpen] = useState(false);
  const types = Array.isArray(port.type) ? port.type : [port.type];
  const isText = types[0] === "text";
  const max = portMax(port, params), min = portMin(port, params);
  const manualN = manual.split(/\s+/).filter(Boolean).length;
  const total = conns.reduce((a, c) => a + c.cnt, 0) + (isText ? 0 : manualN);
  const bad = total > max || (min > 0 && total < min && !isText);
  const hc = MEDIA_COLORS[types[0]];
  const hideInlineText = !!port.textKey && conns.length > 0;
  const localText = port.textKey ? String(params[port.textKey] ?? "").trim() : "";
  return (
    <div className="relative">
      <div className="relative flex items-center gap-1.5 px-2.5 py-0.5">
        <Handle
          type="target"
          id={port.id}
          position={Position.Left}
          className="a2e-handle"
          style={{ background: hc }}
          title="Drag to connect · double-click to list compatible nodes"
        />
        <span className="text-[11px] font-medium">{port.label}</span>
        {min > 0 && <span className="text-[10px] text-red-400">*</span>}
        <span className="rounded px-1 text-[9px] font-semibold uppercase" style={{ background: `${hc}22`, color: hc }}>{types.join(" / ")}</span>
        <span className="flex-1" />
        {!collapsed && hideInlineText && lim && (
          <span className={cx("flex items-center gap-1 font-mono text-[9px]", isOver ? "text-amber-400" : "text-mute")}>
            {isOver && <AlertTriangle size={9} />}
            {len.toLocaleString()} / {lim.max.toLocaleString()}
          </span>
        )}
        {!isText && (max > 1 || max === 99) && (
          <span className={cx("font-mono text-[10px]", bad ? "text-red-400" : "text-mute")}>{total}/{max === 99 ? "∞" : max}</span>
        )}
        {!isText && !collapsed && (
          <button className="nodrag flex items-center gap-0.5 text-[10px] text-mute hover:text-ink" onClick={() => setOpen(!open)} title="Paste URLs directly">
            <Link2 size={11} /> URL
          </button>
        )}
      </div>
      {!collapsed && showHints && rv(port.hint, params) && <div className="px-2.5 pb-0.5 text-[10px] leading-snug text-mute">{rv(port.hint, params)}</div>}
      {conns.length > 0 && (
        <div className="flex flex-wrap gap-1 px-2.5 pb-1">
          {conns.map((c, i) => (
            <div key={c.eid} className="flex items-center gap-1 rounded-md border border-line bg-field py-0.5 pl-1 pr-0.5 text-[10px]">
              <span className="font-mono text-mute">#{i + 1}</span>
              {/* c.thumb is conditional; the img below is runtime-sized canvas media. */}
              {c.thumb && (
                // eslint-disable-next-line @next/next/no-img-element -- tiny model thumbnails from remote URLs; next/image buys nothing here
                <img src={c.thumb} alt="" className="h-4 w-4 rounded-sm object-cover" />
              )}
              <span className="max-w-[96px] truncate">{c.title}</span>
              {c.idx != null && <span className="rounded bg-cyan-500/15 px-1 font-mono text-[9px] text-cyan-300" title="This edge carries parsed prompt (index)">#{c.idx + 1}</span>}
              {c.cnt > 1 && <span className="font-mono text-mute">×{c.cnt}</span>}
              {c.cnt === 0 && !isText && <span className="text-amber-400" title="Upstream has no output yet — will run first">·</span>}
              <button type="button" aria-label={`Remove connection from ${c.title}`} className="nodrag grid h-4 w-4 place-items-center rounded text-mute hover:bg-red-500/20 hover:text-red-400" onClick={() => useStore.getState().deleteEdge(c.eid)}><X size={9} /></button>
            </div>
          ))}
        </div>
      )}
      {!collapsed && hideInlineText && localText && (
        <div className="flex items-center justify-between gap-2 px-2.5 pb-1 text-[10px] text-mute">
          <span className="truncate">+{localText.length.toLocaleString()} local chars appended</span>
          <button
            type="button"
            className="nodrag shrink-0 underline-offset-2 hover:text-ink hover:underline"
            onClick={() => onParams({ [port.textKey!]: "" })}
          >
            Clear
          </button>
        </div>
      )}
      {!collapsed && port.textKey && !hideInlineText && (
        <div className="px-2.5 pb-1.5">
          <CaretSafeTextarea
            className="a2e-field nodrag nowheel min-h-[42px] resize-y leading-relaxed"
            placeholder={port.placeholder ?? "Describe what you want…"}
            value={params[port.textKey] ?? ""}
            onValue={(v) => onParams({ [port.textKey!]: v })}
          />
          {/* The limit is shown only where the provider publishes one, and it counts what will be
              sent — wired text included — not just what is in this box. A counter that read the box
              alone would reassure someone whose prompt node is the thing that is too long. */}
          <div className="mt-1 flex items-center justify-between gap-1">
            {isPositivePromptKey(port.textKey) && <EnhanceButton onClick={() => void enhanceModelPrompt(nodeId, port.textKey!)} />}
            {lim && (
              <span className={cx("ml-auto flex items-center gap-1 font-mono text-[9px]", isOver ? "text-amber-400" : "text-mute")}>
                {isOver && <AlertTriangle size={9} />}
                {len.toLocaleString()} / {lim.max.toLocaleString()}
              </span>
            )}
          </div>
        </div>
      )}
      {!collapsed && !isText && (open || manual) && (
        <div className="px-3 pb-2">
          <CaretSafeTextarea
            className="a2e-field nodrag nowheel min-h-[44px] resize-y font-mono text-[10px]"
            placeholder="One public URL per line"
            value={manual}
            onValue={onManual}
          />
        </div>
      )}
    </div>
  );
}

function useElapsed(active: boolean, since?: number) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [active]);
  if (!since) return "";
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function Inner({ id, data: dataProp, selected, def }: { id: string; data: Record<string, any>; selected: boolean; def: ModelDef }) {
  const updateInternals = useUpdateNodeInternals();
  const upd = useStore((s) => s.updateData);
  const updParams = useStore((s) => s.updateParams);
  const showHints = useStore((s) => s.settings.showHints);
  const compactSetting = useStore((s) => s.settings.compact);
  const defaultApiBaseUrl = useStore((s) => s.baseUrl);
  const keyProfiles = useKeyProfiles();
  const rt = useStore((s) => s.runtime[id]);
  // A connected Preview owns the display of this node's output — the card points at it instead.
  const toPreview = useStore((s) => feedsPreview(s.nodes, s.edges, id));
  const [advOpen, setAdvOpen] = useState(false);
  const [priceTable, setPriceTable] = useState<PriceTable | null>(() => readCachedPrices());

  /**
   * Live node data — never the `data` prop. This component re-renders on every keystroke (the
   * `self`/`runtime`/`feedsPreview` subscriptions all see the change) while ReactFlow's copy of
   * `data` is still one render behind (xyflow #5504 syncs the nodes prop in an effect). A prompt
   * textarea bound to that stale prop gets rewritten by React on those renders — "type one letter,
   * caret jumps to the end" — so every controlled input below reads through this store copy.
   */
  const self = useStore((s) => s.nodes.find((n) => n.id === id));
  const data = self?.data ?? dataProp;
  const selectedApiProfile = data.apiKeyProfileId ? keyProfiles.find((profile) => profile.id === data.apiKeyProfileId) : undefined;
  const providerMissing = Boolean(data.apiKeyProfileId && !selectedApiProfile);
  const providerBaseUrl = data.apiKeyProfileId ? selectedApiProfile?.baseUrl : defaultApiBaseUrl;
  const providerName = providerBaseUrl ? apiGatewayLabel(providerBaseUrl) : "";
  const providerLabel = providerMissing
    ? "API profile missing"
    : providerName
      ? `Powered by · ${providerName === "Custom API" ? providerName : providerName.toLowerCase()}`
      : undefined;
  const providerTitle = selectedApiProfile
    ? `${selectedApiProfile.name} · ${providerName}${selectedApiProfile.storage === "session" ? " · this session" : " · saved on device"}`
    : providerMissing
      ? "This node references an API profile that is not saved in this browser. Choose another profile in the Inspector."
      : providerName
        ? `Default API token · ${providerName}`
        : "No API provider selected";

  const params = normalizeParams(def, data.params);
  const gateway = providerBaseUrl ? apiGateway(providerBaseUrl) : "custom";
  useEffect(() => {
    if (gateway !== "cheapdev") { setPriceTable(null); return; }
    const cached = readCachedPrices();
    if (cached) setPriceTable(cached);
    let active = true;
    void featurePricing().then((table) => { if (active) setPriceTable(table); }).catch(() => { if (active) setPriceTable(null); });
    return () => { active = false; };
  }, [gateway, providerBaseUrl]);
  const fields = useMemo(
    () => providerAwareFields(def, params, gateway, priceTable, data.manual ?? {}),
    [def, params, gateway, priceTable, data.manual],
  );
  useEffect(() => {
    const patch: Record<string, any> = {};
    for (const field of fields) {
      if (!isProviderPricedField(field)) continue;
      const options = typeof field.options === "function" ? field.options(params) : field.options ?? [];
      if (options.length && !options.some((option) => option.value === String(params[field.key]))) patch[field.key] = options[0].value;
    }
    if (Object.keys(patch).length) updParams(id, patch);
  }, [fields, params, id, updParams]);
  const color: string = data.color || KIND_COLORS[def.kind];
  const ports = visiblePorts(def, params);

  const main = fields.filter((f) => !f.adv);
  const adv = fields.filter((f) => f.adv);
  const collapsed = !!data.collapsed;
  const nodeAccessibleName = String(data.title || def.name);
  const runStateLabel: Record<string, string> = { queued: "queued", awaitingApproval: "awaiting approval", submitting: "submitting", uploading: "uploading", processing: "generating", resuming: "resuming", done: "completed", skipped: "skipped", error: "failed" };
  const runAnnouncement = rt && rt.status !== "idle" ? `${nodeAccessibleName}: ${runStateLabel[rt.status] ?? rt.status}${rt.status === "error" && rt.error ? `. ${rt.error}` : ""}` : "";
  // "resuming" counts as running: the task is live on A2E and the node must not look idle.
  const running = !!rt && ["queued", "awaitingApproval", "submitting", "uploading", "processing", "resuming"].includes(rt.status);
  const elapsed = useElapsed(running, rt?.startedAt);
  const Icon = KIND_ICON[def.kind];
  const portsKey = ports.map((p) => p.id).join(",");
  /**
   * Over the limit right now, before anything runs.
   *
   * The build refuses the request, so without this the first sign of trouble is a failed run after
   * the user has wired and typed everything. It is a warning, not a block: the same box may be a
   * paragraph they are still cutting down.
   */
  // One reading of the limits, used by the counter under each box and by the warning strip, so the
  // two can never disagree about whether the node is over.
  const { limits, lens, over } = useMemo(() => {
    const ls = textLimits(def, params);
    if (!ls.length) return { limits: [], lens: {} as Record<string, number>, over: [] };
    const ln = (self ? textLengths(self, def) : {}) as Record<string, number>;
    const byKey = new Map(ls.map((l) => [l.key, l]));
    const flagged: Over[] = [];
    for (const [key, used] of Object.entries(ln)) {
      const l = byKey.get(key);
      if (l && used > l.max) flagged.push({ key, used, max: l.max, excess: used - l.max, source: l.source, truncates: !!l.truncates });
    }
    return { limits: ls, lens: ln, over: flagged };
  }, [self, def, params]);

  /**
   * A limit that lives inside the body but not in a box — a storyboard shot — cannot be read from the
   * node's own fields. Nothing here edits a shot's prompt, so the only way to see it before the run is
   * to build a preview request, which costs nothing and measures the body the run would send.
   */
  /**
   * A limit whose key is not its box's key. The build is asked which box a limit lands on, once per
   * node, and only when a name match failed — otherwise a model like Motion Transfer counts under a
   * box that sends something else and stays silent on the one that carries the text.
   */
  const bound = useMemo(() => {
    const onABox = (key: string) => ports.some((p) => p.textKey && (key === p.textKey || key.endsWith(`.${p.textKey}`)));
    const unmatched = limits.some((l) => !l.key.includes("[]") && !onABox(l.key));
    if (!unmatched || !self) return {} as Record<string, TextLimit>;
    return limitPorts(self, def);
  }, [limits, ports, self, def]);

  const bodyOver = limits.some((l) => l.key.includes("[]"));
  const [bodyFlags, setBodyFlags] = useState<Over[]>([]);
  const paramsKey = JSON.stringify(params);
  useEffect(() => {
    if (!bodyOver) { setBodyFlags([]); return; }
    let live = true;
    buildRequest(id, true).then((r) => { if (live) setBodyFlags(r.over.filter((o) => o.key.includes("[]"))); }).catch(() => { if (live) setBodyFlags([]); });
    return () => { live = false; };
  }, [bodyOver, id, paramsKey]);

  useEffect(() => { updateInternals(id); }, [portsKey, collapsed, id, updateInternals]);

  /**
   * What the prompt feeding this node asks for — recomputed from the graph, not stored.
   *
   * Storing it would let the badge outlive the text that produced it, and a settings row that stays
   * after the phrase was edited away is worse than none. The prompt is assembled exactly as the build
   * assembles it (`textAt` over the prompt port's wires), so this reads the sentence that will be
   * sent. Depend on the node's own data and edges rather than on a sig string: both are stable
   * references here, and the selector below returns a primitive.
   */
  const promptSig = useStore((s) => {
    const p = visiblePorts(def, normalizeParams(def, s.nodes.find((n) => n.id === id)?.data.params)).find((x) => x.id === "prompt");
    if (!p) return "";
    return s.edges.filter((e) => e.target === id && e.targetHandle === p.id).map((e) => textAt(e.source, handleIndex(e.sourceHandle) ?? 0)).join("\n");
  });
  const pinnedKey = Array.isArray(data.pinned) ? (data.pinned as string[]).join(",") : "";
  const specs = useMemo<PromptSpec[]>(
    () => (promptSig ? promptSpecs(def, params, promptSig, pinnedKey ? pinnedKey.split(",") : undefined) : []),
    [def, params, promptSig, pinnedKey],
  );
  /** Field key → its mark, so the control shows where its value came from. */
  const marks = useMemo(() => {
    const m: Record<string, { status: PromptSpec["status"]; asked: string; value?: string | number }> = {};
    for (const s of specs) if (s.field) m[s.field] = { status: s.status, asked: s.asked, value: s.value };
    return m;
  }, [specs]);

  const setManual = (pid: string, v: string) => upd(id, { manual: { ...(data.manual ?? {}), [pid]: v } }, `manual:${id}:${pid}`);
  /**
   * Drop a file from History onto the node: it fills the first empty port that accepts that
   * kind of file, which is the same slot a pasted URL would fill. Without this, reusing a
   * finished image meant copying its URL by hand.
   */
  const [dropHint, setDropHint] = useState(false);
  const onDropFile = (e: React.DragEvent) => {
    const dropped = readDroppedUrl(e);
    // Not a History/URL payload — a palette drag, a desktop file. This node has no claim
    // on it, so the drop must bubble to the canvas (which turns it into a new node).
    // Consuming every payload here silently killed palette drops landing on a node.
    if (!dropped) return;
    e.preventDefault();
    e.stopPropagation();
    setDropHint(false);
    const port = ports.find((p) => {
      const types = Array.isArray(p.type) ? p.type : [p.type];
      return types.includes(dropped.type) && !(data.manual?.[p.id] ?? "").trim();
    }) ?? ports.find((p) => (Array.isArray(p.type) ? p.type : [p.type]).includes(dropped.type));
    if (!port) {
      useStore.getState().toast(`This model has no ${dropped.type} input.`, "err");
      return;
    }
    const current = String(data.manual?.[port.id] ?? "").trim();
    setManual(port.id, current ? `${current} ${dropped.url}` : dropped.url);
    useStore.getState().toast(`Added to ${port.label}`, "ok");
  };
  const done = rt?.status === "done" && rt.results?.length;

  return (
    <div
      onDragOver={(e) => { if (hasDroppedUrl(e)) { e.preventDefault(); setDropHint(true); } }}
      onDragLeave={() => setDropHint(false)}
      onDrop={onDropFile}
      className={cx("relative rounded-2xl", dropHint && "ring-2 ring-offset-2 ring-offset-bg")}
      style={dropHint ? { ["--tw-ring-color" as any]: color } : undefined}
    >
    <NodeShell
      id={id} selected={selected} color={color} icon={<Icon size={15} />} title={data.title ?? ""}
      // The placeholder names the exact tier, so two nodes of the same family are distinguishable
      // without opening both. An empty title keeps the family name in the sub-line below it.
      placeholderTitle={def.name}
      exactModel={exactModelName(def, params)}
      sub={`${def.group} · ${def.kind}`} providerLabel={providerLabel} providerTitle={providerTitle} providerMissing={providerMissing} collapsed={collapsed} running={running} hasError={rt?.status === "error"} out={def.out[0]} resize="both" minH={140}
    >
      <div className={collapsed ? "py-1" : "py-0.5"}>
        {ports.map((p) => (
          <PortRow key={p.id} nodeId={id} port={p} params={params} manual={data.manual?.[p.id] ?? ""} collapsed={collapsed} showHints={showHints && !compactSetting}
            limits={limits} lens={lens} bound={bound[p.id]} onParams={(patch) => updParams(id, patch)} onManual={(v) => setManual(p.id, v)} />
        ))}
      </div>

      {!collapsed && main.length > 0 && (
        <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 border-t border-line px-2.5 py-2">
          {main.map((f) => <FieldInput key={f.key} field={f} params={params} mark={marks[f.key]} onChange={(patch) => updParams(id, patch)} />)}
        </div>
      )}

      {!collapsed && <SpecStrip specs={specs} />}

      {!collapsed && adv.length > 0 && (
        <div className="border-t border-line">
          <button className="nodrag flex w-full items-center gap-1 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-mute hover:text-ink" onClick={() => setAdvOpen(!advOpen)}>
            <ChevronDown size={12} className={cx("transition", !advOpen && "-rotate-90")} /> Advanced ({adv.length})
          </button>
          {advOpen && (
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 px-2.5 pb-2">
              {adv.map((f) => <FieldInput key={f.key} field={f} params={params} mark={marks[f.key]} onChange={(patch) => updParams(id, patch)} />)}
            </div>
          )}
        </div>
      )}

      {/* Over the provider's published limit. Amber, not red: nothing has failed yet, and the
          number is the point — how many characters to cut, and what happens to the rest. */}
      {[...over, ...bodyFlags.filter((b) => !over.some((o) => o.key === b.key && o.used === b.used))].length > 0 && !collapsed && (
        <div className="space-y-1 border-t border-warn/30 bg-warn-soft px-3 py-2">
          {[...over, ...bodyFlags.filter((b) => !over.some((o) => o.key === b.key && o.used === b.used))].map((o) => (
            <div key={o.key} className="flex items-start gap-1.5 text-[10px] leading-snug text-warn">
              <AlertTriangle size={11} className="mt-0.5 shrink-0" />
              <span>
                <b className="font-semibold">{namedField(o)}</b> {o.used.toLocaleString()} / {o.max.toLocaleString()} characters
                {" — "}
                <span className="opacity-85">
                  {o.truncates ? `${o.source} keeps the first ${o.max.toLocaleString()}` : `${o.source} rejects anything over ${o.max.toLocaleString()}`}
                  {" · "}{(o.used - o.max).toLocaleString()} to cut
                </span>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Announce phase changes without also announcing the ticking elapsed-time label. */}
      {runAnnouncement && <span className="sr-only" role={rt?.status === "error" ? "alert" : "status"} aria-atomic="true">{runAnnouncement}</span>}

      {/* status / result */}
      {(rt && rt.status !== "idle") || rt?.message ? (
        <div className="space-y-1.5 border-t border-line px-2.5 py-2">
          {running && (
            <div className="flex items-center gap-2 text-[11px]">
              <Loader2 size={13} className="animate-spin" style={{ color }} />
              <span className="font-medium capitalize">{rt!.status === "processing" ? "Generating" : rt!.status}</span>
              <span className="truncate text-mute">{rt!.message}</span>
              <span className="ml-auto font-mono tabular-nums text-mute">{elapsed}</span>
            </div>
          )}
          {rt?.status === "awaitingApproval" && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-warn/35 bg-warn-soft p-2 text-[10px] text-warn">
              <span className="mr-auto">Review request · not sent</span>
              <button className="nodrag rounded border border-ok/40 px-2 py-1 text-ok hover:bg-ok-soft" onClick={() => decideApproval(id, true)}>Approve</button>
              <button className="nodrag rounded border border-line px-2 py-1 text-mute hover:text-ink" onClick={() => decideApproval(id, false)}>Decline</button>
            </div>
          )}
          {/* Nothing to run on: dim, do not accuse. An empty prompt box is a choice until the
              branch is switched on, and colouring it red teaches the user to ignore red. */}
          {rt?.status === "skipped" && (
            <div className="flex items-start gap-2 rounded-lg border border-line bg-panel2/60 p-2 text-[11px] text-mute">
              <MinusCircle size={13} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1 break-words">{rt.message}</div>
            </div>
          )}
          {rt?.status === "error" && (
            <div className="flex items-start gap-2 rounded-lg border border-danger/35 bg-danger-soft p-2 text-[11px] text-danger">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="break-words">{rt.error}</div>
                {/* One-click recovery for A2E's provider-side restrictions. */}
                {/AUTO_AUDIO_WEB_ONLY/.test(rt.error ?? "") && (
                  <button
                    className="nodrag mt-1 rounded border border-danger/40 px-1.5 py-0.5 text-[10px] text-danger hover:bg-danger-soft"
                    onClick={() => { updParams(id, { auto_add_audio: false }); void runNode(id); }}
                    title="A2E only offers automatic audio for A2E v1 on the web app — run it silent instead"
                  >
                    Run without audio
                  </button>
                )}
              </div>
              <button type="button" aria-label={`Retry ${nodeAccessibleName}; completed upstream nodes will be reused`} className="nodrag shrink-0 text-danger opacity-80 hover:opacity-100" onClick={() => void rerunNode(id)} title="Retry this node — finished upstream is reused"><RotateCcw size={12} /></button>
            </div>
          )}
          {done && rt?.failedOutputs?.length ? (
            <div role="status" aria-label="Partial output warning" className="space-y-1 rounded-lg border border-amber-500/35 bg-amber-500/5 p-2 text-[10px] text-amber-200">
              <div className="flex items-start gap-1.5">
                <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                <span className="min-w-0 flex-1">Partial output: {rt.failedOutputs.length} of {rt.totalOutputs ?? rt.failedOutputs.length + (rt.results?.length ?? 0)} tasks failed; available results are shown below.</span>
              </div>
              <details className="pl-5 text-amber-100/80">
                <summary className="cursor-pointer select-none">Failure details</summary>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {rt.failedOutputs.slice(0, 3).map((failure, index) => <li key={`${index}-${failure}`} className="break-words">{failure}</li>)}
                  {rt.failedOutputs.length > 3 && <li>{rt.failedOutputs.length - 3} more task failures</li>}
                </ul>
              </details>
            </div>
          ) : null}
          {done && toPreview && (
            <div className="rounded-lg border border-dashed border-line py-2 text-center text-[10px] text-mute">Output shown in the connected Preview</div>
          )}
          {done && !toPreview ? <ResultView nodeId={id} results={rt!.results!} color={color} compact={collapsed} /> : null}
          {!collapsed && (rt?.takes?.length ?? 0) > 1 && (
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-line bg-field/70 px-1.5 py-1">
              <span className="mr-0.5 text-[9px] font-semibold uppercase tracking-wide text-mute">Takes</span>
              {rt!.takes!.map((take, idx) => {
                const active = take.id === rt!.activeTakeId;
                return (
                  <div key={take.id} className={cx("flex items-center rounded border text-[9px] transition", active ? "border-accent bg-accent/15 text-ink" : "border-line bg-panel text-mute hover:text-ink")}>
                    <button
                      type="button"
                      className="nodrag px-1.5 py-0.5 font-mono"
                      onClick={() => useStore.getState().activateTake(id, take.id)}
                      title={`${take.modelName}${take.quoteUsd != null ? ` · est $${take.quoteUsd.toFixed(2)}` : take.quoteCredits != null ? ` · est ${take.quoteCredits} credits` : ""}${take.coins != null && take.coins > 0 ? ` · charged ${take.runGateway === "a2e" ? `${take.coins} credits` : take.runGateway === "custom" ? `${take.coins} provider units (reported)` : formatUsd(gatewayCoinsToUsd(take.coins))}` : ""} · ${new Date(take.createdAt).toLocaleTimeString()}`}
                    >
                      v{idx + 1}
                    </button>
                    <button
                      type="button"
                      className={cx("nodrag pr-1 transition", take.starred ? "text-amber-400" : "opacity-40 hover:opacity-100")}
                      onClick={() => useStore.getState().toggleStarTake(id, take.id)}
                      title={take.starred ? "Unstar take" : "Star take (protected from pruning)"}
                      aria-label={take.starred ? `Unstar take ${idx + 1}` : `Star take ${idx + 1}`}
                    >
                      <Star size={8} fill={take.starred ? "currentColor" : "none"} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
          {done && (
            <div className="flex items-center justify-between text-[10px] text-mute">
              <span>{rt!.results!.length} output{rt!.results!.length > 1 ? "s" : ""}{rt!.finishedAt && rt!.startedAt ? ` · ${Math.round((rt!.finishedAt - rt!.startedAt) / 1000)}s` : ""}</span>
              {(rt?.takes?.length ?? 0) > 1 && <span>{rt!.takes!.length} takes saved</span>}
            </div>
          )}
        </div>
      ) : null}

      {/* Always visible (expanded and collapsed) so live USD estimates, retry prompts, and run controls stay readable. */}
      <div className={cx("flex flex-col gap-1 rounded-b-2xl border-t border-line bg-panel2/60 px-2.5", collapsed ? "py-1.5" : "py-1.5")}>
        <div className="flex items-center gap-1.5">
          <CostBadge id={id} hideBasis compact={collapsed} />
          <span className="flex-1" />
          {/*
            Three recovery actions, each saying what it re-runs. "Run again" was already here and
            was ambiguous once the result was in hand: people read it as "do it all again", which for a
            node with four images upstream is four images re-billed. The two icons beside it answer the
            question the result raises — "I don't like this one" — without touching what came before.

              Run again        this node only; finished upstream is reused, not re-billed
              Downstream       this node and everything it feeds (their inputs changed)
              Skip upstream    this node and everything after it, upstream frozen
          */}
          {done && !running && (
            <button
              className="nodrag grid h-6 w-6 shrink-0 place-items-center rounded-lg border border-line text-mute transition hover:text-ink"
              onClick={() => void rerunFrom(id)}
              title="Re-run this node and everything it feeds — use after changing a result the rest of the flow was built on"
              aria-label="Re-run this node and everything after it"
            ><ChevronsRight size={12} /></button>
          )}
          <button
            className={cx(
              "nodrag flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg text-xs font-semibold text-white transition hover:brightness-110",
              collapsed ? "h-6 px-2.5 text-[11px]" : "h-7 px-3",
            )}
            style={{ background: running ? "#ef4444" : color }}
            onClick={() => (running ? stopNode(id) : (done ? rerunNode(id) : runNode(id)))}
            title={running ? "Stop waiting for this task" : done ? "Re-run this node — upstream results are reused" : "Run this node (upstream runs first if needed)"}
          >
            {running ? <><Square size={10} fill="currentColor" /> Stop</> : <><Play size={11} fill="currentColor" /> {done ? "Run again" : "Run"}</>}
          </button>
        </div>
        <CostBasis id={id} />
      </div>
    </NodeShell>
    </div>
  );
}

export const ModelNode = memo(function ModelNode({ id, data, selected }: NodeProps<FlowNode>) {
  const def = getDef(data.modelId);
  if (!def) return <div className="rounded-xl border border-danger/40 bg-panel p-3 text-xs text-danger">Unknown model “{String(data.modelId)}”</div>;
  return <Inner id={id} data={data} selected={!!selected} def={def} />;
});
