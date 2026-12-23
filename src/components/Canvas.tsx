import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background, BackgroundVariant, Controls, MiniMap, Panel, ReactFlow, SelectionMode, useReactFlow, useStoreApi, type Connection, type Edge, type OnNodeDrag,
} from "@xyflow/react";
import { Clapperboard, DollarSign, Copy, ClipboardPaste, Frame, Grid3x3, Group, Hand, LayoutGrid, Magnet, Map as MapIcon, Maximize, Maximize2, MousePointer2, Play, Plus, StickyNote, Trash2, ChevronsUpDown, CopyPlus, Square, Scissors, Workflow } from "lucide-react";
import type { FlowNode } from "../lib/types";
import { MEDIA_COLORS, KIND_COLORS, canConnect, makeNode, outTypes, useStore } from "../lib/store";
import { buildLibraryNode } from "../lib/libraryAdd";
import { getDef } from "../lib/registry";
import { quoteNode, runNode, runNodes, stopNode } from "../lib/engine";
import { addFilesAsNodes, addUrls, readDroppedUrl } from "../lib/media";
import { MediaNode, NoteNode, FrameNode, PreviewNode, PromptNode } from "./InputNodes";
import { ParserNode } from "./ParserNode";
import { ModelNode } from "./ModelNode";
import { CharacterNode } from "./CharacterNode";
import { FlowEdge } from "./FlowEdge";
import { hasRun, liveEdges, nodeFaded } from "../lib/flowTrace";
import { HOVER_HIGHLIGHT_DELAY_MS, connectedStream } from "../lib/hoverTrace";
import { edgeGroupColor, membership } from "../lib/edgeGroups";
import { HandleConnectMenu, type HandleHoverTarget, type HandleMenuState } from "./HandleConnectMenu";
import { IconBtn, Kbd, Swatches, cx } from "./ui";
import { heldAtPress, withLock } from "../lib/dragLock";
import { TEMPLATES } from "../lib/templates";
import { MODELS } from "../lib/registry";
import { motionDuration } from "../lib/motion";

const nodeTypes = { model: ModelNode, prompt: PromptNode, parser: ParserNode, media: MediaNode, character: CharacterNode, note: NoteNode, frame: FrameNode, preview: PreviewNode };
const edgeTypes = { flow: FlowEdge };

// Use the narrow viewport more efficiently on phones; the larger desktop margin
// otherwise makes multi-node workflows unnecessarily hard to read at first load.
const fitPadding = () => typeof window !== "undefined" && window.innerWidth <= 640 ? 0.08 : 0.2;

export type NodeSpec = { type: "model"; modelId: string } | { type: "media"; media: "image" | "video" | "audio" } | { type: "prompt" | "parser" | "character" | "note" | "frame" | "preview" };

export function useAddNode() {
  const rf = useReactFlow();
  return useCallback((spec: NodeSpec, at?: { x: number; y: number }) => {
    const S = useStore.getState();
    let pos = at;
    if (!pos) {
      const el = document.querySelector(".react-flow");
      const r = el?.getBoundingClientRect();
      // No mounted canvas (e.g. the landing-page showcase modal) — place directly.
      const c = el
        ? rf.screenToFlowPosition({ x: r!.left + r!.width / 2, y: r!.top + r!.height / 2 })
        : { x: 400, y: 300 };
      // find a free spot near the viewport centre (shift right until nothing overlaps)
      const w = spec.type === "model" ? S.settings.nodeWidth : spec.type === "character" ? 340 : 320;
      const h = spec.type === "model" ? 420 : spec.type === "character" ? 340 : 240;
      let x = c.x - w / 2;
      const y = c.y - h / 2;
      const hit = (px: number) => S.nodes.some((n) => n.type !== "frame" && px < n.position.x + (n.measured?.width ?? n.width ?? 300) + 30 && px + w + 30 > n.position.x && y < n.position.y + (n.measured?.height ?? n.height ?? 240) + 30 && y + h + 30 > n.position.y);
      for (let i = 0; i < 24 && hit(x); i++) x += w + 60;
      pos = { x, y };
    }
    // Library additions go through buildLibraryNode: model nodes land compact,
    // with their settings in the side inspector (see src/lib/libraryAdd.ts).
    const node = buildLibraryNode(spec as { type: string; modelId?: string; media?: string }, pos, S.settings.nodeWidth);
    S.addNode(node);
    return node;
  }, [rf]);
}

interface Menu { x: number; y: number; kind: "node" | "pane" | "edge"; id?: string; flow: { x: number; y: number } }

