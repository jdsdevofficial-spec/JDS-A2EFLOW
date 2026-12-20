import { useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Eye, Fingerprint, Frame, Search, StickyNote, Type, Image as ImageIcon, Film, AudioLines, PanelLeftClose, GripVertical, ListOrdered, RotateCcw, Play, X } from "lucide-react";
import { GROUPS, MODELS } from "../lib/registry";
import { ContactLinks } from "./ContactLinks";
import { A2E_GROUP, GROUP_ORDER, familiesFor, moveGroup, groupOrder } from "../lib/order";
import { KIND_COLORS, MEDIA_COLORS, useStore } from "../lib/store";
import { showcaseForFamily } from "../lib/modelShowcases";
import type { ModelDef } from "../lib/types";
import { KIND_ICON } from "./ModelNode";
import { useAddNode, type NodeSpec } from "./Canvas";
import { IconBtn, cx } from "./ui";
import { scrollBehavior } from "../lib/motion";

/** The row being dragged, so it can be highlighted across the whole palette. */
let draggingKey: string | null = null;
const setDraggingKey = (k: string | null) => {
  draggingKey = k;
};

export interface LibItem { key: string; label: string; desc: string; color: string; icon: React.ReactNode; spec: NodeSpec; badge?: string; search: string }

export const INPUT_ITEMS: LibItem[] = [
  { key: "prompt", label: "Prompt", desc: "Text input — chain into any prompt port", color: KIND_COLORS.input, icon: <Type size={14} />, spec: { type: "prompt" }, search: "text prompt script" },
  { key: "img", label: "Image set", desc: "Upload or link images", color: MEDIA_COLORS.image, icon: <ImageIcon size={14} />, spec: { type: "media", media: "image" }, search: "image photo reference upload" },
  { key: "character", label: "Character profile", desc: "Reusable identity description + reference images", color: "#f472b6", icon: <Fingerprint size={14} />, spec: { type: "character" }, search: "character identity soul id profile reference image consistent person" },
  { key: "vid", label: "Video set", desc: "Upload or link videos", color: MEDIA_COLORS.video, icon: <Film size={14} />, spec: { type: "media", media: "video" }, search: "video clip reference upload" },
  { key: "aud", label: "Audio set", desc: "Upload or link audio", color: MEDIA_COLORS.audio, icon: <AudioLines size={14} />, spec: { type: "media", media: "audio" }, search: "audio sound music voice upload" },
  { key: "parser", label: "Prompt Parser", desc: "Paste many prompts → one output each", color: "#22d3ee", icon: <ListOrdered size={14} />, spec: { type: "parser" }, search: "prompt parser list batch split multiple prompts fan out csv json lines" },
  { key: "prev", label: "Preview", desc: "Collect and compare results", color: "#22d3ee", icon: <Eye size={14} />, spec: { type: "preview" }, search: "preview output viewer result" },
  { key: "note", label: "Note", desc: "Sticky note for comments", color: "#fbbf24", icon: <StickyNote size={14} />, spec: { type: "note" }, search: "note comment sticky" },
  { key: "frame", label: "Group frame", desc: "Visually group nodes", color: "#64748b", icon: <Frame size={14} />, spec: { type: "frame" }, search: "frame group box" },
];

export const modelItem = (m: ModelDef): LibItem => {
  const Icon = KIND_ICON[m.kind];
  return { key: m.id, label: m.name, desc: m.desc, color: KIND_COLORS[m.kind], icon: <Icon size={14} />, spec: { type: "model", modelId: m.id }, badge: m.badge, search: `${m.name} ${m.group} ${m.kind} ${m.desc} ${m.badge ?? ""}` };
};

export const ALL_ITEMS: LibItem[] = [...INPUT_ITEMS, ...MODELS.map(modelItem)];