export function Canvas() {
  const rf = useReactFlow();
  const rfStore = useStoreApi();
  const addNode = useAddNode();
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const settings = useStore((s) => s.settings);
  const tool = useStore((s) => s.tool);
  const runtime = useStore((s) => s.runtime);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [handleMenu, setHandleMenu] = useState<HandleMenuState | null>(null);
  const [menuHover, setMenuHover] = useState<HandleHoverTarget | null>(null);
  const closeHandleMenu = useCallback(() => {
    setHandleMenu(null);
    setMenuHover(null);
  }, []);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const drag = useRef<{ id: string; last: { x: number; y: number }; inside: string[] } | null>(null);
  const fitRef = useRef(false);

  const clearHover = useCallback(() => {
    if (hoverTimer.current) { clearTimeout(hoverTimer.current); hoverTimer.current = null; }
    setHoveredId((prev) => (prev === null ? prev : null));
  }, []);

  const scheduleHover = useCallback((node: FlowNode) => {
    if (node.type === "frame" || node.type === "note" || drag.current || pressRef.current) return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      hoverTimer.current = null;
      if (!drag.current && !pressRef.current) setHoveredId(node.id);
    }, HOVER_HIGHLIGHT_DELAY_MS);
  }, []);

  useEffect(() => () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
  }, []);
  /**
   * What the current mouse press is about, and the objects it holds still.
   *
   * Both are decided on the way *down*, because ReactFlow decides whether a press inside a node pans
   * the canvas from that node's `draggable` flag on this very render (`NodeWrapper` adds `nopan` to
   * every draggable node). Holding the objects this press is selecting is the only place left where
   * "select first, then drag" can be made true.
   *
   * Selection itself is taken on the way *up*, and only for a clean click: a press that turns into a
   * drag — panning the canvas past an object, dragging one object across others — must never change
   * what is selected.
   */
  const [press, setPress] = useState<{ on: string | null; onSelection?: boolean; held: string[]; at: { x: number; y: number }; click: boolean } | null>(null);
  const pressRef = useRef<typeof press>(null);
  const setP = (p: typeof press) => { pressRef.current = p; setPress(p); };
  const S = useStore.getState;

  /**
   * The cursor says which of the two things a press will do. Without it "click the object first" is a
   * rule you have to remember; with it the canvas tells you which gesture you are about to make —
   * a grab hand over an object that will move, an arrow over empty canvas that will pan.
   */
  const cursor = useMemo(() => {
    if (drag.current) return "grabbing";
    if (!press) return undefined;
    if (press.onSelection) return press.held.length === nodes.length ? "default" : "grabbing";
    if (!press.on) return "grab";           // empty canvas: this press pans
    if (press.held.length) return "default"; // selecting: nothing moves yet
    return "grab";                           // selected object: this press moves it
  }, [press, nodes.length]);

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (e.button !== 0) return; // pan / context gestures are the pane's business
      const t = e.target as HTMLElement | null;
      // Focus first, always: the page's keyboard shortcuts ignore key presses while a text field has
      // focus, so a press that does not move focus turns every later Delete into "delete the node".
      t?.closest<HTMLElement>("input, textarea, select, [contenteditable='true']")?.focus();
      const at = { x: e.clientX, y: e.clientY };
      // A control inside an object owns its own press. `.nodrag` is ReactFlow's own convention and is
      // already on every switch, button and slider, so the two lists cannot disagree about what a
      // control is.
      if (t?.closest(".nodrag")) {
        const on = t.closest(".react-flow__node")?.getAttribute("data-id") ?? null;
        setP(on ? { on, held: [], at, click: false } : null);
        return;
      }
      const modifier = e.shiftKey || e.ctrlKey || e.metaKey;
      // ReactFlow overlays `.react-flow__nodesselection-rect` on top of multi-selected nodes so the
      // group can be dragged as one unit (in either Select or Hand tool). Treat it as dragging the
      // current selection instead of empty-canvas pan, or every selected node gets locked in place.
      const onSelection = !!t?.closest(".react-flow__nodesselection-rect");
      const on = onSelection ? null : t?.closest(".react-flow__node")?.getAttribute("data-id") ?? null;
      const nodes = S().nodes;
      setP({ on, onSelection, held: heldAtPress(nodes, { id: on, modifier, onSelection }), at, click: !!on && !modifier });
    };
    /** A gesture that became a drag never delivers a click-worthy mouseup in place. */
    const CLICK_SLOP = 4;
    const up = (e?: MouseEvent) => {
      const p = pressRef.current;
      setP(null);
      // Select on a clean click only. The press itself never selects: a press that turns into a
      // drag must leave the selection exactly as it was.
      if (!p || !p.click || !p.on || typeof e?.clientX !== "number") return;
      if (Math.abs(e.clientX - p.at.x) > CLICK_SLOP || Math.abs((e.clientY ?? 0) - p.at.y) > CLICK_SLOP) return;
      useStore.setState((st) => ({
        nodes: st.nodes.map((x) =>
          x.id === p.on ? (x.selected ? x : { ...x, selected: true }) : x.selected ? { ...x, selected: false } : x,
        ),
      }));
    };
    const blur = () => setP(null);
    window.addEventListener("mousedown", down, true);
    window.addEventListener("mouseup", up, true);
    // A gesture that became a drag never delivers a mouseup — the browser swallows it.
    // Without ending the press on dragend, every node stays locked (`draggable: false`)
    // after a palette drop and cannot be moved until some later click clears the press.
    window.addEventListener("dragend", up, true);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("mousedown", down, true);
      window.removeEventListener("mouseup", up, true);
      window.removeEventListener("dragend", up, true);
      window.removeEventListener("blur", blur);
    };
  }, [S]);

  /**
   * While a run is happening — or once one has produced anything — the canvas shows the wires that
   * are actually carrying something and lets the rest recede. A finished workflow with six references
   * into four nodes that had no prompt is mostly dead wire; hiding it is what makes the live paths
   * readable.
   *
   * Only while there is something to compare against: before any run every wire is "idle but usable"
   * and dimming them all would make the canvas quiet for no reason.
   */
  const tracing = hasRun(runtime);
  const live = useMemo(
    () => (tracing ? liveEdges({ nodes, edges, runtime }) : null),
    [tracing, nodes, edges, runtime],
  );

  /**
   * Nodes outside the run recede with their wires.
   *
   * A node with no status at all is untouched — new on the canvas, part of no run yet, and it must
   * stay fully visible so it can be worked on. Only a node the run deliberately passed over (skipped)
   * fades, and only while tracing.
   */
  /**
   * The objects the current press is selecting are held still for that press.
   *
   * Applied here, on the array that goes to `ReactFlow`, because `NodeWrapper` decides `nopan` (and
   * therefore whether a press inside a node pans the canvas) from `draggable` on the same render. A
   * lock applied anywhere else would be a second source of truth about a decision that has to be made
   * in one place.
   */
  const held = press?.held ?? null;

  const hoverTrace = useMemo(
    () => (hoveredId && nodes.some((n) => n.id === hoveredId) ? connectedStream(hoveredId, edges) : null),
    [hoveredId, nodes, edges],
  );

  // Hovering a row in the handle connection picker immediately highlights both the pointed-at
  // node and the handle's owner node (plus the matching wire if already connected).
  const activeHighlight = useMemo(() => {
    if (handleMenu && menuHover && nodes.some((n) => n.id === menuHover.nodeId)) {
      const nodeIds = new Set<string>([handleMenu.nodeId, menuHover.nodeId]);
      const edgeIds = new Set<string>();
      for (const e of edges) {
        const matchOut =
          handleMenu.kind === "source" &&
          e.source === handleMenu.nodeId &&
          String(e.sourceHandle ?? "out") === handleMenu.handleId &&
          e.target === menuHover.nodeId &&
          (!menuHover.targetHandle || e.targetHandle === menuHover.targetHandle);
        const matchIn =
          handleMenu.kind === "target" &&
          e.target === handleMenu.nodeId &&
          e.targetHandle === handleMenu.handleId &&
          e.source === menuHover.nodeId &&
          (!menuHover.sourceHandle || String(e.sourceHandle ?? "out") === menuHover.sourceHandle);
        if (matchOut || matchIn) edgeIds.add(e.id);
      }
      return { originId: menuHover.nodeId, nodeIds, edgeIds };
    }
    if (hoverTrace && hoveredId) {
      return { originId: hoveredId, nodeIds: hoverTrace.nodeIds, edgeIds: hoverTrace.edgeIds };
    }
    return null;
  }, [handleMenu, menuHover, hoverTrace, hoveredId, nodes, edges]);

  const displayNodes = useMemo(() => {
    const touched = new Set<string>();
    if (tracing && live) {
      for (const e of edges) if (live.has(e.id)) { touched.add(e.source); touched.add(e.target); }
    }
    const prepared = nodes.map((n) => {
      let next = n;
      // Suspend any user-resized height while collapsed so the card shrinks cleanly to its
      // compact header/ports/cost strip; expanding restores `n.height` from the store untouched.
      if (n.data?.collapsed && n.height != null && n.type !== "frame" && n.type !== "note" && n.type !== "prompt") {
        const { height: _h, ...rest } = next;
        next = rest as FlowNode;
      }
      if (activeHighlight) {
        if (n.type === "frame") {
          next = { ...next, style: { ...(next.style ?? {}), opacity: 0.45, transition: "opacity 180ms ease" } };
        } else if (activeHighlight.nodeIds.has(n.id)) {
          next = {
            ...next,
            className: cx(next.className, "a2e-stream-hi", n.id === activeHighlight.originId && "a2e-stream-origin"),
            style: { ...(next.style ?? {}), opacity: 1, transition: "opacity 180ms ease" },
          };
        } else {
          next = { ...next, style: { ...(next.style ?? {}), opacity: 0.22, transition: "opacity 180ms ease" } };
        }
      } else if (tracing && live && n.type === "model") {
        const r = runtime[n.id];
        if (nodeFaded(r, touched.has(n.id))) next = { ...next, style: { ...(next.style ?? {}), opacity: 0.45 } };
      }
      return next;
    });
    return withLock(prepared, held);
  }, [tracing, live, activeHighlight, nodes, edges, runtime, held]);

  const collapsible = nodes.filter((n) => n.type !== "frame" && n.type !== "note" && n.type !== "prompt");
  const allCollapsed = collapsible.length > 0 && collapsible.every((n) => !!n.data?.collapsed);
  const toggleAllCollapsed = () => {
    if (!collapsible.length) return;
    S().snapshot("collapse-all");
    const nextCollapsed = !allCollapsed;
    useStore.setState((s) => ({
      nodes: s.nodes.map((n) =>
        n.type === "frame" || n.type === "note" || n.type === "prompt"
          ? n
          : { ...n, data: { ...n.data, collapsed: nextCollapsed } },
      ),
    }));
  };

  const displayEdges = useMemo<Edge[]>(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));

    // Membership is computed once per render pass, not per edge: a fan-out into two groups reuses
    // the same lookup for every line.
    const member = settings.edgeColorByGroup
      ? membership(nodes as any, nodes.filter((n) => n.type === "frame") as any)
      : null;

    return edges.map((e) => {
      const src = byId.get(e.source);
      const t = src ? outTypes(src)[0] ?? "video" : "video";
      const tr = runtime[e.target]?.status;
      const running = tr === "processing" || tr === "submitting" || tr === "queued";
      // Group colour wins where a node is in a group; everything else keeps the existing rule.
      const groupColor = member ? edgeGroupColor(e, member) : undefined;
      const stroke = groupColor ?? (settings.edgeColorByType ? MEDIA_COLORS[t] : "#64748b");
      const highlighted = !!activeHighlight && activeHighlight.edgeIds.has(e.id);
      const receded = activeHighlight ? !highlighted : !!live && !live.has(e.id);
      return {
        ...e,
        type: "flow",
        // A receded wire must not animate: motion is what draws the eye, and the point is the opposite.
        animated: !receded && (highlighted || settings.edgeAnimated || running),
        data: { ...(e.data ?? {}), receded, highlighted },
        style: { stroke, strokeWidth: highlighted ? Number(settings.edgeWidth) + 1 : settings.edgeWidth },
      };
    });
  }, [edges, nodes, runtime, settings.edgeAnimated, settings.edgeColorByType, settings.edgeColorByGroup, settings.edgeWidth, live, activeHighlight]);

  /* keyboard */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setMenu(null); closeHandleMenu(); clearHover(); return; }
      const el = e.target as HTMLElement | null;
      if (!el) return;
      if (el.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='alertdialog'], button, a")) return;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); S().deleteSelected(); }
      else if (mod && k === "z") { e.preventDefault(); e.shiftKey ? S().redo() : S().undo(); }
      else if (mod && k === "y") { e.preventDefault(); S().redo(); }
      else if (mod && k === "c") { S().copy(); }
      else if (mod && k === "v") { e.preventDefault(); S().paste(); }
      else if (mod && k === "d") { e.preventDefault(); S().duplicate(); }
      else if (mod && k === "a") { e.preventDefault(); S().selectAll(); }
      else if (mod && k === "k") { e.preventDefault(); S().set({ modal: "quick", quickPos: null }); }
      else if (mod && e.key === "Enter") {
        e.preventDefault();
        const sel = S().nodes.filter((n) => n.selected && n.type === "model").map((n) => n.id);
        // An explicit browser-style "run the selection" command redoes the selection, the same as
        // pressing Run again on each: nobody selects a finished node and presses Cmd+Enter to watch
        // nothing happen.
        if (sel.length) void runNodes(sel, false, sel);
      }
      else if (!mod && k === "v") S().set({ tool: "select" });
      else if (!mod && k === "h") S().set({ tool: "hand" });
      else if (!mod && k === "f") rf.fitView({ padding: fitPadding(), duration: motionDuration(400) });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rf, S]);

  /**
   * Fit the view once the saved canvas has actually arrived. The initial
   * fitView runs before a late load (cloud restore, template import) replaces
   * the graph — leaving new users staring at a zoomed-out wire mess. One-shot,
   * startup window only: later edits never yank the viewport.
   */
  useEffect(() => {
    const el = nodes.length;
    if (el === 0 || fitRef.current) return;
    fitRef.current = true;
    const t = setTimeout(() => rf.fitView({ padding: fitPadding(), maxZoom: 1, duration: motionDuration(350) }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes.length]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const pos = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const raw = e.dataTransfer.getData("application/a2e-node");
    if (raw) { addNode(JSON.parse(raw) as NodeSpec, { x: pos.x - 150, y: pos.y - 24 }); return; }
    if (e.dataTransfer.files.length) { addFilesAsNodes([...e.dataTransfer.files], pos); return; }
    // A history file dropped on empty canvas becomes a media node holding that URL.
    const dropped = readDroppedUrl(e);
    if (dropped) {
      const node = makeNode("media", pos, { media: dropped.type });
      useStore.getState().addNode(node);
      addUrls(node.id, dropped.url);
      useStore.getState().toast(`Added ${dropped.name ?? "file"} from history`, "ok");
    }
  };

  const onNodeDragStart: OnNodeDrag<FlowNode> = (_, node) => {
    S().snapshot();
    if (node?.type === "frame") {
      const w = node.width ?? 520, h = node.height ?? 360;
      const inside = S().nodes.filter((n) => n.id !== node.id && n.type !== "frame" && !n.selected && (() => {
        const cx0 = n.position.x + (n.measured?.width ?? n.width ?? 300) / 2, cy0 = n.position.y + 30;
        return cx0 > node.position.x && cx0 < node.position.x + w && cy0 > node.position.y && cy0 < node.position.y + h;
      })()).map((n) => n.id);
      drag.current = { id: node.id, last: { ...node.position }, inside };
    }
  };
  const onNodeDrag: OnNodeDrag<FlowNode> = (_, node) => {
    const d = drag.current;
    if (!d || d.id !== node.id) return;
    S().moveNodes(d.inside, node.position.x - d.last.x, node.position.y - d.last.y);
    d.last = { ...node.position };
  };

  const openMenu = (e: React.MouseEvent | MouseEvent, kind: Menu["kind"], id?: string) => {
    e.preventDefault();
    closeHandleMenu();
    setMenu({ x: e.clientX, y: e.clientY, kind, id, flow: rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }) });
  };

  return (
    <div
      className="relative h-full w-full"
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }}
      onDrop={onDrop}
      onDoubleClick={(e) => {
        const target = e.target as HTMLElement | null;
        const handle = target?.closest?.(".react-flow__handle") as HTMLElement | null;
        if (handle) {
          const nodeId = handle.getAttribute("data-nodeid");
          if (!nodeId) return;
          const kind: "source" | "target" = handle.classList.contains("source") ? "source" : "target";
          const handleId = handle.getAttribute("data-handleid") || (kind === "source" ? "out" : "");
          if (!handleId) return;
          e.preventDefault();
          e.stopPropagation();
          rfStore.setState({ connectionClickStartHandle: null });
          setMenu(null);
          setMenuHover(null);
          clearHover();
          const rect = handle.getBoundingClientRect();
          setHandleMenu({
            x: kind === "target" ? rect.left : rect.right,
            y: rect.top + rect.height / 2,
            nodeId,
            handleId,
            kind,
          });
          return;
        }
        if (target?.classList.contains("react-flow__pane")) S().set({ modal: "quick", quickPos: rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }) });
      }}
    >
      <ReactFlow
        aria-label="Workflow editor canvas. Nodes and edges can be selected with Enter or Space; use the shortcut guide for canvas commands."
        style={cursor ? { cursor } : undefined}
        nodes={displayNodes}
        edges={displayEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={S().onNodesChange}
        onEdgesChange={S().onEdgesChange}
        onConnect={(c: Connection) => S().connect(c)}
        isValidConnection={(c) => canConnect(S().nodes, S().edges, c as any)}
        colorMode={settings.theme === "light" ? "light" : "dark"}
        snapToGrid={settings.snap}
        snapGrid={[settings.gridSize, settings.gridSize]}
        deleteKeyCode={null}
        selectionOnDrag={tool === "select"}
        panOnDrag={tool === "select" ? [1] : true}
        selectionMode={SelectionMode.Partial}
        multiSelectionKeyCode={["Meta", "Control", "Shift"]}
        zoomOnDoubleClick={false}
        minZoom={0.08}
        maxZoom={2}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        onInit={() => { setTimeout(() => rf.fitView({ padding: fitPadding(), maxZoom: 1, duration: motionDuration(300) }), 250); }}
        onNodeDragStart={(e, node, ns) => { clearHover(); onNodeDragStart(e, node, ns); }}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={() => { drag.current = null; setP(null); }}
        onSelectionDragStop={() => { drag.current = null; setP(null); }}
        onNodeMouseEnter={(_, n) => scheduleHover(n as FlowNode)}
        onNodeMouseLeave={() => clearHover()}
        onPaneContextMenu={(e) => openMenu(e as any, "pane")}
        onNodeContextMenu={(e, n) => {
          if (!n.selected) useStore.setState((s) => ({ nodes: s.nodes.map((x) => ({ ...x, selected: x.id === n.id })) }));
          openMenu(e as any, "node", n.id);
        }}
        onEdgeContextMenu={(e, edge) => openMenu(e as any, "edge", edge.id)}
        onPaneClick={() => { setMenu(null); closeHandleMenu(); clearHover(); }}
        onMoveStart={() => { setMenu(null); closeHandleMenu(); clearHover(); }}
        elevateNodesOnSelect
      >
        {settings.background !== "none" && (
          <Background variant={settings.background === "dots" ? BackgroundVariant.Dots : settings.background === "lines" ? BackgroundVariant.Lines : BackgroundVariant.Cross} gap={settings.gridSize} size={settings.background === "dots" ? 1.6 : 1} color={settings.theme === "atelier" ? "#6b5340" : settings.theme === "dark" ? "#2e3445" : "#c5c9d4"} />
        )}
        {settings.controls && <Controls position="bottom-left" showInteractive={false} />}
        {settings.minimap && (
          <MiniMap
            pannable zoomable position="bottom-right"
            maskColor={settings.theme === "atelier" ? "rgba(21,15,11,0.74)" : settings.theme === "dark" ? "rgba(23,26,34,0.68)" : "rgba(226,228,234,0.70)"}
            nodeColor={(n) => (n.data as any)?.color || (n.type === "model" ? KIND_COLORS[getDef((n.data as any)?.modelId)?.kind ?? "video"] : n.type === "media" ? MEDIA_COLORS[(n.data as any).media as "image"] : n.type === "character" ? "#f472b6" : n.type === "frame" ? "#64748b55" : KIND_COLORS.input)}
            nodeStrokeWidth={0}
          />
        )}
        <Panel position="bottom-center" className="a2e-canvas-tools-panel">
          <div role="toolbar" aria-label="Canvas tools" className="a2e-floating-bar flex items-center gap-1 rounded-2xl border border-line bg-panel/95 p-1.5 shadow-xl backdrop-blur">
            <div role="group" aria-label="Canvas interaction" className="flex shrink-0 items-center gap-0.5 rounded-xl bg-field/70 p-0.5">
              <IconBtn active={tool === "hand"} onClick={() => S().set({ tool: "hand" })} title="Hand tool — drag empty canvas to pan (H). Objects are selected first, then dragged, in either tool." aria-label="Hand tool"><Hand size={15} /></IconBtn>
              <IconBtn active={tool === "select"} onClick={() => S().set({ tool: "select" })} title="Select tool — drag to box-select (V)" aria-label="Select tool"><MousePointer2 size={15} /></IconBtn>
            </div>
            <span aria-hidden="true" className="mx-0.5 h-6 w-px shrink-0 bg-line" />
            <div role="group" aria-label="Arrange canvas" className="flex shrink-0 items-center gap-0.5">
              <IconBtn onClick={() => rf.fitView({ padding: fitPadding(), duration: motionDuration(400) })} title="Fit view (F)" aria-label="Fit canvas to view"><Maximize size={15} /></IconBtn>
              <IconBtn onClick={() => S().autoLayout({ direction: "lr", scope: "all" })} title="Auto-layout left to right (wraps wide fan-out layers)" aria-label="Auto-layout left to right"><Workflow size={15} /></IconBtn>
              <IconBtn onClick={() => S().arrangeGrid()} title="Tidy grid (selection if 2+, otherwise all nodes)" aria-label="Tidy nodes in a grid"><Grid3x3 size={15} /></IconBtn>
              <IconBtn active={allCollapsed} disabled={!collapsible.length} onClick={toggleAllCollapsed} title={allCollapsed ? "Expand all nodes" : "Collapse all nodes (keeps costs visible)"} aria-label={allCollapsed ? "Expand all nodes" : "Collapse all nodes"}><ChevronsUpDown size={15} /></IconBtn>
            </div>
            <span aria-hidden="true" className="mx-0.5 h-6 w-px shrink-0 bg-line" />
            <div role="group" aria-label="Canvas preferences" className="flex shrink-0 items-center gap-0.5 rounded-xl bg-field/70 p-0.5">
              <IconBtn active={settings.snap} onClick={() => S().setSettings({ snap: !settings.snap })} title="Snap to grid" aria-label={"Snap to grid " + (settings.snap ? "on" : "off")}><Magnet size={15} /></IconBtn>
              <IconBtn active={settings.minimap} onClick={() => S().setSettings({ minimap: !settings.minimap })} title="Toggle minimap" aria-label={"Minimap " + (settings.minimap ? "on" : "off")}><MapIcon size={15} /></IconBtn>
            </div>
          </div>
        </Panel>
      </ReactFlow>

      {nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-6">
          <div className="a2e-modal-surface pointer-events-auto w-full max-w-lg rounded-2xl border border-line bg-panel/95 p-6 text-center shadow-2xl backdrop-blur">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-accent/15 text-accent"><Plus size={22} /></div>
            <div className="text-sm font-semibold">Start a graph</div>
            <p className="mt-1 text-xs text-mute">
              Open a template, or add a model and type a prompt. <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd> searches all {MODELS.length} models.
            </p>
            <div className="mt-4 grid gap-1.5 sm:grid-cols-2">
              {TEMPLATES.slice(0, 4).map((t) => (
                <button
                  key={t.name}
                  onClick={() => { if (S().load(t.build())) S().toast(`Opened “${t.name}”`, "ok"); }}
                  className="nodrag rounded-lg border border-line bg-field px-2.5 py-2 text-left transition hover:border-accent/50 hover:bg-panel2"
                >
                  <div className="text-[11px] font-semibold text-ink">{t.name}</div>
                  <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-mute">{t.desc}</div>
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-center gap-2">
              <button className="nodrag rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-mute hover:text-ink" onClick={() => S().set({ modal: "quick" })}>
                Search models
              </button>
              <button className="nodrag rounded-lg border border-line px-2.5 py-1.5 text-[11px] text-mute hover:text-ink" onClick={() => S().set({ modal: "templates" })}>
                All templates
              </button>
            </div>
          </div>
        </div>
      )}

      {menu && <ContextMenu menu={menu} onClose={() => setMenu(null)} />}
      {handleMenu && <HandleConnectMenu menu={handleMenu} onClose={closeHandleMenu} onHoverTarget={setMenuHover} />}
    </div>
  );
}

function MenuItem({ icon, label, onClick, danger, hint }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean; hint?: string }) {
  return (
    <button onClick={onClick} className={cx("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-panel2", danger ? "text-red-400" : "text-ink")}>
      <span className="text-mute">{icon}</span>
      <span className="flex-1">{label}</span>
      {hint && <span className="font-mono text-[10px] text-mute">{hint}</span>}
    </button>
  );
}