function Item({ it, onAdd }: { it: LibItem; onAdd: () => void }) {
  return (
    <div
      // The WHOLE row is the drag source. Dragging from the row is the habit the palette trains,
      // so a hidden 20px handle is not a substitute for it — making only the handle draggable broke
      // drag-and-drop for every user who grabbed the row, which is all of them.
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/a2e-node", JSON.stringify(it.spec));
        e.dataTransfer.effectAllowed = "copy";
        setDraggingKey(it.key);
      }}
      onDragEnd={() => setDraggingKey(null)}
      onClick={onAdd}
      title={`${it.desc} — drag onto the canvas, or click to add`}
      data-dragging={draggingKey === it.key ? "1" : undefined}
      className="a2e-palette-row group flex cursor-grab items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-panel2 data-[dragging]:bg-panel2 data-[dragging]:ring-1 data-[dragging]:ring-accent/40 active:cursor-grabbing"
    >
      <div className="a2e-palette-icon grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ background: `${it.color}22`, color: it.color }}>{it.icon}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium text-ink">{it.label}</div>
        <div className="flex items-center gap-1.5 text-[10px] text-mute">
          {it.badge && <span className="shrink-0 rounded-full border border-line/70 bg-panel2/80 px-1.5 text-[9px] font-medium text-mute">{it.badge}</span>}
          <span className="truncate">{it.desc}</span>
        </div>
      </div>
      {/* Purely an affordance now — it must not be its own drag target, because a second drag
          source inside a draggable row swallows the dragstart. */}
      <GripVertical size={12} className="shrink-0 text-mute opacity-0 transition group-hover:opacity-60" />
    </div>
  );
}