function ContextMenu({ menu, onClose }: { menu: Menu; onClose: () => void }) {
  const rf = useReactFlow();
  const addNode = useAddNode();
  const S = useStore.getState;
  const node = useStore((s) => s.nodes.find((n) => n.id === menu.id)) as FlowNode | undefined;
  const rt = useStore((s) => (menu.id ? s.runtime[menu.id] : undefined));
  const running = rt && ["queued", "submitting", "processing"].includes(rt.status);
  const go = (fn: () => void) => () => { fn(); onClose(); };
  useEffect(() => {
    const close = () => onClose();
    window.addEventListener("blur", close);
    return () => window.removeEventListener("blur", close);
  }, [onClose]);
  const left = Math.min(menu.x, window.innerWidth - 230), top = Math.min(menu.y, window.innerHeight - 340);
  return (
    <>
      <div className="fixed inset-0 z-[60]" onMouseDown={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
      <div className="a2e-pop a2e-glass-menu fixed z-[61] w-56 rounded-xl border border-line bg-panel p-1.5 shadow-2xl" style={{ left, top }}>
        {menu.kind === "pane" && (
          <>
            <MenuItem icon={<Plus size={14} />} label="Add node…" hint="Ctrl K" onClick={go(() => S().set({ modal: "quick", quickPos: menu.flow }))} />
            <MenuItem icon={<StickyNote size={14} />} label="Add note" onClick={go(() => addNode({ type: "note" }, menu.flow))} />
            <MenuItem icon={<Frame size={14} />} label="Add group frame" onClick={go(() => addNode({ type: "frame" }, menu.flow))} />
            <MenuItem icon={<Clapperboard size={14} />} label="Open Director Studio" onClick={go(() => S().set({ modal: "previz" }))} />
            <div className="my-1 h-px bg-line" />
            <MenuItem icon={<ClipboardPaste size={14} />} label="Paste" hint="Ctrl V" onClick={go(() => S().paste())} />
            <MenuItem icon={<MousePointer2 size={14} />} label="Select all" hint="Ctrl A" onClick={go(() => S().selectAll())} />
            <MenuItem icon={<Workflow size={14} />} label="Auto-layout left → right" onClick={go(() => S().autoLayout({ direction: "lr" }))} />
            <MenuItem icon={<LayoutGrid size={14} />} label="Auto-layout top → bottom" onClick={go(() => S().autoLayout({ direction: "tb" }))} />
            <MenuItem icon={<Grid3x3 size={14} />} label="Tidy grid" onClick={go(() => S().arrangeGrid())} />
            <MenuItem icon={<Maximize size={14} />} label="Fit view" hint="F" onClick={go(() => rf.fitView({ padding: fitPadding(), duration: motionDuration(400) }))} />
          </>
        )}
        {menu.kind === "edge" && <MenuItem icon={<Scissors size={14} />} label="Remove connection" danger onClick={go(() => S().deleteEdge(menu.id!))} />}
        {menu.kind === "node" && node && (
          <>
            {node.type === "model" && (
              <>
                {running ? <MenuItem icon={<Square size={14} />} label="Stop" onClick={go(() => stopNode(node.id))} /> : <MenuItem icon={<Play size={14} />} label="Run node" hint="Ctrl ↵" onClick={go(() => void runNode(node.id))} />}
                {node.type === "model" && <MenuItem icon={<DollarSign size={14} />} label="Estimate in USD" onClick={go(() => void quoteNode(node.id))} />}
                <div className="my-1 h-px bg-line" />
              </>
            )}
            {node.type === "frame" && (
              <>
                <MenuItem icon={<Maximize2 size={14} />} label="Fit frame to contents" onClick={go(() => S().fitFrame(node.id))} />
                <MenuItem icon={<Grid3x3 size={14} />} label="Tidy contents in grid" onClick={go(() => S().tidyFrame(node.id))} />
                <div className="my-1 h-px bg-line" />
              </>
            )}
            {node.type !== "frame" && S().nodes.filter((n) => n.selected && n.type !== "frame").length > 1 && (
              <>
                <MenuItem icon={<Grid3x3 size={14} />} label="Tidy selection in grid" onClick={go(() => S().arrangeGrid({ scope: "selection" }))} />
                <MenuItem icon={<Group size={14} />} label="Group selection in frame" onClick={go(() => S().groupInFrame())} />
                <div className="my-1 h-px bg-line" />
              </>
            )}
            <MenuItem icon={<CopyPlus size={14} />} label="Duplicate" hint="Ctrl D" onClick={go(() => S().duplicate([node.id]))} />
            <MenuItem icon={<Copy size={14} />} label="Copy" hint="Ctrl C" onClick={go(() => S().copy())} />
            {node.type !== "frame" && node.type !== "note" && <MenuItem icon={<ChevronsUpDown size={14} />} label={node.data.collapsed ? "Expand" : "Collapse"} onClick={go(() => S().updateData(node.id, { collapsed: !node.data.collapsed }))} />}
            <div className="px-2.5 py-2">
              <Swatches value={node.data.color} onChange={(c) => S().updateData(node.id, { color: c })} />
            </div>
            <div className="my-1 h-px bg-line" />
            <MenuItem icon={<Trash2 size={14} />} label="Delete" danger hint="Del" onClick={go(() => S().deleteSelected())} />
          </>
        )}
      </div>
    </>
  );
}