export function Sidebar() {
  const open = useStore((s) => s.sidebar);
  const addNode = useAddNode();
  const [q, setQ] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const clearSearch = () => {
    setQ("");
    searchRef.current?.focus();
  };
  const query = q.trim().toLowerCase();
  const match = (it: LibItem) => !query || it.search.toLowerCase().includes(query);

  // The family order is a setting, so a reorder survives a reload. Empty = the default.
  const savedOrder = useStore((s) => s.settings.groupOrder);
  const order = savedOrder && savedOrder.length ? savedOrder : GROUP_ORDER;

  const sections = useMemo(() => {
    const out: { id: string; label: string; families: { name: string; items: LibItem[] }[] }[] = [];
    const inp = INPUT_ITEMS.filter(match);
    if (inp.length) out.push({ id: "inputs", label: "Inputs & utilities", families: [{ name: "", items: inp }] });
    for (const g of GROUPS) {
      // Groups come from order.ts: A2E first, one block per family, never split. Filtering
      // the grouped rows (not the raw list) is what keeps a search from re-splitting them.
      const families = familiesFor(g.kind)
        .map(({ group, models }) => ({ name: group, items: models.map(modelItem).filter(match) }))
        .filter((f) => f.items.length);
      const count = families.reduce((n, f) => n + f.items.length, 0);
      if (count) out.push({ id: g.kind, label: `${g.label} · ${count}`, families });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, order]);

  const reorder = (group: string, delta: number) => {
    const all = groupOrder();
    const next = moveGroup(order, group, delta, all);
    useStore.getState().setSettings({ groupOrder: next });
  };
  const reset = () => {
    useStore.getState().setSettings({ groupOrder: [] });
    useStore.getState().toast("Model order reset — A2E first", "ok");
  };

  if (!open) return null;
  return (
    <aside className="a2e-sidebar flex h-full w-[286px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
        <div className="relative flex-1">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
          <input
            ref={searchRef}
            className="a2e-field !pl-8 !pr-8"
            placeholder={`Search ${MODELS.length} models…`}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && q) {
                e.preventDefault();
                e.stopPropagation();
                setQ("");
              }
            }}
          />
          {!!q && (
            <button
              type="button"
              aria-label="Clear model search"
              title="Clear search"
              onClick={clearSearch}
              className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-mute transition hover:bg-panel2 hover:text-ink"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <IconBtn onClick={() => useStore.getState().set({ sidebar: false })} title="Hide library" aria-label="Close model library"><PanelLeftClose size={15} /></IconBtn>
      </div>
      {/* Category jump bar — one click to any model family in a 44+ model list */}
      {!query && sections.length > 1 && (
        <div className="flex flex-wrap gap-1 border-b border-line px-2.5 py-2">
          {sections.map((sec) => (
            <button
              key={sec.id}
              type="button"
              aria-label={`Jump to ${sec.label.split(" · ")[0]} models`}
              className="a2e-sidebar-jump a2e-chip rounded-md border border-line bg-panel2/60 px-2 py-0.5 text-[10px] font-medium text-mute transition hover:border-accent/50 hover:text-ink"
              onClick={() => {
                const el = document.querySelector(`[data-section="${sec.id}"]`);
                el?.scrollIntoView({ behavior: scrollBehavior(), block: "start" });
                // open it if it was shut, or the jump lands on a closed door
                if (shut[sec.id]) setShut({ ...shut, [sec.id]: false });
              }}
            >
              {sec.label.split(" · ")[0]}
            </button>
          ))}
        </div>
      )}
      <div className="flex-1 space-y-1 overflow-y-auto px-2 py-2">
        {sections.map((sec) => (
          <div key={sec.id}>
            <button id={`sidebar-section-${sec.id}`} data-section={sec.id} aria-expanded={!shut[sec.id] || !!query} aria-controls={`sidebar-group-${sec.id}`} onClick={() => setShut({ ...shut, [sec.id]: !shut[sec.id] })} className="a2e-section-head sticky top-0 z-10 flex w-full items-center gap-1.5 rounded-sm px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-mute hover:text-ink">
              <ChevronDown size={12} aria-hidden="true" className={cx("transition", shut[sec.id] && !query && "-rotate-90")} /> {sec.label}
            </button>
            {(!shut[sec.id] || query) && (
              <div id={`sidebar-group-${sec.id}`} aria-labelledby={`sidebar-section-${sec.id}`}>
                {sec.families.map((fam) => (
                  <div key={fam.name || "inputs"}>
                    {fam.name && (
                      <div className="group/fam flex items-center gap-1 px-2 pb-0.5 pt-2.5">
                        <span data-family={fam.name} className={cx("flex-1 text-[9px] font-semibold uppercase tracking-widest", fam.name === A2E_GROUP ? "text-ink" : "text-mute/80")}>
                          {fam.name}
                          {fam.name === A2E_GROUP && <span className="ml-1.5 rounded-sm border border-line/70 px-1 py-px normal-case tracking-normal text-[8px] font-medium text-mute">pinned</span>}
                        </span>
                        {(fam.name === "HappyWan" || showcaseForFamily(fam.name)) && (
                          <button
                            type="button"
                            className="mr-1 inline-flex items-center gap-0.5 rounded-full border border-accent/35 bg-accent/[.08] px-1.5 py-0.5 text-[7px] font-bold uppercase tracking-[.08em] text-accent transition hover:border-accent/60 hover:bg-accent/15"
                            title={`Watch the ${fam.name} showcase`}
                            aria-label={`Watch the ${fam.name} showcase`}
                            onClick={() => {
                              const showcase = showcaseForFamily(fam.name);
                              useStore.getState().set(fam.name === "HappyWan"
                                ? { modal: "happywan" }
                                : { modal: "model-showcase", showcaseFamily: showcase?.family ?? fam.name });
                            }}
                          >
                            <Play size={7} fill="currentColor" /> Showcase
                          </button>
                        )}
                        <button
                          className="a2e-family-reorder grid h-4 w-4 place-items-center rounded text-mute opacity-0 transition hover:bg-field hover:text-ink group-hover/fam:opacity-100 group-focus-within/fam:opacity-100 disabled:opacity-0"
                          onClick={() => reorder(fam.name, -1)}
                          disabled={fam.name === A2E_GROUP}
                          title={fam.name === A2E_GROUP ? "A2E models always come first" : `Move ${fam.name} up`}
                        ><ChevronUp size={11} /></button>
                        <button
                          className="a2e-family-reorder grid h-4 w-4 place-items-center rounded text-mute opacity-0 transition hover:bg-field hover:text-ink group-hover/fam:opacity-100 group-focus-within/fam:opacity-100"
                          onClick={() => reorder(fam.name, 1)}
                          title={`Move ${fam.name} down`}
                        ><ChevronDown size={11} /></button>
                      </div>
                    )}
                    {fam.items.map((item) => <Item key={item.key} it={item} onAdd={() => addNode(item.spec)} />)}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
        {!sections.length && <div className="py-10 text-center text-xs text-mute">No nodes match “{q}”.</div>}
      </div>
      <div className="border-t border-line px-3 py-2 text-[10px] leading-relaxed text-mute">
        <div className="flex items-start gap-1.5">
          <span className="flex-1">Drag any row onto the canvas, or click to add. Hover a family to reorder.</span>
          {savedOrder && savedOrder.length > 0 && (
            <button className="mt-0.5 flex shrink-0 items-center gap-1 rounded px-1 py-0.5 text-mute hover:bg-field hover:text-ink" onClick={reset} title="Reset model order">
              <RotateCcw size={10} /> Reset
            </button>
          )}
        </div>
        <ContactLinks className="mt-1.5 text-[10px] text-mute" />
      </div>
    </aside>
  );
}
