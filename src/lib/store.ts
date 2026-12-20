import { create } from "zustand";
import { applyEdgeChanges, applyNodeChanges, type Connection, type Edge, type EdgeChange, type NodeChange } from "@xyflow/react";
import type { FlowNode, LogEntry, Media, Port, Result, RuntimeState, Settings, WorkflowRunSnapshot } from "./types";
import { defaultParams, getDef, normalizeParams, portMax, visiblePorts } from "./registry";
import { exactModelName } from "./modelName";
import { parsePrompts } from "./prompts";
import { auth, DEFAULT_BASE, setAuth } from "./api";
import { grabVideoFrame } from "./frameGrab";
import { clearHistoryCache } from "./historyCache";
import { pushWorkflow as syncPush, pushSettings as syncPushSettings, syncClientGeneration, CURRENT_KEY, lastCloudError, pullLibrary, deleteWorkflow } from "./sync";
import { isDemoRoute, isLockedNode } from "./demoMode";
import { expandModelForParser as expandParserFanout } from "./batch";
import {
  applyFrameFits,
  captureFrameMembers,
  computeAlign,
  computeAutoLayout,
  computeGrid,
  computeMatchWidth,
  fitFrameBounds,
  membersOfFrame,
  selectLayoutTargets,
  type AlignMode,
  type LayoutDirection,
  type LayoutOpts,
} from "./layout";
import { planEdgeRemap, transferParams } from "./modelSwitch";
import { planLocalizationFanout } from "./localize";
import type { RoutePlan } from "./routeOptimizer";
import type { PrevizScene } from "./previz";
import type { StoryboardPlan } from "./storyboard";

export const MEDIA_COLORS: Record<Media, string> = { text: "#94a3b8", image: "#34d399", video: "#a78bfa", audio: "#f472b6" };
export const KIND_COLORS: Record<string, string> = { video: "#8b5cf6", image: "#10b981", audio: "#ec4899", tool: "#f59e0b", input: "#38bdf8" };

/** Default blocking for a bridge clip: continue the same space in one smooth move (ViMax transitions). */
const BRIDGE_PROMPT =
  "Seamless continuation of the same scene, set, characters and lighting; the camera glides smoothly into the next position in one continuous move.";
export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2, 10);

const LS_WF = "a2e-flow:workflow";
const LS_WF_AT = "a2e-flow:workflow-at";
const LS_SET = "a2e-flow:settings";
const LS_LIB = "a2e-flow:library";
const LS_SUBFLOWS = "a2e-flow:subworkflows";

/**
 * Bring an older saved settings object up to the current defaults.
 *
 * Settings are persisted whole, so once a build has written a key the saved value wins over any later
 * default. `edgeColorByGroup` shipped once as opt-in and was then made the default; without this,
 * every browser that ran the first build would keep the `false` it saved and the change would look
 * like it did nothing. Keys listed here are simply dropped, so the new default applies.
 */
const SETTINGS_DEFAULTS_REV = 2;
export function migrateSettings<T extends Settings & { _rev?: number }>(saved: T): T {
  const rev = saved._rev ?? 1;
  const next = { ...saved };
  if (rev < 2) delete (next as Partial<Settings>).edgeColorByGroup;
  next._rev = SETTINGS_DEFAULTS_REV;
  return next;
}

export const defaultSettings: Settings = {
  theme: "dark", background: "dots", gridSize: 24, snap: false, edgeType: "default", edgeWidth: 2, edgeAnimated: false,
  edgeColorByType: true, edgeColorByGroup: true, minimap: true, controls: true, nodeWidth: 340, showHints: true,
  // Compact by default: hint lines are the first thing to go when the canvas gets dense.
  // Settings still render on the node when it is expanded — this only drops the hints.
  compact: true, accent: "#8b5cf6",
};

export interface Workflow {
  /** Versioned portable document format; missing means a legacy schema-v1 workflow. */
  schemaVersion?: number;
  name: string;
  nodes: FlowNode[];
  edges: Edge[];
  results?: Record<string, Result[]>;
  /** Runs that were in flight when the page closed — resumed on the next load. */
  runs?: Record<string, { taskIds: string[]; modelId: string; startedAt?: number }>;
  runSnapshots?: WorkflowRunSnapshot[];
  /** 3D Director Desk blocking scene (optional). */
  previzScene?: PrevizScene;
  /** User's saved order/timing/export settings for the storyboard timeline. */
  storyboardPlan?: StoryboardPlan;
}
interface Snap { nodes: FlowNode[]; edges: Edge[] }
export interface Toast { id: string; msg: string; kind: "ok" | "err" | "info" }

/* ───────── node helpers ───────── */
export function makeNode(type: string, position: { x: number; y: number }, o: { modelId?: string; media?: Media; width?: number } = {}): FlowNode {
  const id = uid();
  switch (type) {
    case "model": {
      // Unknown/removed model ids (old saved workflows, cached presets) must
      // not crash node creation — keep the id and render the "no longer
      // available" path that the rest of the code handles with getDef(...)?.
      const def = getDef(o.modelId);
      return {
        id,
        type,
        position,
        width: o.width ?? 300,
        data: { modelId: def?.id ?? o.modelId ?? "", params: def ? defaultParams(def) : {}, manual: {} },
      };
    }
    case "prompt": return { id, type, position, width: 280, data: { text: "" } };
    case "parser": return { id, type, position, width: 320, data: { text: "", parse: {}, portIndex: {} } };
    case "media": return { id, type, position, width: 340, data: { media: o.media ?? "image", items: [] } };
    case "character": return { id, type, position, width: 340, data: { title: "New character", description: "", media: "image", items: [] } };
    case "note": return { id, type, position, width: 240, height: 170, data: { text: "", color: "#fbbf24" } };
    case "frame": return { id, type, position, width: 520, height: 360, zIndex: -1, data: { title: "Group", color: "#64748b" } };
    default: return { id, type: "preview", position, width: 340, data: {} };
  }
}

export function outTypes(n: FlowNode): Media[] {
  switch (n.type) {
    case "prompt": return ["text"];
    case "parser": return ["text"];
    case "media": return [n.data.media];
    case "character": return ["image", "text"];
    case "model": return getDef(n.data.modelId)?.out ?? [];
    case "preview": return ["image", "video", "audio", "text"];
    default: return [];
  }
}

export function inPorts(n: FlowNode): Port[] {
  if (n.type === "model") {
    const def = getDef(n.data.modelId);
    return def ? visiblePorts(def, normalizeParams(def, n.data.params)) : [];
  }
  if (n.type === "prompt") return [{ id: "in", type: "text", label: "Text", max: 99 }];
  if (n.type === "parser") return [{ id: "in", type: "text", label: "Extra text", max: 99 }];
  // A Preview shows one node's output, so exactly one node may be wired to it. `connect` replaces
  // the existing wire on a single-slot port, so a second drag swaps the source instead of stacking.
  if (n.type === "preview") return [{ id: "in", type: ["image", "video", "audio", "text"], label: "Input", max: 1 }];
  return [];
}

export function portMaxFor(n: FlowNode, port: Port): number {
  if (n.type !== "model") return port.max as number;
  const def = getDef(n.data.modelId);
  // Unknown model (removed, or gated out of this build): fall back to the
  // port's static max instead of throwing on every render of this node.
  if (!def) return (port.max ?? 1) as number;
  return portMax(port, normalizeParams(def, n.data.params));
}

/**
 * A prompt input takes one connected source at a time: one prompt node feeds a prompt.
 *
 * The cap is on wires, not on delivered texts. A Prompt Parser's header handle is one wire
 * that legitimately carries every parsed prompt at once — that is what it is for — so the
 * seat is enforced by swapping on connect instead of trimming what a single wire delivers.
 */
export function isPromptInput(n: FlowNode, port: Port): boolean {
  if (n.type !== "model") return false;
  return Array.isArray(port.type) ? port.type.includes("text") : port.type === "text";
}

function reaches(edges: Edge[], from: string, to: string): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const c = stack.pop()!;
    if (c === to) return true;
    if (seen.has(c)) continue;
    seen.add(c);
    for (const e of edges) if (e.source === c) stack.push(e.target);
  }
  return false;
}

export function canConnect(nodes: FlowNode[], edges: Edge[], c: { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }): boolean {
  if (!c.source || !c.target || c.source === c.target) return false;
  const s = nodes.find((n) => n.id === c.source);
  const t = nodes.find((n) => n.id === c.target);
  if (!s || !t) return false;
  const port = inPorts(t).find((p) => p.id === c.targetHandle);
  if (!port) return false;
  const want = Array.isArray(port.type) ? port.type : [port.type];
  if (!outTypes(s).some((x) => want.includes(x))) return false;
  if (edges.some((e) => e.source === c.source && e.target === c.target && e.targetHandle === c.targetHandle)) return false;
  if (reaches(edges, c.target, c.source)) return false;
  const used = edges.filter((e) => e.target === c.target && e.targetHandle === c.targetHandle).length;
  const max = portMaxFor(t, port);
  return max === 1 || used < max;
}

/**
 * True when this node's output is wired into a Preview node.
 *
 * A connected Preview owns the display: the source card and the inspector point at it instead of
 * showing the same output again in a second frame. Chained previews collapse the same way — the
 * last one in the chain is the only display.
 */
export function feedsPreview(nodes: FlowNode[], edges: Edge[], id: string): boolean {
  return edges.some((e) => e.source === id && nodes.find((n) => n.id === e.target)?.type === "preview");
}

/**
 * A Preview takes one output — only one node may be wired to it. The canvas enforces that on every
 * new connection (single-slot replace), and this carries the same rule into graphs saved before it
 * existed: of several wires into one Preview, the most recent (last in the list — the one a replace
 * would have left) stays and the older ones go.
 */
export function oneSourcePerPreview(nodes: FlowNode[], edges: Edge[]): Edge[] {
  const keep = new Set<string>();
  const claimed = new Set<string>();
  for (let i = edges.length - 1; i >= 0; i--) {
    const e = edges[i];
    if (nodes.find((n) => n.id === e.target)?.type !== "preview") {
      keep.add(e.id);
      continue;
    }
    if (claimed.has(e.target)) continue;
    claimed.add(e.target);
    keep.add(e.id);
  }
  return edges.filter((e) => keep.has(e.id));
}

/**
 * Every node that could feed one input port, with its current toggle state.
 *
 * The connection picker on a port renders exactly this, so what the toggles
 * offer and what `connect` will accept cannot disagree. Sources are limited to
 * nodes whose output type matches the port; parser nodes are excluded because
 * their handles are per-prompt addresses, not a single stream.
 */
export type ConnCandidate = {
  id: string;
  /** Unique per row: a parser contributes one row per output handle. */
  key: string;
  /** Which of the source's handles this row wires — `out` or a parser's `out-N`. */
  sourceHandle: string;
  title: string;
  /** First attached file's preview/url for media sets; empty otherwise. */
  thumb: string;
  /** Id of the existing edge into this port, if connected. */
  connected: string | null;
  /** False when connecting would exceed the limit or create a loop. */
  addable: boolean;
};

/**
 * `out-0 … out-N-1` for a parser box: one handle per parsed prompt, plus any address
 * already wired even when it has no prompt yet (the node keeps those connections).
 * Always at least one, so a fresh parser can be wired before it has text.
 */
function parserOutHandles(n: FlowNode, edges: Edge[]): string[] {
  const { prompts } = parsePrompts(String(n.data.text ?? ""), n.data.parse ?? {});
  const wired = edges.reduce((mx, e) => {
    if (e.source !== n.id) return mx;
    const m = /^out-(\d+)$/.exec(String(e.sourceHandle ?? ""));
    return m ? Math.max(mx, Number(m[1]) + 1) : mx;
  }, 0);
  const count = Math.max(1, prompts.length, wired);
  return Array.from({ length: count }, (_, i) => `out-${i}`);
}

export function connCandidates(
  nodes: FlowNode[],
  edges: Edge[],
  target: string,
  targetHandle: string
): ConnCandidate[] {
  const t = nodes.find((n) => n.id === target);
  if (!t) return [];
  const port = inPorts(t).find((p) => p.id === targetHandle);
  if (!port) return [];
  const want = Array.isArray(port.type) ? port.type : [port.type];
  const max = portMaxFor(t, port);
  const rows: ConnCandidate[] = [];
  for (const n of nodes) {
    if (n.id === target) continue;
    if (n.type !== "prompt" && n.type !== "media" && n.type !== "character" && n.type !== "model" && n.type !== "preview" && n.type !== "parser") continue;
    if (!outTypes(n).some((o) => want.includes(o))) continue;
    const title =
      n.data.title ||
      (n.type === "model"
        ? getDef(n.data.modelId)?.name
        : n.type === "media"
          ? `${n.data.media} set`
          : n.type === "character"
            ? "Character profile"
            : n.type === "prompt"
            ? "Prompt"
            : n.type === "parser"
              ? "Parser"
              : "Preview") ||
      "?";
    const item = (n.data.items ?? [])[0];
    const thumb = n.type === "media" || n.type === "character" ? (item?.preview ?? item?.url ?? "") : "";
    // A parser is several named outputs in one box: each parsed prompt gets its own
    // `out-N` row, plus the plain "out" row that feeds every downstream at once.
    const handles = n.type === "parser" ? ["out", ...parserOutHandles(n, edges)] : ["out"];
    for (const sh of handles) {
      const edge =
        edges.find(
          (e) =>
            e.source === n.id &&
            e.target === target &&
            e.targetHandle === targetHandle &&
            String(e.sourceHandle ?? "out") === sh
        ) ?? null;
      const addable = !edge && (max === 1 || canConnect(nodes, edges, { source: n.id, target, sourceHandle: sh, targetHandle }));
      rows.push({
        id: n.id,
        key: `${n.id}|${sh}`,
        sourceHandle: sh,
        title: n.type === "parser" ? (sh === "out" ? `${title} · all prompts` : `${title} · #${Number(sh.slice(4)) + 1}`) : title,
        thumb,
        connected: edge?.id ?? null,
        addable,
      });
    }
  }
  return rows.sort((a, b) => Number(b.connected !== null) - Number(a.connected !== null) || a.title.localeCompare(b.title));
}

export type OutCandidate = {
  id: string;
  key: string;
  targetHandle: string;
  portLabel: string;
  portType: Media;
  title: string;
  connected: string | null;
  addable: boolean;
  /** True when connecting replaces another existing wire on this single-seat slot. */
  replaces: boolean;
};

/**
 * Every compatible input port on other nodes that an output handle can wire into.
 *
 * Mirrors `connCandidates` in the opposite direction so the double-click handle
 * menu offers exactly what `connect` accepts (including single-slot swaps).
 */
export function outCandidates(
  nodes: FlowNode[],
  edges: Edge[],
  source: string,
  sourceHandle = "out"
): OutCandidate[] {
  const s = nodes.find((n) => n.id === source);
  if (!s) return [];
  const outs = outTypes(s);
  if (!outs.length) return [];
  const sh = sourceHandle || "out";
  const rows: OutCandidate[] = [];
  for (const n of nodes) {
    if (n.id === source) continue;
    const ports = inPorts(n);
    if (!ports.length) continue;
    const title = nodeLabel(n);
    for (const port of ports) {
      const want = Array.isArray(port.type) ? port.type : [port.type];
      const matchType = want.find((t) => outs.includes(t));
      if (!matchType) continue;
      const edge =
        edges.find(
          (e) =>
            e.source === source &&
            String(e.sourceHandle ?? "out") === sh &&
            e.target === n.id &&
            e.targetHandle === port.id
        ) ?? null;
      const max = portMaxFor(n, port);
      const swappable = max === 1 || isPromptInput(n, port);
      const slotEdges = swappable
        ? edges.filter((e) => !(e.target === n.id && e.targetHandle === port.id))
        : edges;
      const addable =
        !edge &&
        canConnect(nodes, slotEdges, {
          source,
          target: n.id,
          sourceHandle: sh,
          targetHandle: port.id,
        });
      const replaces =
        addable &&
        swappable &&
        edges.some((e) => e.target === n.id && e.targetHandle === port.id);
      rows.push({
        id: n.id,
        key: `${n.id}|${port.id}`,
        targetHandle: port.id,
        portLabel: port.label,
        portType: matchType,
        title,
        connected: edge?.id ?? null,
        addable,
        replaces,
      });
    }
  }
  return rows.sort(
    (a, b) =>
      Number(b.connected !== null) - Number(a.connected !== null) ||
      a.title.localeCompare(b.title) ||
      a.portLabel.localeCompare(b.portLabel)
  );
}

/**
 * Where an image node's output would land on a video node, or null if it cannot land there.
 *
 * Extracted so the button and the action cannot disagree: the panel counts with this and the action
 * wires with this, and a button reading "3" that connects two is the same class of bug as a warning
 * about text the request never sends.
 *
 * Two ports are deliberately never targets. `endImage` / `lastFrame` is the *last* picture of a clip,
 * so the same image there would morph a frame into itself. And a single-slot socket that already
 * holds something belongs to whoever wired it — `store.connect` would evict that edge, this does not.
 */
/** Ports that must never receive "the" image, whatever the node. */
const NEVER_IMAGE_SEAT = new Set(["endImage", "lastFrame", "clip"]);

/**
 * How many URLs are pasted into a port, counted the way the request counts them.
 *
 * `build.ts` splits the box on whitespace and keeps the `http(s)` entries; a one-slot port then sends
 * only the first. Counting differently here is how a switch comes to promise a wire the request drops.
 */
const pastedCount = (n: FlowNode, portId: string) =>
  String(n.data.manual?.[portId] ?? "").split(/\s+/).filter((u) => /^https?:\/\//i.test(u)).length;

/** The image-accepting ports that could take a picture, ignoring what is already in them. */
const imageTargets = (n: FlowNode): Port[] =>
  inPorts(n).filter((p) => {
    if (NEVER_IMAGE_SEAT.has(p.id)) return false;
    return (Array.isArray(p.type) ? p.type : [p.type]).includes("image");
  });

/**
 * Where a picture would land on this node, and — when it cannot land anywhere — why.
 *
 * Per *port*, not per node: a tool like Upscale or Face Swap has several picture ports, so a link
 * pasted into `source` must not hide the free `target`. Both a wire and a pasted link occupy a slot,
 * because both are sent: `build.ts` lists pasted URLs ahead of the wires and truncates to the port's
 * maximum, so on a one-slot port the pasted link is the one that wins. A switch offered there would
 * draw a connection the request ignores — the bug this list was rewritten to stop making.
 */
export function imageSeatState(n: FlowNode, edges: Edge[]): { port: Port | null; why: SeatRefusal | "full" } {
  const targets = imageTargets(n);
  if (!targets.length) return { port: null, why: null };
  for (const p of targets) {
    const max = portMaxFor(n, p);
    const wires = edges.filter((e) => e.target === n.id && e.targetHandle === p.id).length;
    const used = wires + pastedCount(n, p.id);
    // `used < max` covers both cases: a one-slot port needs zero, a sixteen-slot port needs room.
    if (used < max) return { port: p, why: null };
  }
  // Nowhere left. A pasted link is the more specific explanation, since the user put it there.
  const pasted = targets.some((p) => pastedCount(n, p.id) > 0);
  return { port: null, why: pasted ? "pasted" : "full" };
}

/**
 * Why a picture cannot be wired into this node, in the panel's words — `null` when it can.
 *
 * `null` also means "this node takes no picture at all", which the panel reports separately: not being
 * a candidate is a different fact from being a candidate with nowhere to put the picture.
 */
export type SeatRefusal = "taken" | "pasted" | null;

/** The seat, or `null`; kept as the one function the panel and the action share. */
export function imageSeat(n: FlowNode, edges: Edge[]): Port | null {
  return imageSeatState(n, edges).port;
}

export function imageSeatWhy(n: FlowNode, edges: Edge[]): SeatRefusal {
  const { why } = imageSeatState(n, edges);
  if (why === "pasted") return "pasted";
  if (why === "full") return "taken";
  return null;
}

/**
 * Where a previz capture can land: every model node whose picture input still has a free seat.
 *
 * The panel's candidate list and the send action share this so the dropdown can never offer a
 * target the action would then refuse — a node whose ports are hidden by its current params
 * (Wan in text-to-video mode), already full, or filled by a pasted link is simply not a target.
 */
export function imageSeatTargets(nodes: FlowNode[], edges: Edge[]): FlowNode[] {
  return nodes.filter((n) => n.type === "model" && imageSeat(n, edges) !== null);
}

/** The previz send panel and every "frame → node" action share this one list. */
export const previzSendTargets = imageSeatTargets;

export interface VideoReferenceTarget {
  node: FlowNode;
  port: Port;
  key: string;
}

/** Model inputs that explicitly accept a video URL and still have a real request slot available. */
export function previzVideoReferenceTargets(nodes: FlowNode[], edges: Edge[]): VideoReferenceTarget[] {
  return nodes.flatMap((node) => {
    if (node.type !== "model") return [];
    return inPorts(node).flatMap((port) => {
      const accepted = Array.isArray(port.type) ? port.type : [port.type];
      if (!accepted.includes("video")) return [];
      const max = portMaxFor(node, port);
      const wires = edges.filter((edge) => edge.target === node.id && edge.targetHandle === port.id).length;
      const used = wires + pastedCount(node, port.id);
      if (Number.isFinite(max) && used >= max) return [];
      return [{ node, port, key: `${node.id}|${port.id}` }];
    });
  }).sort((a, b) => nodeLabel(a.node).localeCompare(nodeLabel(b.node)) || a.port.label.localeCompare(b.port.label));
}

/**
 * What to call a node in a list: its own title, else its exact model, else its type.
 *
 * A Preview has no model, and a row reading "preview" next to three previews is worse than useless.
 */
export function nodeLabel(n: FlowNode): string {
  const title = String(n.data.title ?? "").trim();
  if (title) return title;
  if (n.type === "model") {
    const d = getDef(n.data.modelId);
    return d ? exactModelName(d, (n.data.params ?? {}) as Record<string, unknown>) : "Model";
  }
  if (n.type === "preview") return "Preview";
  // A media node is one of three kinds of file set, and "Media" is the name of the *node type*, not
  // something a person has ever called their images. Two identical rows both reading "Media" name
  // nothing, so you cannot tell which one you are wiring.
  if (n.type === "media") return `${cap(String(n.data.media ?? "media"))} set`;
  if (n.type === "character") return "Character profile";
  return cap(String(n.type ?? "node"));
}

/** The heading a node is grouped under: the model's family, or the node kind for non-models. */
export function nodeGroup(n: FlowNode): string {
  if (n.type === "model") return getDef(n.data.modelId)?.group ?? "Models";
  if (n.type === "preview") return "Preview";
  if (n.type === "media") return "Media sets";
  if (n.type === "character") return "Character profiles";
  return cap(String(n.type ?? "node"));
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ───────── store ───────── */
interface State {
  name: string;
  nodes: FlowNode[];
  edges: Edge[];
  runtime: Record<string, RuntimeState>;
  runSnapshots: WorkflowRunSnapshot[];
  settings: Settings;
  apiKeySet: boolean;
  baseUrl: string;
  log: LogEntry[];
  toasts: Toast[];
  past: Snap[];
  future: Snap[];
  clipboard: Snap | null;
  panel: { open: boolean; tab: "inspect" | "canvas" | "videos" | "downloads" | "log" };
  sidebar: boolean;
  tool: "hand" | "select";
  modal: null | "key" | "templates" | "library" | "quick" | "prices" | "shortcuts" | "reset" | "unsaved" | "happywan" | "model-showcase" | "plan" | "runs" | "compare" | "save-subflow" | "storyboard" | "audit" | "optimize" | "previz" | "tutorial";
  showcaseFamily: string | null;
  /**
   * True while this browser still owes the user the guided canvas tour (first visit, or a
   * refresh mid-tour). Cleared when the tour ends; also gates the first-timer key prompt.
   */
  newAccount?: boolean;
  storyboardFrameId?: string;
  storyboardPlan?: StoryboardPlan;
  previzScene?: PrevizScene;
  /** Workflow waiting to be loaded once the unsaved-work question is answered. */
  pendingLoad: Workflow | null;
  quickPos: { x: number; y: number } | null;
  viewer: null | { url: string; type: Media };
  lastTag: string;
  lastTime: number;

  setName: (n: string) => void;
  snapshot: (tag?: string) => void;
  undo: () => void;
  redo: () => void;
  onNodesChange: (c: NodeChange[]) => void;
  onEdgesChange: (c: EdgeChange[]) => void;
  connect: (c: Connection) => void;
  /**
   * One switch in the Inspector: wire this image into that node, or take that wire back out.
   * Returns the new state, `true` when the two are now connected.
   */
  toggleVideoLink: (source: string, target: string) => boolean;
  addNode: (n: FlowNode) => void;
  updateData: (id: string, patch: Record<string, any>, tag?: string) => void;
  updateParams: (id: string, patch: Record<string, any>) => void;
  setNodeSize: (id: string, w?: number, h?: number) => void;
  moveNodes: (ids: string[], dx: number, dy: number) => void;
  deleteSelected: () => void;
  deleteNode: (id: string) => void;
  deleteEdge: (id: string) => void;
  duplicate: (ids?: string[]) => void;
  expandParserBatch: (id: string) => string[];
  saveSelectedSubworkflow: (name: string) => boolean;
  insertSubworkflow: (workflow: Workflow) => void;
  copy: () => void;
  paste: () => void;
  selectAll: () => void;
  align: (mode: AlignMode, opts?: { gap?: number }) => void;
  arrangeGrid: (opts?: { cols?: number; gap?: number; scope?: "all" | "selection" }) => void;
  matchWidth: (mode?: "max" | "min" | "avg" | "first") => void;
  groupInFrame: (title?: string) => string | null;
  fitFrame: (id?: string) => number;
  tidyFrame: (id: string, opts?: { cols?: number; gap?: number; direction?: LayoutDirection }) => void;
  autoLayout: (opts?: { direction?: LayoutDirection; scope?: "all" | "selection"; gap?: number }) => void;
  switchNodeModel: (id: string, targetModelId: string) => boolean;
  activateTake: (id: string, takeId: string) => void;
  toggleStarTake: (id: string, takeId: string) => void;
  deleteTake: (id: string, takeId: string) => void;
  applyRoutePlan: (plan: RoutePlan) => number;
  mountEntityToFrame: (entityId: string, frameId?: string) => number;
  localizeNode: (sourceId: string, langCodes: string[]) => string | null;
  setPrevizScene: (scene: PrevizScene) => void;
  setStoryboardPlan: (plan: StoryboardPlan) => void;
  capturePrevizToCanvas: (dataUrl: string, label: string, prompt: string) => string;
  /**
   * Capture this camera frame and land it directly on a target node: the frame becomes a media
   * node wired into the target's free picture input, and the blocking description becomes a
   * Prompt node wired into its prompt port — one click from previz to "ready to generate",
   * without the manual wiring `capturePrevizToCanvas` leaves behind.
   *
   * Returns the media node's id, or null when nothing could be wired (the action says why).
   */
  sendPrevizCaptureToNode: (opts: { dataUrl: string; label: string; prompt: string; targetId: string }) => string | null;
  sendVideoLastFrameToNode: (opts: { sourceId: string; targetId: string }) => Promise<string | null>;
  createVideoBridge: (opts: { sourceId: string; targetId?: string; prompt?: string }) => Promise<string | null>;
  suggestRefs: (opts: { targetId: string; portId: string }) => number;
  twinNode: (id: string) => string | null;
  createCharacterPortraits: (characterId: string) => string | null;
  syncPrevizCamsToCanvas: (shots: { label: string; dataUrl: string; prompt: string }[], title: string) => string;
  exportPrevizSnapsToStoryboard: (snaps: { label: string; dataUrl: string; prompt: string; durationSec?: number }[], title: string) => string;
  createPrevizABWorkflow: (startUrl: string, endUrl: string, label: string, prompt: string) => string;
  createPrevizVideoReference: (mediaUrl: string, label: string) => string;
  createPrevizReferencePackage: (opts: { label: string; prompt: string; webmUrl: string; refs: { url: string; name: string }[] }) => string;
  setRuntime: (id: string, patch: Partial<RuntimeState>) => void;
  addLog: (node: string, level: LogEntry["level"], msg: string) => void;
  toast: (msg: string, kind?: Toast["kind"]) => void;
  setSettings: (p: Partial<Settings>) => void;
  /** `persist: false` stores the token for this session only (temporary storage). */
  setApi: (key: string, base: string, persist?: boolean) => boolean;
  setPanel: (p: Partial<State["panel"]>) => void;
  set: (p: Partial<State>) => void;
  load: (wf: Workflow, opts?: { force?: boolean }) => boolean;
  exportWf: () => Workflow;
}

function readJSON<T>(k: string): T | null {
  try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; }
}

/** Browser-local reusable graph fragments. These are inserted into the current canvas, not opened over it. */
export const subworkflowLibrary = {
  list: (): Record<string, Workflow> => readJSON<Record<string, Workflow>>(LS_SUBFLOWS) ?? {},
  save: (workflow: Workflow) => localStorage.setItem(LS_SUBFLOWS, JSON.stringify({ ...subworkflowLibrary.list(), [workflow.name]: workflow })),
  remove: (name: string) => {
    const saved = subworkflowLibrary.list();
    delete saved[name];
    localStorage.setItem(LS_SUBFLOWS, JSON.stringify(saved));
  },
};

const hasQuoteState = (rt?: RuntimeState) => rt?.quote !== undefined || rt?.quoteError != null;

function requoteDownstream(nodes: FlowNode[], edges: Edge[], runtime: Record<string, RuntimeState>, startId: string, includeStart = false) {
  const seen = new Set<string>();
  const stack = [startId];
  const targets: string[] = [];
  while (stack.length) {
    const cur = stack.pop()!;
    if (seen.has(cur)) continue;
    seen.add(cur);
    if (includeStart || cur !== startId) {
      const node = nodes.find((n) => n.id === cur);
      if (node?.type === "model" && hasQuoteState(runtime[cur])) targets.push(cur);
    }
    for (const e of edges) if (e.source === cur) stack.push(e.target);
  }
  for (const tid of targets) requoteSoon(tid);
}

/**
 * Upgrade a local 3D previz JPEG data URL to a hosted Cheap.dev URL when an API key is active
 * (outside `/demo`). Keeps the instant local `data:` URL on failure or when offline/signed out.
 */
function upgradePrevizDataUrl(nodeId: string, itemId: string, dataUrl: string, fileName: string) {
  if (!auth.apiKey || isDemoRoute() || !dataUrl.startsWith("data:")) return;
  void (async () => {
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], fileName, { type: blob.type || "image/jpeg" });
      const { uploadFile } = await import("./api");
      const url = await uploadFile(file);
      if (!url) return;
      useStore.setState((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  items: ((n.data.items as any[]) ?? []).map((it) => (it.id === itemId ? { ...it, url, status: undefined } : it)),
                },
              }
            : n,
        ),
      }));
    } catch {
      /* keep local data URL preview offline or if upload fails */
    }
  })();
}

/** The video a node can be bridged from: its active result, else a video media item. */
function videoResultUrl(id: string): string | undefined {
  const s = useStore.getState();
  const fromResults = (s.runtime[id]?.results ?? []).find((r) => r.type === "video" && r.url)?.url;
  if (fromResults) return fromResults;
  const n = s.nodes.find((x) => x.id === id);
  if (n?.type === "media" && n.data.media === "video") {
    return ((n.data.items as { url?: string }[]) ?? []).find((i) => i.url)?.url;
  }
  return undefined;
}

/**
 * ViMax continuity, automatic form: when a node created by "Bridge → …" finishes, its final
 * frame is wired into the stashed `bridgeTo` target so the next shot starts exactly where this
 * one ended. The engine calls this right after a done status; a frame-grab failure throws so the
 * caller can log it — the render itself has already succeeded and must not be failed.
 */
export async function continueBridgeAfterRun(sourceId: string, videoUrl: string): Promise<boolean> {
  const s = useStore.getState();
  const source = s.nodes.find((n) => n.id === sourceId);
  const targetId = String(source?.data?.bridgeTo ?? "");
  if (!source || !targetId) return false;
  const label = String(source.data.title || source.data.label || "Bridge");
  const target = s.nodes.find((n) => n.id === targetId);
  if (!target) {
    s.addLog(label, "info", "Bridge target is gone — the last frame was not sent");
    return false;
  }
  if (!imageSeat(target, s.edges)) {
    s.toast(`Bridge target has no free picture input`, "info");
    return false;
  }
  const dataUrl = await grabVideoFrame(videoUrl, "end"); // may throw — the engine logs it
  // Re-read after the await: the canvas may have moved while the frame was grabbed.
  const s2 = useStore.getState();
  const source2 = s2.nodes.find((n) => n.id === sourceId);
  const target2 = s2.nodes.find((n) => n.id === targetId);
  if (!source2 || !target2) return false;
  const seat = imageSeat(target2, s2.edges);
  if (!seat) return false;
  const srcLabel = String(source2.data.title || source2.data.label || "Bridge");
  const baseX = s2.nodes.length ? Math.max(...s2.nodes.map((n) => n.position.x)) + 420 : 80;
  const mediaNode = makeNode("media", { x: baseX, y: 120 }, { media: "image" });
  const itemId = uid();
  const fileName = `${srcLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "bridge"}-last.jpg`;
  mediaNode.data = {
    ...mediaNode.data,
    label: `Last frame · ${srcLabel}`,
    items: [{ id: itemId, url: dataUrl, name: fileName, preview: dataUrl }],
  };
  const staged = [...s2.nodes, mediaNode];
  const mediaEdge = { source: mediaNode.id, sourceHandle: "out", target: target2.id, targetHandle: seat.id };
  if (!canConnect(staged, s2.edges, mediaEdge)) return false;
  s2.snapshot("bridge-handoff");
  useStore.setState({ nodes: staged, edges: [...s2.edges, { id: `e-${uid()}`, ...mediaEdge }] });
  upgradePrevizDataUrl(mediaNode.id, itemId, dataUrl, fileName);
  requoteSoon(target2.id);
  const targetLabel = String(target2.data.title || target2.data.label || "node");
  s2.addLog(srcLabel, "ok", `Bridge hand-off → last frame wired into ${targetLabel}`);
  s2.toast(`Bridge → last frame wired into ${targetLabel}`, "ok");
  return true;
}

/**
 * Land generated portraits on their Character profile: every new image URL becomes a reference
 * item on the node, so `suggestRefs` and every compatible image input can reuse them as identity
 * anchors. Called by the engine after a run whose node carries `collectInto`.
 */
export function collectPortraitsInto(characterId: string, urls: string[]): boolean {
  const s = useStore.getState();
  const ch = s.nodes.find((n) => n.id === characterId);
  if (!ch || ch.type !== "character" || !urls.length) return false;
  const items = ((ch.data.items as { id: string; url: string; name?: string; preview?: string }[]) ?? []).slice();
  const existing = new Set(items.map((i) => i.url));
  const label = String(ch.data.title || ch.data.name || "Character");
  const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "portrait";
  let added = 0;
  for (const url of urls) {
    if (existing.has(url)) continue;
    existing.add(url);
    items.push({ id: uid(), url, name: `${slug}-portrait-${items.length + 1}.jpg`, preview: url });
    added++;
  }
  if (!added) return false;
  s.snapshot("character-portraits");
  useStore.setState({
    nodes: s.nodes.map((n) => (n.id === characterId ? { ...n, data: { ...n.data, items } } : n)),
  });
  s.addLog(label, "ok", `Added ${added} portrait${added > 1 ? "s" : ""} to the Character profile`);
  s.toast(`Portrait${added > 1 ? "s" : ""} added to ${label}`, "ok");
  return true;
}

/**
 * Debounced re-quote. Param edits fire per keystroke, so collapse a burst into one call
 * and let the estimate follow the control instead of disappearing until the user asks.
 */
const requoteTimers = new Map<string, ReturnType<typeof setTimeout>>();
function requoteSoon(id: string) {
  const prev = requoteTimers.get(id);
  if (prev) clearTimeout(prev);
  requoteTimers.set(id, setTimeout(() => {
    requoteTimers.delete(id);
    // Imported lazily: engine.ts imports this store, so a static import would cycle.
    void import("./engine").then((m) => m.quoteNode(id, { silent: true })).catch(() => undefined);
  }, 400));
}

export const useStore = create<State>((set, get) => ({
  name: "Untitled workflow",
  nodes: [],
  edges: [],
  runtime: {},
  runSnapshots: [],
  settings: migrateSettings({ ...defaultSettings, ...(readJSON<Settings>(LS_SET) ?? {}) }),
  apiKeySet: !!auth.apiKey,
  baseUrl: auth.baseUrl,
  log: [],
  toasts: [],
  past: [],
  future: [],
  clipboard: null,
  panel: { open: true, tab: "inspect" },
  sidebar: true,
  tool: "hand",
  modal: null,
  showcaseFamily: null,
  pendingLoad: null,
  quickPos: null,
  viewer: null,
  lastTag: "",
  lastTime: 0,

  setName: (name) => set({ name }),

  snapshot: (tag = "") => {
    const s = get();
    const now = Date.now();
    if (tag && tag === s.lastTag && now - s.lastTime < 1200) { set({ lastTime: now }); return; }
    set({ past: [...s.past.slice(-60), { nodes: s.nodes, edges: s.edges }], future: [], lastTag: tag, lastTime: now });
  },
  undo: () => {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    set({ past: s.past.slice(0, -1), future: [...s.future, { nodes: s.nodes, edges: s.edges }], nodes: prev.nodes, edges: prev.edges, lastTag: "" });
  },
  redo: () => {
    const s = get();
    const next = s.future[s.future.length - 1];
    if (!next) return;
    set({ future: s.future.slice(0, -1), past: [...s.past, { nodes: s.nodes, edges: s.edges }], nodes: next.nodes, edges: next.edges, lastTag: "" });
  },

  onNodesChange: (changes) =>
    set((s) => ({
      // The preset demo is locked in place on /demo: no dragging, no reshaping,
      // no ReactFlow-internal removal of its nodes. Anything the visitor added
      // is free, and off the demo route the lock does not exist.
      nodes: applyNodeChanges(
        isDemoRoute()
          ? changes.filter(
              (c) =>
                !(
                  (c.type === "position" || c.type === "dimensions" || c.type === "remove") &&
                  isLockedNode(s.nodes.find((x) => x.id === ("id" in c ? c.id : undefined)))
                ),
              )
          : changes,
        s.nodes,
      ) as FlowNode[],
    })),
  onEdgesChange: (changes) =>
    set((s) => ({
      edges: applyEdgeChanges(
        isDemoRoute()
          ? changes.filter((c) => {
              if (c.type !== "remove") return true;
              const e = s.edges.find((x) => x.id === c.id);
              return !(e && isLockedNode(s.nodes.find((n) => n.id === e.source)) && isLockedNode(s.nodes.find((n) => n.id === e.target)));
            })
          : changes,
        s.edges,
      ),
    })),

  connect: (c) => {
    const s = get();
    if (!c.source || !c.target) return;
    const src = s.nodes.find((n) => n.id === c.source);
    const t = s.nodes.find((n) => n.id === c.target);
    if (!src || !t) return;
    const port = inPorts(t).find((p) => p.id === c.targetHandle);
    if (!port) return;
    let edges = s.edges;
    // A one-slot port seats a new connection by replacing the old one — "a second drag swaps
    // the source instead of stacking" — and a prompt input is one: only one prompt node is
    // connected to a prompt at a time.
    if (portMaxFor(t, port) === 1 || isPromptInput(t, port)) edges = edges.filter((e) => !(e.target === c.target && e.targetHandle === c.targetHandle));
    if (!canConnect(s.nodes, edges, c as any)) return;
    s.snapshot();
    // Transfer any text typed in the model's prompt box into the newly connected Prompt node.
    const textKey = port.textKey;
    const demoLocked = isDemoRoute() && (isLockedNode(src) || isLockedNode(t));
    const localText =
      !demoLocked && src.type === "prompt" && t.type === "model" && textKey
        ? String((t.data.params as Record<string, unknown> | undefined)?.[textKey] ?? "").trim()
        : "";
    let nextNodes = s.nodes;
    if (localText && textKey) {
      const existing = String(src.data.text ?? "").trim();
      const merged = !existing || existing === localText ? localText : `${existing}\n${localText}`;
      nextNodes = s.nodes.map((n) => {
        if (n.id === src.id) return { ...n, data: { ...n.data, text: merged } };
        if (n.id === t.id) return { ...n, data: { ...n.data, params: { ...(n.data.params ?? {}), [textKey]: "" } } };
        return n;
      });
    }
    const nextEdges = [...edges, { id: `e-${uid()}`, source: c.source, sourceHandle: c.sourceHandle ?? "out", target: c.target, targetHandle: c.targetHandle ?? undefined }];
    set({ nodes: nextNodes, edges: nextEdges });
    if (localText) get().toast("Moved prompt text to connected Prompt node", "ok");
    requoteDownstream(nextNodes, nextEdges, s.runtime, c.target, true);
  },

  /**
   * Wire an image node's output into every video node on the canvas that takes an image.
   *
   * A finished image is usually wanted by several video nodes at once — same first frame, different
   * motion prompts — and doing that by hand means dragging five wires from one handle without
   * dropping one on empty space. Nodes that already take this image, and nodes that have no free
   * image input, are left alone rather than rewired: the button adds, it never replaces a connection
   * somebody chose.
   *
   * Returns what it did, because a silent button that connects nothing is indistinguishable from a
   * broken one.
   */
  /**
   * Add or remove one wire, the way a switch does.
   *
   * The Inspector lists every video node on the canvas with its own switch, so this acts on exactly
   * one of them: on, if the image can land there and is not already connected; off, if it is. Turning
   * a wire off removes only the edge this image put there — a node holding somebody else's picture is
   * not "on", and switching it off must not delete a connection the user made by hand.
   */
  toggleVideoLink: (source, target) => {
    const s = get();
    const src = s.nodes.find((n) => n.id === source);
    const dst = s.nodes.find((n) => n.id === target);
    if (!src || !dst || !outTypes(src).includes("image")) return false;
    const mine = s.edges.filter((e) => e.source === source && e.target === target);
    if (mine.length) {
      s.snapshot();
      set({ edges: s.edges.filter((e) => !(e.source === source && e.target === target)) });
      return false;
    }
    const seat = imageSeat(dst, s.edges);
    if (!seat) return false;
    const c = { source, sourceHandle: "out", target, targetHandle: seat.id };
    if (!canConnect(s.nodes, s.edges, c)) return false;
    // Snapshot only once the wire is certain: a press that connects nothing must not fill the undo
    // stack with states that differ in nothing.
    s.snapshot();
    set({ edges: [...s.edges, { id: `e-${uid()}`, ...c }] });
    return true;
  },

  addNode: (n) => {
    get().snapshot();
    set((s) => ({ nodes: [...s.nodes.map((x) => (x.selected ? { ...x, selected: false } : x)), { ...n, selected: true }] }));
    if (n.type === "model" && !isDemoRoute()) requoteSoon(n.id);
  },

  updateData: (id, patch, tag) => {
    get().snapshot(tag ?? `d:${id}:${Object.keys(patch).join(",")}`);
    set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)) }));
    const s = get();
    const node = s.nodes.find((n) => n.id === id);
    if (node?.type === "model" && "apiKeyProfileId" in patch) {
      set((state) => ({ runtime: { ...state.runtime, [id]: { ...state.runtime[id], quote: null, quoteUnit: undefined, quoteError: undefined, quoteStatus: undefined, quoteBasis: undefined } } }));
      if (!isDemoRoute()) requoteSoon(id);
    }
    if (node && (("text" in patch && (node.type === "prompt" || node.type === "parser")) || ("description" in patch && node.type === "character"))) {
      requoteDownstream(s.nodes, s.edges, s.runtime, id, false);
    }
  },
  updateParams: (id, patch) => {
    get().snapshot(`p:${id}:${Object.keys(patch).join(",")}`);
    const patchKeys = Object.keys(patch);
    set((s) => ({
      nodes: s.nodes.map((n) => {
        if (n.id !== id) return n;
        const prevPinned = Array.isArray(n.data.pinned) ? (n.data.pinned as string[]) : [];
        const pinned = [...new Set([...prevPinned, ...patchKeys])];
        const nextParams = { ...n.data.params, ...patch };
        if (n.data.modelId === "a2e-video" && patch.model_version === "a2e" && !("gmode" in patch) && nextParams.gmode === "text-to-video") {
          nextParams.gmode = "image-to-video";
        }
        return { ...n, data: { ...n.data, params: nextParams, pinned } };
      }),
    }));
    // A price depends on the parameters — including switching from an unpriced mode/model to a
    // priced one. Re-price instead of leaving either a stale estimate or a stale error badge.
    if (hasQuoteState(get().runtime[id])) {
      set((s) => ({ runtime: { ...s.runtime, [id]: { ...s.runtime[id], quoting: true } } }));
      requoteSoon(id);
    }
    // drop edges to ports that disappeared or now exceed their cap
    const n = get().nodes.find((x) => x.id === id);
    if (n?.type === "model") {
      const ports = inPorts(n);
      set((s) => {
        const keep: Edge[] = [];
        const counts: Record<string, number> = {};
        for (const e of s.edges) {
          if (e.target !== id) { keep.push(e); continue; }
          const port = ports.find((p) => p.id === e.targetHandle);
          if (!port) continue;
          counts[port.id] = (counts[port.id] ?? 0) + 1;
          if (counts[port.id] > portMaxFor(n, port)) continue;
          keep.push(e);
        }
        return keep.length === s.edges.length ? {} : { edges: keep };
      });
    }
  },
  setNodeSize: (id, w, h) => set((s) => ({ nodes: s.nodes.map((n) => (n.id === id ? { ...n, width: w ?? n.width, height: h ?? n.height } : n)) })),
  moveNodes: (ids, dx, dy) =>
    set((s) => ({
      nodes: s.nodes.map((n) => (ids.includes(n.id) && !(isDemoRoute() && isLockedNode(n)) ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n)),
    })),

  deleteSelected: () => {
    const s = get();
    const demo = isDemoRoute();
    const lockOf = (i: string) => demo && isLockedNode(s.nodes.find((n) => n.id === i));
    // Locked preset nodes survive, and so do the edges that hold the preset
    // together (both endpoints locked). Edges from the preset to the visitor's
    // own nodes stay deletable.
    const ids = new Set(s.nodes.filter((n) => n.selected && !lockOf(n.id)).map((n) => n.id));
    const eds = s.edges.filter((e) => (e.selected || ids.has(e.source) || ids.has(e.target)) && !(lockOf(e.source) && lockOf(e.target)));
    if (!ids.size && !eds.length) return;
    s.snapshot();
    const rt = { ...s.runtime };
    ids.forEach((i) => delete rt[i]);
    set({ nodes: s.nodes.filter((n) => !ids.has(n.id)), edges: s.edges.filter((e) => !eds.includes(e)), runtime: rt });
  },
  deleteNode: (id) => {
    const s = get();
    if (isDemoRoute() && isLockedNode(s.nodes.find((n) => n.id === id))) {
      s.toast("The preset demo is locked in place — add your own nodes around it.", "info");
      return;
    }
    s.snapshot();
    set({ nodes: s.nodes.filter((n) => n.id !== id), edges: s.edges.filter((e) => e.source !== id && e.target !== id) });
  },
  deleteEdge: (id) => {
    const s = get();
    const e = s.edges.find((x) => x.id === id);
    if (isDemoRoute() && e && isLockedNode(s.nodes.find((n) => n.id === e.source)) && isLockedNode(s.nodes.find((n) => n.id === e.target))) {
      s.toast("The preset demo is locked in place — add your own nodes around it.", "info");
      return;
    }
    s.snapshot();
    set((st) => ({ edges: st.edges.filter((x) => x.id !== id) }));
    if (e) {
      const after = get();
      requoteDownstream(after.nodes, after.edges, after.runtime, e.target, true);
    }
  },

  copy: () => {
    const s = get();
    const sel = s.nodes.filter((n) => n.selected);
    if (!sel.length) return;
    const ids = new Set(sel.map((n) => n.id));
    set({ clipboard: { nodes: structuredClone(sel), edges: s.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) } });
    s.toast(`Copied ${sel.length} node${sel.length > 1 ? "s" : ""}`, "info");
  },
  paste: () => {
    const s = get();
    if (!s.clipboard) return;
    s.snapshot();
    const map = new Map<string, string>();
    const nodes = s.clipboard.nodes.map((n) => {
      const id = uid();
      map.set(n.id, id);
      return { ...structuredClone(n), id, selected: true, position: { x: n.position.x + 40, y: n.position.y + 40 } } as FlowNode;
    });
    const edges = s.clipboard.edges.map((e) => ({ ...e, id: `e-${uid()}`, source: map.get(e.source)!, target: map.get(e.target)!, selected: false }));
    set({ nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), ...nodes], edges: [...s.edges, ...edges], clipboard: { nodes: s.clipboard.nodes.map((n) => ({ ...n, position: { x: n.position.x + 40, y: n.position.y + 40 } })), edges: s.clipboard.edges } });
  },
  duplicate: (ids) => {
    const s = get();
    const target = ids ?? s.nodes.filter((n) => n.selected).map((n) => n.id);
    if (!target.length) return;
    const prevSel = s.nodes;
    set({ nodes: s.nodes.map((n) => ({ ...n, selected: target.includes(n.id) })) });
    get().copy();
    get().paste();
    void prevSel;
  },
  expandParserBatch: (id) => {
    const s = get();
    const expansion = expandParserFanout(s.nodes, s.edges, id, uid, (nodes, edges, edge) => {
      const target = nodes.find((node) => node.id === edge.target);
      const port = target && inPorts(target).find((candidate) => candidate.id === edge.targetHandle);
      if (target && port && portMaxFor(target, port) === 1 && edges.some((existing) => existing.target === edge.target && existing.targetHandle === edge.targetHandle)) return false;
      return canConnect(nodes, edges, edge);
    });
    if (expansion.error) {
      s.toast(expansion.error, "info");
      return [];
    }
    if (expansion.itemIds.length < 2) {
      s.toast("The connected Prompt Parser has only one item — nothing to expand.", "info");
      return [];
    }
    s.snapshot("batch-expand");
    const invalid = new Set<string>([id]);
    const stack = [id];
    while (stack.length) {
      const source = stack.pop()!;
      for (const edge of s.edges.filter((candidate) => candidate.source === source)) {
        if (invalid.has(edge.target)) continue;
        invalid.add(edge.target);
        stack.push(edge.target);
      }
    }
    const runtime = { ...s.runtime };
    for (const nodeId of invalid) {
      if (s.nodes.find((node) => node.id === nodeId)?.type !== "model") continue;
      runtime[nodeId] = { ...runtime[nodeId], status: "idle", results: undefined, error: undefined, finishedAt: undefined, message: "Inputs expanded into per-item model nodes" };
    }
    set({ nodes: expansion.nodes, edges: expansion.edges, runtime });
    const note = expansion.skippedOutgoing ? ` · ${expansion.skippedOutgoing} downstream connection${expansion.skippedOutgoing === 1 ? " was" : "s were"} not copied because the destination is single-input` : "";
    s.toast(`Expanded into ${expansion.itemIds.length} prompt items${note}. Select them and choose Run fan-out to execute independently.`, "ok");
    return expansion.itemIds;
  },
  saveSelectedSubworkflow: (rawName) => {
    const s = get();
    const name = rawName.trim();
    const selected = s.nodes.filter((node) => node.selected);
    if (!name) { s.toast("Give this reusable subworkflow a name.", "info"); return false; }
    if (!selected.length) { s.toast("Select the nodes to save as a subworkflow.", "info"); return false; }
    const ids = new Set(selected.map((node) => node.id));
    const nodes = selected.map((node) => {
      const data = { ...node.data };
      if (Array.isArray(data.items)) data.items = data.items.filter((item: any) => item.url).map(({ id, url, name }: any) => ({ id, url, name }));
      return { ...node, data, selected: false, measured: undefined } as FlowNode;
    });
    const edges = s.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)).map((edge) => ({ ...edge, selected: false }));
    subworkflowLibrary.save({ schemaVersion: 1, name, nodes, edges });
    s.toast(`Saved “${name}” as a reusable subworkflow · ${nodes.length} nodes, ${edges.length} internal connections`, "ok");
    return true;
  },
  insertSubworkflow: (workflow) => {
    const s = get();
    if (!workflow.nodes.length) { s.toast("That subworkflow has no nodes to insert.", "info"); return; }
    const idMap = new Map(workflow.nodes.map((node) => [node.id, uid()]));
    const minX = Math.min(...workflow.nodes.map((node) => node.position.x));
    const minY = Math.min(...workflow.nodes.map((node) => node.position.y));
    const rightEdge = s.nodes.length ? Math.max(...s.nodes.map((node) => node.position.x + (node.width ?? 300))) : 80;
    const dx = rightEdge + 100 - minX;
    const dy = 100 - minY;
    const nodes = workflow.nodes.map((node) => ({
      ...structuredClone(node),
      id: idMap.get(node.id)!,
      selected: true,
      position: { x: node.position.x + dx, y: node.position.y + dy },
    } as FlowNode));
    const edges = workflow.edges
      .filter((edge) => idMap.has(edge.source) && idMap.has(edge.target))
      .map((edge) => ({ ...edge, id: `e-${uid()}`, source: idMap.get(edge.source)!, target: idMap.get(edge.target)!, selected: false }));
    s.snapshot("insert-subworkflow");
    set({ nodes: [...s.nodes.map((node) => ({ ...node, selected: false })), ...nodes], edges: [...s.edges, ...edges] });
    s.toast(`Inserted “${workflow.name}” · ${nodes.length} nodes`, "ok");
  },
  selectAll: () => set((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) })),

  align: (mode, opts) => {
    const s = get();
    const targets = selectLayoutTargets(s.nodes, "selection");
    if (targets.length < 2) return;
    const movingIds = new Set(targets.map((n) => n.id));
    const frameMembers = captureFrameMembers(s.nodes, movingIds);
    const pos = computeAlign(targets, mode, {
      gap: opts?.gap,
      snap: s.settings.snap,
      gridSize: s.settings.gridSize,
    });
    if (!pos.size) return;
    s.snapshot(`align:${mode}`);
    const moved = s.nodes.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id)! } : n));
    set({ nodes: applyFrameFits(moved, frameMembers) });
  },

  arrangeGrid: (opts) => {
    const s = get();
    const sel = selectLayoutTargets(s.nodes, "selection");
    const scope = opts?.scope ?? (sel.length > 1 ? "selection" : "all");
    const targets = selectLayoutTargets(s.nodes, scope);
    if (!targets.length) return;
    const movingIds = new Set(targets.map((n) => n.id));
    const frameMembers = captureFrameMembers(s.nodes, movingIds);
    const { positions, cols, rows } = computeGrid(targets, {
      cols: opts?.cols,
      gap: opts?.gap,
      snap: s.settings.snap,
      gridSize: s.settings.gridSize,
    });
    if (!positions.size) return;
    s.snapshot("arrange-grid");
    const moved = s.nodes.map((n) => (positions.has(n.id) ? { ...n, position: positions.get(n.id)! } : n));
    set({ nodes: applyFrameFits(moved, frameMembers) });
    s.toast(`Arranged ${targets.length} node${targets.length === 1 ? "" : "s"} in ${cols}×${rows} grid`, "ok");
  },

  matchWidth: (mode = "max") => {
    const s = get();
    const targets = selectLayoutTargets(s.nodes, "selection");
    const width = computeMatchWidth(targets, mode);
    if (width == null) return;
    const targetIds = new Set(targets.map((n) => n.id));
    const frameMembers = captureFrameMembers(s.nodes, targetIds);
    s.snapshot("match-width");
    const resized = s.nodes.map((n) => (targetIds.has(n.id) ? { ...n, width } : n));
    set({ nodes: applyFrameFits(resized, frameMembers) });
    s.toast(`Matched ${targets.length} nodes to ${width}px wide`, "ok");
  },

  groupInFrame: (title = "Group") => {
    const s = get();
    const members = s.nodes.filter((n) => n.selected && n.type !== "frame");
    if (!members.length) return null;
    const bounds = fitFrameBounds(members);
    const frame = makeNode("frame", { x: bounds.x, y: bounds.y });
    frame.width = bounds.width;
    frame.height = bounds.height;
    frame.data = { ...frame.data, title };
    frame.selected = false;
    s.snapshot("group-in-frame");
    // Place the frame before its members so it renders cleanly behind them.
    set({ nodes: [frame, ...s.nodes] });
    s.toast(`Grouped ${members.length} node${members.length === 1 ? "" : "s"} in frame`, "ok");
    return frame.id;
  },

  fitFrame: (id) => {
    const s = get();
    let frameIds: string[] = [];
    if (id) {
      frameIds = [id];
    } else {
      const selFrames = s.nodes.filter((n) => n.selected && n.type === "frame").map((n) => n.id);
      if (selFrames.length) {
        frameIds = selFrames;
      } else {
        const selNonFrameIds = new Set(s.nodes.filter((n) => n.selected && n.type !== "frame").map((n) => n.id));
        if (selNonFrameIds.size) {
          frameIds = [...captureFrameMembers(s.nodes, selNonFrameIds).keys()];
        } else {
          frameIds = s.nodes.filter((n) => n.type === "frame").map((n) => n.id);
        }
      }
    }
    const frameMembers = new Map<string, string[]>();
    for (const fid of frameIds) {
      const f = s.nodes.find((n) => n.id === fid && n.type === "frame");
      if (!f) continue;
      const members = membersOfFrame(s.nodes, f).map((n) => n.id);
      if (members.length) frameMembers.set(fid, members);
    }
    if (!frameMembers.size) return 0;
    s.snapshot("fit-frame");
    set({ nodes: applyFrameFits(s.nodes, frameMembers) });
    s.toast(`Fitted ${frameMembers.size} frame${frameMembers.size === 1 ? "" : "s"} to contents`, "ok");
    return frameMembers.size;
  },

  tidyFrame: (id, opts) => {
    const s = get();
    const frame = s.nodes.find((n) => n.id === id && n.type === "frame");
    if (!frame) return;
    const members = membersOfFrame(s.nodes, frame);
    if (!members.length) return;
    const memberIds = new Set(members.map((n) => n.id));
    const layoutOpts: LayoutOpts = {
      gap: opts?.gap,
      cols: opts?.cols,
      direction: opts?.direction,
      snap: s.settings.snap,
      gridSize: s.settings.gridSize,
    };
    const pos = opts?.direction
      ? computeAutoLayout(s.nodes.map((n) => ({ ...n, selected: memberIds.has(n.id) })), s.edges, { ...layoutOpts, scope: "selection" })
      : computeGrid(members, layoutOpts).positions;
    if (!pos.size) return;
    s.snapshot("tidy-frame");
    const moved = s.nodes.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id)! } : n));
    set({ nodes: applyFrameFits(moved, new Map([[id, [...memberIds]]])) });
    s.toast(`Arranged ${members.length} node${members.length === 1 ? "" : "s"} in frame`, "ok");
  },

  autoLayout: (opts) => {
    const s = get();
    const scope = opts?.scope ?? "all";
    const targets = selectLayoutTargets(s.nodes, scope);
    if (!targets.length) return;
    const movingIds = new Set(targets.map((n) => n.id));
    const frameMembers = captureFrameMembers(s.nodes, movingIds);
    const pos = computeAutoLayout(s.nodes, s.edges, {
      direction: opts?.direction ?? "lr",
      scope,
      gap: opts?.gap,
      snap: s.settings.snap,
      gridSize: s.settings.gridSize,
    });
    if (!pos.size) return;
    s.snapshot(`auto-layout:${opts?.direction ?? "lr"}`);
    const moved = s.nodes.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id)! } : n));
    set({ nodes: applyFrameFits(moved, frameMembers) });
  },

  switchNodeModel: (id, targetModelId) => {
    const s = get();
    const node = s.nodes.find((n) => n.id === id && n.type === "model");
    if (!node) return false;
    const fromDef = getDef(node.data.modelId);
    const toDef = getDef(targetModelId);
    if (!fromDef || !toDef || fromDef.id === toDef.id) return false;
    const nextParams = transferParams(fromDef, node.data.params ?? {}, toDef);
    const plan = planEdgeRemap(s.edges, id, fromDef, node.data.params ?? {}, toDef, nextParams);
    s.snapshot(`switch-model:${id}`);
    const remapMap = new Map(plan.remap.map((r) => [r.edge.id, r.toHandle]));
    const dropIds = new Set(plan.drop.map((d) => d.edge.id));
    const nextEdges = s.edges
      .filter((e) => !dropIds.has(e.id))
      .map((e) => (remapMap.has(e.id) ? { ...e, targetHandle: remapMap.get(e.id)! } : e));
    const nextNodes = s.nodes.map((n) =>
      n.id === id
        ? { ...n, data: { ...n.data, modelId: toDef.id, params: nextParams } }
        : n,
    );
    const prevRt = s.runtime[id];
    set({
      nodes: nextNodes,
      edges: nextEdges,
      runtime: prevRt
        ? { ...s.runtime, [id]: { ...prevRt, quote: null, quoteUnit: undefined, quoteError: undefined, quoteStatus: undefined, quoteBasis: undefined } }
        : s.runtime,
    });
    const detail = [
      plan.remap.length ? `${plan.remap.length} wire${plan.remap.length > 1 ? "s" : ""} remapped` : "",
      plan.drop.length ? `${plan.drop.length} dropped` : "",
    ].filter(Boolean).join(", ");
    s.toast(`Switched to ${toDef.name}${detail ? ` (${detail})` : ""}`, plan.drop.length ? "info" : "ok");
    requoteDownstream(nextNodes, nextEdges, get().runtime, id, true);
    return true;
  },

  activateTake: (id, takeId) => {
    const s = get();
    const rt = s.runtime[id];
    const take = rt?.takes?.find((t) => t.id === takeId);
    if (!take) return;
    set({
      runtime: {
        ...s.runtime,
        [id]: { ...rt, status: "done", results: take.results, activeTakeId: take.id, coins: take.coins, finishedAt: take.createdAt },
      },
    });
    s.toast(`Activated take (${take.modelName})`, "info");
  },

  toggleStarTake: (id, takeId) => {
    const s = get();
    const rt = s.runtime[id];
    if (!rt?.takes?.length) return;
    set({
      runtime: {
        ...s.runtime,
        [id]: {
          ...rt,
          takes: rt.takes.map((t) => (t.id === takeId ? { ...t, starred: !t.starred } : t)),
        },
      },
    });
  },

  deleteTake: (id, takeId) => {
    const s = get();
    const rt = s.runtime[id];
    if (!rt?.takes?.length) return;
    const remaining = rt.takes.filter((t) => t.id !== takeId);
    const active = rt.activeTakeId === takeId ? remaining[remaining.length - 1] : remaining.find((t) => t.id === rt.activeTakeId);
    set({
      runtime: {
        ...s.runtime,
        [id]: { ...rt, takes: remaining, activeTakeId: active?.id, results: active?.results ?? (remaining.length ? rt.results : undefined) },
      },
    });
  },

  applyRoutePlan: (plan) => {
    const s = get();
    if (!plan.changes.length) return 0;
    s.snapshot(`optimize:${plan.profile}`);
    let nextNodes = [...s.nodes];
    let nextEdges = [...s.edges];
    const nextRuntime = { ...s.runtime };
    let applied = 0;
    for (const ch of plan.changes) {
      const node = nextNodes.find((n) => n.id === ch.nodeId && n.type === "model");
      const fromDef = node ? getDef(node.data.modelId) : undefined;
      const toDef = getDef(ch.toModelId);
      if (!node || !fromDef || !toDef) continue;
      const remapMap = new Map(ch.edgePlan.remap.map((r) => [r.edge.id, r.toHandle]));
      const dropIds = new Set(ch.edgePlan.drop.map((d) => d.edge.id));
      nextEdges = nextEdges
        .filter((e) => !dropIds.has(e.id))
        .map((e) => (remapMap.has(e.id) ? { ...e, targetHandle: remapMap.get(e.id)! } : e));
      nextNodes = nextNodes.map((n) =>
        n.id === ch.nodeId ? { ...n, data: { ...n.data, modelId: toDef.id, params: ch.nextParams } } : n,
      );
      if (nextRuntime[ch.nodeId]) {
        nextRuntime[ch.nodeId] = { ...nextRuntime[ch.nodeId], quote: ch.afterUsd, quoteError: undefined, quoteStatus: undefined };
      }
      applied++;
    }
    set({ nodes: nextNodes, edges: nextEdges, runtime: nextRuntime });
    s.toast(`Optimized ${applied} node${applied === 1 ? "" : "s"} (${plan.profile})`, "ok");
    return applied;
  },

  mountEntityToFrame: (entityId, frameId) => {
    const s = get();
    const entity = s.nodes.find((n) => n.id === entityId && n.type === "character");
    if (!entity) return 0;
    let targets: FlowNode[] = [];
    if (frameId) {
      const f = s.nodes.find((n) => n.id === frameId && n.type === "frame");
      targets = f ? membersOfFrame(s.nodes, f).filter((n) => n.type === "model") : [];
    } else {
      const wrapping = [...captureFrameMembers(s.nodes, new Set([entityId])).keys()][0];
      if (wrapping) {
        const f = s.nodes.find((n) => n.id === wrapping);
        if (f) targets = membersOfFrame(s.nodes, f).filter((n) => n.type === "model");
      }
      if (!targets.length) targets = s.nodes.filter((n) => n.type === "model");
    }
    const newEdges: Edge[] = [];
    for (const target of targets) {
      const alreadyImg = s.edges.some((e) => e.source === entityId && e.target === target.id);
      if (alreadyImg) continue;
      const seat = imageSeat(target, [...s.edges, ...newEdges]);
      if (!seat) continue;
      const c = { source: entityId, sourceHandle: "out", target: target.id, targetHandle: seat.id };
      if (canConnect(s.nodes, [...s.edges, ...newEdges], c)) {
        newEdges.push({ id: `e-${uid()}`, ...c });
      }
    }
    if (!newEdges.length) {
      s.toast("No unlinked compatible nodes found", "info");
      return 0;
    }
    s.snapshot("mount-entity");
    set({ edges: [...s.edges, ...newEdges] });
    s.toast(`Mounted entity to ${newEdges.length} node${newEdges.length === 1 ? "" : "s"}`, "ok");
    return newEdges.length;
  },

  localizeNode: (sourceId, langCodes) => {
    const s = get();
    const src = s.nodes.find((n) => n.id === sourceId);
    if (!src || !langCodes.length) return null;
    const { nodes, edges, frame } = planLocalizationFanout(src, langCodes, uid);
    s.snapshot("localize-fanout");
    set({ nodes: [frame, ...s.nodes, ...nodes], edges: [...s.edges, ...edges] });
    s.toast(`Created ${nodes.length} localized variant${nodes.length === 1 ? "" : "s"}`, "ok");
    return frame.id;
  },

  setPrevizScene: (previzScene) => set({ previzScene }),
  setStoryboardPlan: (storyboardPlan) => set({ storyboardPlan }),

  capturePrevizToCanvas: (dataUrl, label, prompt) => {
    const s = get();
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 420 : 80;
    const baseY = 120;
    const mediaNode = makeNode("media", { x: baseX, y: baseY }, { media: "image" });
    const itemId = uid();
    const fileName = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "previz"}.jpg`;
    mediaNode.data = { ...mediaNode.data, label: `Previz · ${label}`, items: [{ id: itemId, url: dataUrl, name: fileName, preview: dataUrl }] };
    const promptNode = makeNode("prompt", { x: baseX, y: baseY + 330 });
    promptNode.data = { ...promptNode.data, label: `Blocking · ${label}`, text: prompt };
    s.snapshot("previz-capture");
    set({ nodes: [...s.nodes, mediaNode, promptNode] });
    upgradePrevizDataUrl(mediaNode.id, itemId, dataUrl, fileName);
    s.toast(`Captured "${label}" → canvas`, "ok");
    return mediaNode.id;
  },

  sendPrevizCaptureToNode: ({ dataUrl, label, prompt, targetId }) => {
    const s = get();
    const target = s.nodes.find((n) => n.id === targetId);
    if (!target) return null;
    const seat = imageSeat(target, s.edges);
    if (!seat) {
      const why = imageSeatWhy(target, s.edges);
      s.toast(why === "pasted" ? "That node's picture input is filled by a pasted link" : "That node has no free picture input", "info");
      return null;
    }
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 420 : 80;
    const baseY = 120;
    const mediaNode = makeNode("media", { x: baseX, y: baseY }, { media: "image" });
    const itemId = uid();
    const fileName = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "previz"}.jpg`;
    mediaNode.data = { ...mediaNode.data, label: `Previz · ${label}`, items: [{ id: itemId, url: dataUrl, name: fileName, preview: dataUrl }] };
    // Stage the new node into the list before validating: canConnect looks its source up, and a
    // node that isn't in the list yet would read as "no such source" and refuse everything.
    const staged = [...s.nodes, mediaNode];
    const mediaEdge = { source: mediaNode.id, sourceHandle: "out", target: target.id, targetHandle: seat.id };
    if (!canConnect(staged, s.edges, mediaEdge)) return null;
    // The blocking description rides along as a Prompt node — but a prompt input holds one
    // connected source, so when the target already has one, the user's prompt stays put and
    // only the frame is sent. The toast says which happened.
    const promptPort = prompt.trim()
      ? inPorts(target).find((p) => p.id === "prompt" && (Array.isArray(p.type) ? p.type.includes("text") : p.type === "text"))
      : undefined;
    const promptNode = makeNode("prompt", { x: baseX, y: baseY + 330 });
    promptNode.data = { ...promptNode.data, label: `Blocking · ${label}`, text: prompt };
    const hasPromptWire = !!promptPort && s.edges.some((e) => e.target === target.id && e.targetHandle === promptPort.id);
    const wirePrompt = !!promptPort && !hasPromptWire;
    const promptEdge = wirePrompt && promptPort
      ? { source: promptNode.id, sourceHandle: "out", target: target.id, targetHandle: promptPort.id }
      : null;
    s.snapshot("previz-send-to-node");
    set({
      nodes: [...staged, ...(wirePrompt ? [promptNode] : [])],
      edges: [...s.edges, { id: `e-${uid()}`, ...mediaEdge }, ...(promptEdge ? [{ id: `e-${uid()}`, ...promptEdge }] : [])],
    });
    upgradePrevizDataUrl(mediaNode.id, itemId, dataUrl, fileName);
    requoteSoon(target.id);
    const targetLabel = target.data.title || target.data.label || "node";
    if (!get().apiKeySet) {
      s.toast("Capture wired locally — add an API key so it can upload and generate", "info");
    } else {
      const suffix = wirePrompt || !promptPort ? "" : " (kept existing prompt)";
      s.toast(`Sent "${label}" → ${targetLabel}${suffix}`, "ok");
    }
    return mediaNode.id;
  },

  /**
   * ViMax continuity, direct form: grab the last frame of a rendered video (or a video media
   * node) and wire it into another node's free picture input. Image only — the target's own
   * prompt is never touched.
   */
  sendVideoLastFrameToNode: async ({ sourceId, targetId }) => {
    const videoUrl = videoResultUrl(sourceId);
    if (!videoUrl) {
      get().toast("That node has no rendered video to grab a frame from", "info");
      return null;
    }
    let dataUrl: string;
    try {
      dataUrl = await grabVideoFrame(videoUrl, "end");
    } catch (e: any) {
      get().toast(e?.message ?? "Couldn't grab the video's last frame", "err");
      return null;
    }
    // Re-read the graph: the grab took time and the canvas may have moved on.
    const s = get();
    const source = s.nodes.find((n) => n.id === sourceId);
    const target = s.nodes.find((n) => n.id === targetId);
    if (!source || !target) return null;
    const seat = imageSeat(target, s.edges);
    if (!seat) {
      const why = imageSeatWhy(target, s.edges);
      s.toast(why === "pasted" ? "That node's picture input is filled by a pasted link" : "That node has no free picture input", "info");
      return null;
    }
    const label = String(source.data.title || source.data.label || "video");
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 420 : 80;
    const mediaNode = makeNode("media", { x: baseX, y: 120 }, { media: "image" });
    const itemId = uid();
    const fileName = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "frame"}-last.jpg`;
    mediaNode.data = { ...mediaNode.data, label: `Last frame · ${label}`, items: [{ id: itemId, url: dataUrl, name: fileName, preview: dataUrl }] };
    const staged = [...s.nodes, mediaNode];
    const mediaEdge = { source: mediaNode.id, sourceHandle: "out", target: target.id, targetHandle: seat.id };
    if (!canConnect(staged, s.edges, mediaEdge)) return null;
    s.snapshot("video-last-frame-to-node");
    set({ nodes: staged, edges: [...s.edges, { id: `e-${uid()}`, ...mediaEdge }] });
    upgradePrevizDataUrl(mediaNode.id, itemId, dataUrl, fileName);
    requoteSoon(target.id);
    const targetLabel = String(target.data.title || target.data.label || "node");
    if (!get().apiKeySet) {
      s.toast("Frame wired locally — add an API key so it can upload and generate", "info");
    } else {
      s.toast(`Last frame of "${label}" → ${targetLabel}`, "ok");
    }
    return mediaNode.id;
  },

  /**
   * ViMax continuity, bridge form: the clip that carries the cut. Grabs the source's last frame,
   * builds a short Wan 3.0 first-frame clip (the bridge prompt is editable), and — when a target
   * is chosen — stashes it as `bridgeTo` so the engine wires the bridge's own last frame into
   * that target the moment it renders (see `continueBridgeAfterRun`).
   */
  createVideoBridge: async ({ sourceId, targetId, prompt }) => {
    const s0 = get();
    const source0 = s0.nodes.find((n) => n.id === sourceId);
    if (!source0) return null;
    const videoUrl = videoResultUrl(sourceId);
    if (!videoUrl) {
      s0.toast("That node has no rendered video to bridge from", "info");
      return null;
    }
    // Validate the stashed target before spending a frame grab on it.
    let targetLabel = "";
    if (targetId) {
      const t = s0.nodes.find((n) => n.id === targetId);
      const seat = t ? imageSeat(t, s0.edges) : null;
      if (!t || !seat) {
        const why = t ? imageSeatWhy(t, s0.edges) : null;
        s0.toast(
          !t ? "The bridge target no longer exists" : why === "pasted" ? "That node's picture input is filled by a pasted link" : "That node has no free picture input",
          "info"
        );
        return null;
      }
      targetLabel = String(t.data.title || t.data.label || "node");
    }
    let dataUrl: string;
    try {
      dataUrl = await grabVideoFrame(videoUrl, "end");
    } catch (e: any) {
      get().toast(e?.message ?? "Couldn't grab the video's last frame", "err");
      return null;
    }
    const s = get();
    const source = s.nodes.find((n) => n.id === sourceId);
    if (!source) return null;
    const label = String(source.data.title || source.data.label || "video");
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 420 : 80;
    const frameNode = makeNode("media", { x: baseX, y: 120 }, { media: "image" });
    const itemId = uid();
    const fileName = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "bridge"}-frame.jpg`;
    frameNode.data = { ...frameNode.data, label: `Bridge frame · ${label}`, items: [{ id: itemId, url: dataUrl, name: fileName, preview: dataUrl }] };
    const bridge = makeNode("model", { x: baseX + 440, y: 160 }, { modelId: "wan-3.0" });
    bridge.data = {
      ...bridge.data,
      label: `Bridge · ${label}`,
      params: { ...(bridge.data.params ?? {}), mode: "first-frame", resolution: "480P", duration: 3 },
      ...(targetId ? { bridgeTo: targetId } : {}),
    };
    const promptNode = makeNode("prompt", { x: baseX + 440, y: 440 });
    promptNode.data = { ...promptNode.data, label: `Bridge prompt · ${label}`, text: (prompt ?? BRIDGE_PROMPT).trim() || BRIDGE_PROMPT };
    const staged = [...s.nodes, frameNode, bridge, promptNode];
    const frameEdge = { source: frameNode.id, sourceHandle: "out", target: bridge.id, targetHandle: "firstFrame" };
    const promptEdge = { source: promptNode.id, sourceHandle: "out", target: bridge.id, targetHandle: "prompt" };
    // The bridge is brand new — if either wire refuses here, something is structurally wrong.
    if (!canConnect(staged, s.edges, frameEdge)) return null;
    const wirePrompt = canConnect(staged, s.edges, promptEdge);
    s.snapshot("video-bridge");
    set({
      nodes: staged,
      edges: [...s.edges, { id: `e-${uid()}`, ...frameEdge }, ...(wirePrompt ? [{ id: `e-${uid()}`, ...promptEdge }] : [])],
    });
    upgradePrevizDataUrl(frameNode.id, itemId, dataUrl, fileName);
    requoteSoon(bridge.id);
    if (!get().apiKeySet) {
      s.toast("Bridge built locally — add an API key so it can generate", "info");
    } else if (targetId) {
      s.toast(`Bridge ready — when it renders, its last frame auto-wires into ${targetLabel}`, "ok");
    } else {
      s.toast("Bridge ready — run it, then send its last frame onward", "ok");
    }
    return bridge.id;
  },

  /**
   * Auto-fill a picture input from the canvas — the deterministic tier of ViMax's reference
   * selector: character profiles first (identity anchors), then finished image results most
   * recent first, then still image sets. Wired in that order until the port is full, and only
   * among candidates the connection rules already accept (type, capacity, no loops).
   */
  suggestRefs: ({ targetId, portId }) => {
    const s = get();
    const t = s.nodes.find((n) => n.id === targetId);
    const port = t ? inPorts(t).find((p) => p.id === portId) : undefined;
    if (!t || !port) return 0;
    const want = Array.isArray(port.type) ? port.type : [port.type];
    if (!want.includes("image")) {
      s.toast("Auto-fill works on picture inputs", "info");
      return 0;
    }
    const typeRank = (n: FlowNode): number => {
      if (n.type === "character") return 0;
      if (n.type === "model") return (s.runtime[n.id]?.results ?? []).some((r) => r.type === "image") ? 1 : 9;
      if (n.type === "media") return n.data.media === "image" ? 2 : 9;
      return 9; // preview / parser / prompt — never auto-wired as a reference
    };
    const recency = (id: string) => s.runtime[id]?.finishedAt ?? 0;
    const rows: { c: ConnCandidate; n: FlowNode }[] = [];
    for (const c of connCandidates(s.nodes, s.edges, targetId, portId)) {
      if (!c.addable || c.connected) continue;
      const n = s.nodes.find((x) => x.id === c.id);
      if (!n || typeRank(n) >= 9) continue;
      rows.push({ c, n });
    }
    rows.sort((a, b) => typeRank(a.n) - typeRank(b.n) || recency(b.n.id) - recency(a.n.id));
    if (!rows.length) {
      s.toast("No unconnected picture sources left to wire", "info");
      return 0;
    }
    let edgesNow = s.edges;
    let wired = 0;
    for (const { c } of rows) {
      const edge = { id: `e-${uid()}`, source: c.id, sourceHandle: c.sourceHandle, target: targetId, targetHandle: portId };
      if (!canConnect(s.nodes, edgesNow, edge)) continue;
      edgesNow = [...edgesNow, edge];
      wired++;
    }
    if (!wired) {
      s.toast("Every compatible source is already connected", "info");
      return 0;
    }
    s.snapshot("suggest-refs");
    set({ edges: edgesNow });
    requoteSoon(targetId);
    s.toast(`Wired ${wired} reference${wired > 1 ? "s" : ""}`, "ok");
    return wired;
  },

  /**
   * Compare — the ViMax best-of-k shape as a canvas action: a wired twin of this node placed
   * below it, with every incoming wire copied (the clipboard deliberately keeps only wires
   * *between* copied nodes, so a plain duplicate arrives unplugged). The twin always runs; this
   * node keeps its result when it has one, so the two sit side by side. Switch the twin's model
   * and re-run it to compare across models instead of takes.
   */
  twinNode: (id) => {
    const s = get();
    const src = s.nodes.find((n) => n.id === id);
    if (!src || src.type !== "model") return null;
    const clone = { ...structuredClone(src), id: uid(), selected: false, position: { x: src.position.x, y: src.position.y + 380 } } as FlowNode;
    const inbound = s.edges.filter((e) => e.target === id);
    const staged = [...s.nodes, clone];
    const newEdges: Edge[] = [];
    for (const e of inbound) {
      const ne = { id: `e-${uid()}`, source: e.source, sourceHandle: e.sourceHandle, target: clone.id, targetHandle: e.targetHandle };
      if (canConnect(staged, [...s.edges, ...newEdges], ne)) newEdges.push(ne);
    }
    s.snapshot("twin-compare");
    set({ nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), clone], edges: [...s.edges, ...newEdges] });
    const origDone = !!s.runtime[id]?.results?.length;
    s.toast(
      origDone ? "Twin created and running — this result stays for side-by-side comparison" : "Twin created — both are running",
      "info"
    );
    // engine.ts imports this store, so the run goes through the same lazy path requoteSoon uses.
    void import("./engine")
      .then((m) => m.runNodes([id, clone.id], false, origDone ? [clone.id] : [id, clone.id]))
      .catch(() => undefined);
    return clone.id;
  },

  /**
   * Portrait sheet for a Character profile: a Nano Banana node whose prompt carries the profile's
   * identity, optionally anchored by the reference photos already on it. The node is tagged
   * `collectInto` so the engine lands its images back on the profile the moment it renders —
   * identity refs then feed `suggestRefs` and every compatible image input.
   */
  createCharacterPortraits: (characterId) => {
    const s = get();
    const ch = s.nodes.find((n) => n.id === characterId);
    if (!ch || ch.type !== "character") return null;
    const name = String(ch.data.title ?? ch.data.name ?? "").trim() || "the character";
    const desc = String(ch.data.description ?? "").trim().slice(0, 900);
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 420 : 80;
    const promptNode = makeNode("prompt", { x: baseX, y: 120 });
    const text = `Character portrait of ${name}: ${desc || "consistent face, hairstyle and wardrobe"}. Front-facing head-and-shoulders view on a neutral background with even lighting — a reference image for keeping this character identical across every shot.`;
    promptNode.data = { ...promptNode.data, label: `Portrait prompt · ${name}`, text };
    const img = makeNode("model", { x: baseX + 440, y: 160 }, { modelId: "nano-banana" });
    img.data = {
      ...img.data,
      label: `Portraits · ${name}`,
      params: { ...(img.data.params ?? {}), aspect_ratio: "3:4" },
      collectInto: characterId,
    };
    const staged = [...s.nodes, promptNode, img];
    const newEdges: Edge[] = [];
    const pEdge = { id: `e-${uid()}`, source: promptNode.id, sourceHandle: "out", target: img.id, targetHandle: "prompt" };
    if (canConnect(staged, s.edges, pEdge)) newEdges.push(pEdge);
    // Existing reference photos anchor the new portrait — but only when there are any: an edge
    // carrying nothing but the profile's text has no business on an image port.
    const hasRefs = ((ch.data.items as { url?: string }[]) ?? []).some((i) => i.url);
    if (hasRefs) {
      const cEdge = { id: `e-${uid()}`, source: characterId, sourceHandle: "out", target: img.id, targetHandle: "images" };
      if (canConnect(staged, [...s.edges, ...newEdges], cEdge)) newEdges.push(cEdge);
    }
    if (!newEdges.some((e) => e.targetHandle === "prompt")) return null;
    s.snapshot("character-portraits");
    set({ nodes: [...s.nodes.map((n) => ({ ...n, selected: false })), promptNode, img], edges: [...s.edges, ...newEdges] });
    requoteSoon(img.id);
    s.toast(`Portrait run started for ${name} — results land on the profile automatically`, "info");
    void import("./engine")
      .then((m) => m.runNodes([img.id], false, [img.id]))
      .catch(() => undefined);
    return img.id;
  },

  syncPrevizCamsToCanvas: (shots, title) => {
    const s = get();
    if (!shots.length) return "";
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 440 : 80;
    const baseY = 120;
    const cols = Math.min(3, shots.length);
    const cellW = 360;
    const cellH = 340;
    const rows = Math.ceil(shots.length / cols);
    const frameNode: FlowNode = {
      id: uid(),
      type: "frame",
      position: { x: baseX - 28, y: baseY - 52 },
      style: { width: cols * cellW + 32, height: rows * cellH + 68 },
      data: { label: title, color: "#38bdf8" },
    };
    const created: FlowNode[] = [];
    const toUpload: [string, string, string, string][] = [];
    shots.forEach((shot, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const n = makeNode("media", { x: baseX + col * cellW, y: baseY + row * cellH }, { media: "image" });
      const itemId = uid();
      const fileName = `${shot.label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || `cam-${i + 1}`}.jpg`;
      n.data = { ...n.data, label: shot.label, items: [{ id: itemId, url: shot.dataUrl, name: fileName, preview: shot.dataUrl }], note: shot.prompt };
      created.push(n);
      toUpload.push([n.id, itemId, shot.dataUrl, fileName]);
    });
    s.snapshot("previz-sync-cams");
    set({ nodes: [frameNode, ...s.nodes, ...created] });
    for (const [nid, iid, url, name] of toUpload) upgradePrevizDataUrl(nid, iid, url, name);
    s.toast(`Synced ${shots.length} camera frames to canvas`, "ok");
    return frameNode.id;
  },

  exportPrevizSnapsToStoryboard: (snaps, title) => {
    const s = get();
    if (!snaps.length) return "";
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 440 : 80;
    const baseY = 120;
    const cols = Math.min(4, snaps.length);
    const cellW = 368;
    const cellH = 340;
    const rows = Math.ceil(snaps.length / cols);
    const frameNode: FlowNode = {
      id: uid(),
      type: "frame",
      zIndex: -1,
      position: { x: baseX - 28, y: baseY - 52 },
      style: { width: cols * cellW + 32, height: rows * cellH + 68 },
      data: { title, color: "#f59e0b" },
    };
    const created: FlowNode[] = [];
    const toUpload: [string, string, string, string][] = [];
    snaps.forEach((sn, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const n = makeNode("media", { x: baseX + col * cellW, y: baseY + row * cellH }, { media: "image" });
      const itemId = uid();
      const fileName = `shot-${String(i + 1).padStart(2, "0")}-${sn.label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "snap"}.jpg`;
      n.data = {
        ...n.data,
        label: `Shot ${String(i + 1).padStart(2, "0")} · ${sn.label}`,
        items: [{ id: itemId, url: sn.dataUrl, name: fileName, preview: sn.dataUrl }],
        note: sn.prompt,
        durationSec: sn.durationSec ?? 3,
        previzSnap: true,
      };
      created.push(n);
      toUpload.push([n.id, itemId, sn.dataUrl, fileName]);
    });
    s.snapshot("previz-storyboard");
    set({ nodes: [frameNode, ...s.nodes, ...created], storyboardFrameId: frameNode.id, modal: "storyboard" });
    for (const [nid, iid, url, name] of toUpload) upgradePrevizDataUrl(nid, iid, url, name);
    s.toast(`Exported ${snaps.length} shot${snaps.length === 1 ? "" : "s"} to Storyboard Studio`, "ok");
    return frameNode.id;
  },

  createPrevizABWorkflow: (startUrl, endUrl, label, prompt) => {
    const s = get();
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 440 : 80;
    const baseY = 120;
    const frameA = makeNode("media", { x: baseX, y: baseY }, { media: "image" });
    const aId = uid();
    const aName = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-start-a.jpg`;
    frameA.data = { ...frameA.data, label: `Frame A · ${label}`, items: [{ id: aId, url: startUrl, name: aName, preview: startUrl }] };

    const frameB = makeNode("media", { x: baseX, y: baseY + 300 }, { media: "image" });
    const bId = uid();
    const bName = `${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-end-b.jpg`;
    frameB.data = { ...frameB.data, label: `Frame B · ${label}`, items: [{ id: bId, url: endUrl, name: bName, preview: endUrl }] };

    const promptNode = makeNode("prompt", { x: baseX, y: baseY + 600 });
    promptNode.data = { ...promptNode.data, label: `Shot Prompt · ${label}`, text: prompt };

    const videoNode = makeNode("model", { x: baseX + 440, y: baseY + 200 }, { modelId: "wan-3.0" });
    videoNode.data = {
      ...videoNode.data,
      label: `Wan 3.0 A→B · ${label}`,
      params: { ...(videoNode.data.params ?? {}), mode: "first-last-frames", resolution: "480P", duration: 5 },
    };

    const newEdges: Edge[] = [
      { id: `e-${uid()}`, source: frameA.id, sourceHandle: "out", target: videoNode.id, targetHandle: "firstFrame" },
      { id: `e-${uid()}`, source: frameB.id, sourceHandle: "out", target: videoNode.id, targetHandle: "lastFrame" },
      { id: `e-${uid()}`, source: promptNode.id, sourceHandle: "out", target: videoNode.id, targetHandle: "prompt" },
    ];
    const frameNode: FlowNode = {
      id: uid(),
      type: "frame",
      position: { x: baseX - 32, y: baseY - 56 },
      style: { width: 880, height: 880 },
      data: { label: `Previz A→B · ${label}`, color: "#f59e0b" },
    };

    s.snapshot("previz-ab-workflow");
    const nextNodes = [frameNode, ...s.nodes, frameA, frameB, promptNode, videoNode];
    const nextEdges = [...s.edges, ...newEdges];
    set({ nodes: nextNodes, edges: nextEdges });
    upgradePrevizDataUrl(frameA.id, aId, startUrl, aName);
    upgradePrevizDataUrl(frameB.id, bId, endUrl, bName);
    requoteSoon(videoNode.id);
    return videoNode.id;
  },

  /**
   * Drop a recorded previz WebM onto the canvas as a video media node — the
   * "video reference" for models with a reference-video port (Wan 3.0 Reference,
   * Seedance reference-to-video, …). The item starts as a local data URL so the
   * preview works offline, then upgrades to a hosted URL when a key is set.
   */
  createPrevizVideoReference: (mediaUrl, label) => {
    const s = get();
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 440 : 80;
    const node = makeNode("media", { x: baseX, y: 120 }, { media: "video" });
    const itemId = uid();
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "previz";
    const name = `${slug}-previz.webm`;
    const title = `Video Reference · ${label}`;
    node.data = { ...node.data, title, label: title, items: [{ id: itemId, url: mediaUrl, name, preview: mediaUrl }] };
    s.snapshot("previz-video-reference");
    set({ nodes: [...s.nodes, node] });
    upgradePrevizDataUrl(node.id, itemId, mediaUrl, name);
    return node.id;
  },

  /**
   * One-click Reference package: a wired Reference-mode A2E video workflow carrying the shot
   * prompt, the previz camera-move WebM as a reference video, and the characters' real photos
   * as reference assets. Frames and reference assets are mode-exclusive on every gateway model
   * (A2E: `generation_params` is documented text/reference-only and must be omitted for
   * image-to-video), so this trades frame-locking for identity + motion references together
   * in a single request.
   */
  createPrevizReferencePackage: ({ label, prompt, webmUrl, refs }) => {
    const s = get();
    const baseX = s.nodes.length ? Math.max(...s.nodes.map((n) => n.position.x)) + 440 : 80;
    const baseY = 120;
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "previz";
    const shown = refs.slice(0, 9);

    const videoNode = makeNode("model", { x: baseX + 440, y: baseY + 200 }, { modelId: "a2e-video" });
    videoNode.data = {
      ...videoNode.data,
      label: `A2E Reference · ${label}`,
      params: {
        ...(videoNode.data.params as Record<string, unknown>),
        gmode: "reference-to-video",
        // A2E's published negative-prompt default for identity-sensitive reference runs.
        negative_prompt: "blurry, distorted, identity drift, extra limbs",
      },
    };

    const created: FlowNode[] = [];
    const newEdges: Edge[] = [];
    const uploads: [string, string, string, string][] = [];

    // Character photos → refImages: the model sees the real face, not the 3D proxy.
    shown.forEach((ref, n) => {
      const node = makeNode("media", { x: baseX, y: baseY + n * 190 }, { media: "image" });
      const itemId = uid();
      const title = `Character Ref ${n + 1} · ${label}`;
      node.data = { ...node.data, title, label: title, items: [{ id: itemId, url: ref.url, name: ref.name, preview: ref.url }] };
      created.push(node);
      newEdges.push({ id: `e-${uid()}`, source: node.id, sourceHandle: "out", target: videoNode.id, targetHandle: "refImages" });
      if (ref.url.startsWith("data:")) uploads.push([node.id, itemId, ref.url, ref.name]);
    });

    // The recorded camera move → refVideos: camera path, zoom and pacing as motion reference.
    const webmNode = makeNode("media", { x: baseX, y: baseY + shown.length * 190 }, { media: "video" });
    const webmItemId = uid();
    const webmName = `${slug}-move.webm`;
    const webmTitle = `Move Reference · ${label}`;
    webmNode.data = { ...webmNode.data, title: webmTitle, label: webmTitle, items: [{ id: webmItemId, url: webmUrl, name: webmName, preview: webmUrl }] };
    created.push(webmNode);
    newEdges.push({ id: `e-${uid()}`, source: webmNode.id, sourceHandle: "out", target: videoNode.id, targetHandle: "refVideos" });
    if (webmUrl.startsWith("data:")) uploads.push([webmNode.id, webmItemId, webmUrl, webmName]);

    // Shot prompt → prompt: positions, zoom words and soul briefs (describeCameraShot).
    const promptNode = makeNode("prompt", { x: baseX, y: baseY + shown.length * 190 + 230 });
    promptNode.data = { ...promptNode.data, label: `Shot Prompt · ${label}`, text: prompt };
    created.push(promptNode);
    newEdges.push({ id: `e-${uid()}`, source: promptNode.id, sourceHandle: "out", target: videoNode.id, targetHandle: "prompt" });

    const frameNode: FlowNode = {
      id: uid(),
      type: "frame",
      position: { x: baseX - 32, y: baseY - 56 },
      style: { width: 880, height: promptNode.position.y + 200 - (baseY - 56) },
      data: { label: `Previz Ref Package · ${label}`, color: "#22d3ee" },
    };

    s.snapshot("previz-ref-package");
    set({ nodes: [...s.nodes, frameNode, ...created, videoNode], edges: [...s.edges, ...newEdges] });
    for (const [nid, iid, url, name] of uploads) upgradePrevizDataUrl(nid, iid, url, name);
    requoteSoon(videoNode.id);
    return videoNode.id;
  },

  setRuntime: (id, patch) => set((s) => ({ runtime: { ...s.runtime, [id]: { ...({ status: "idle" } as RuntimeState), ...s.runtime[id], ...patch } } })),
  addLog: (node, level, msg) => set((s) => ({ log: [...s.log.slice(-199), { t: Date.now(), node, level, msg }] })),
  toast: (msg, kind = "info") => {
    const id = uid();
    set((s) => ({ toasts: [...s.toasts, { id, msg, kind }] }));
    // Actionable errors remain visible longer; every toast also has an explicit dismiss control.
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === "err" ? 9000 : 4500);
  },
  setSettings: (p) => set((s) => ({ settings: { ...s.settings, ...p } })),
  setApi: (key, base, persist) => {
    const normalizedKey = key.trim();
    const normalizedBase = (base || DEFAULT_BASE).trim().replace(/\/+$/, "");
    const hasActiveTask = Object.values(get().runtime).some((runtime) => ["queued", "awaitingApproval", "submitting", "processing", "uploading", "resuming"].includes(runtime.status));
    if (hasActiveTask && (normalizedKey !== auth.apiKey || normalizedBase !== auth.baseUrl)) {
      get().toast("Stop or finish active tasks before changing API credentials or gateway.", "info");
      return false;
    }
    const prevKey = auth.apiKey;
    const prevBase = auth.baseUrl;
    setAuth(key, base, persist === false ? { persist: false } : undefined);
    if (auth.apiKey !== prevKey || auth.baseUrl !== prevBase) clearHistoryCache();
    const providerChanged = auth.baseUrl !== prevBase;
    set((state) => ({
      apiKeySet: !!auth.apiKey,
      baseUrl: auth.baseUrl,
      ...(providerChanged ? {
        runtime: Object.fromEntries(Object.entries(state.runtime).map(([id, runtime]) => [id, {
          ...runtime,
          quote: null,
          quoteUnit: undefined,
          quoting: false,
          quoteError: undefined,
          quoteStatus: undefined,
          quoteBasis: undefined,
        }])),
      } : {}),
    }));
    if (auth.apiKey !== prevKey || auth.baseUrl !== prevBase) {
      // Balance snapshots belong to a credential, not merely a selected host.
      // Consumers such as the first-run checklist must drop completed state when
      // a different key is selected on the same gateway.
      if (typeof window !== "undefined" && typeof window.CustomEvent === "function") {
        window.dispatchEvent(new window.CustomEvent("api-account-credentials-changed", {
          detail: { baseUrl: auth.baseUrl },
        }));
      }
    }
    return true;
  },
  setPanel: (p) => set((s) => {
    // Below the inline-panel breakpoint, opening the detail drawer makes the
    // canvas backdrop cover the library. Keep the two navigation surfaces
    // mutually exclusive no matter which component requested the inspector.
    const closeLibrary = p.open === true && typeof window !== "undefined" && window.innerWidth < 1100;
    return { panel: { ...s.panel, ...p }, ...(closeLibrary ? { sidebar: false } : {}) };
  }),
  set: (p) => set(p),

  load: (wf, opts) => {
    // Replacing the canvas replaces the autosave slot with it — if the current work
    // isn't safe yet (never saved to the Library as it stands, or local writes are
    // failing), ask first. Boot and force loads skip the question.
    if (!opts?.force && get().nodes.length > 0 && workflowUnsaved()) {
      set({ modal: "unsaved", pendingLoad: wf });
      return false;
    }
    const results: Record<string, RuntimeState> = {};
    for (const [id, r] of Object.entries(wf.results ?? {})) if (r?.length) results[id] = { status: "done", results: r };
    for (const [id, r] of Object.entries(wf.runs ?? {})) {
      if (!r?.taskIds?.length) continue;
      results[id] = { status: "resuming", taskIds: r.taskIds, startedAt: r.startedAt, message: "Reconnecting to the model provider…", interruptedAt: Date.now() };
    }
    set({ name: wf.name, nodes: wf.nodes.map((n) => ({ ...n, selected: false })), edges: oneSourcePerPreview(wf.nodes, wf.edges), runtime: results, runSnapshots: (wf.runSnapshots ?? []).slice(-20).map((run) => run.status === "running" ? { ...run, status: "interrupted", finishedAt: Date.now() } : run), previzScene: wf.previzScene, storyboardPlan: wf.storyboardPlan, past: [], future: [], lastTag: "" });
    // A completed load answers its own unsaved-work question.
    if (get().modal === "unsaved") set({ modal: null, pendingLoad: null });
    safeSnap = wfSnap(get());
    lastPersistedSnap = persistedSnap(get().exportWf());
    lastScheduledSnap = lastPersistedSnap;
    return true;
  },
  exportWf: () => {
    const s = get();
    const results: Record<string, Result[]> = {};
    for (const [id, r] of Object.entries(s.runtime)) if (r.status === "done" && r.results?.length) results[id] = r.results;
    // Runs still in flight: keep enough to pick the task back up after a reload.
    const runs: Record<string, { taskIds: string[]; modelId: string; startedAt?: number }> = {};
    for (const [id, r] of Object.entries(s.runtime)) {
      const live = ["queued", "submitting", "processing", "uploading"].includes(r.status) || r.interruptedAt;
      const modelId = s.nodes.find((n) => n.id === id)?.data.modelId;
      if (live && r.taskIds?.length && modelId) runs[id] = { taskIds: r.taskIds, modelId, startedAt: r.startedAt };
    }
    const nodes = s.nodes.map((n) => {
      const data = { ...n.data };
      if (Array.isArray(data.items)) data.items = data.items.filter((i: any) => i.url).map(({ id, url, name }: any) => ({ id, url, name }));
      return { ...n, data, selected: false, measured: undefined } as FlowNode;
    });
    return { schemaVersion: 1, name: s.name, nodes, edges: s.edges.map((e) => ({ ...e, selected: false })), results, runs, runSnapshots: s.runSnapshots.slice(-20), ...(s.previzScene ? { previzScene: s.previzScene } : {}), ...(s.storyboardPlan ? { storyboardPlan: s.storyboardPlan } : {}) };
  },
}));

/* ───────── persistence ───────── */
/**
 * Named workflows. Local write first (synchronous, so the UI can confirm
 * immediately), cloud mirror second (best-effort). Keeping the local write
 * first is what lets the library keep working offline.
 */
export const library = {
  list: (): Record<string, Workflow> => readJSON<Record<string, Workflow>>(LS_LIB) ?? {},
  save: (wf: Workflow) => {
    let localOk = true;
    try {
      localStorage.setItem(LS_LIB, JSON.stringify({ ...library.list(), [wf.name]: wf }));
    } catch (e: any) {
      localOk = false;
      setStatus({
        ...status,
        ok: false,
        at: Date.now(),
        message:
          e?.name === "QuotaExceededError"
            ? "Not saved — browser storage is full. Delete old items in History or Library, or export the workflow to a file."
            : "Not saved — this browser is blocking storage (private mode?). Export the workflow to keep it.",
      });
    }
    void syncPush(wf.name, wf).then(reportCloud);
    if (localOk) markWorkflowSafe();
  },
  remove: (name: string) => {
    const l = library.list();
    delete l[name];
    localStorage.setItem(LS_LIB, JSON.stringify(l));
    void deleteWorkflow(name);
  },
  /**
   * Pull the cloud copy into local storage and return the merged list. When the
   * account library is readable, local-only saves migrate up to the database —
   * every named save becomes account-backed, not just new ones. The probe
   * outcome folds into the save status so the library UI can say "your account"
   * only when that is true.
   */
  hydrate: async (): Promise<Record<string, Workflow>> => {
    const { outcome, rows: cloud } = await pullLibrary();
    reportCloud(outcome);
    const local = library.list();
    if (!outcome.ok) return local;
    for (const [name, wf] of Object.entries(local)) {
      if (!(name in cloud)) void syncPush(name, wf).then(reportCloud);
    }
    const merged = { ...local, ...cloud };
    try {
      localStorage.setItem(LS_LIB, JSON.stringify(merged));
    } catch {
      /* quota — the in-memory list is still correct for this session */
    }
    return merged;
  },
};

export const loadSaved = () => readJSON<Workflow>(LS_WF);

/** Timestamp (ms) of the last local content save, or 0 if none / pre-timestamp legacy copy. */
export function localSavedAt(): number {
  try {
    if (typeof localStorage === "undefined") return 0;
    const raw = Number(localStorage.getItem(LS_WF_AT) ?? 0);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function setLocalSavedAt(ts: number) {
  try {
    if (typeof localStorage === "undefined") return;
    if (Number.isFinite(ts) && ts > 0) localStorage.setItem(LS_WF_AT, String(Math.floor(ts)));
    else localStorage.removeItem(LS_WF_AT);
  } catch {
    /* quota or blocked storage */
  }
}

/** Snapshot of everything `exportWf()` actually persists (ignores selection/layout measurements/quoting ticks). */
function persistedSnap(w: Workflow): string {
  return JSON.stringify({
    name: w.name,
    nodes: w.nodes,
    edges: w.edges,
    results: w.results ?? {},
    runs: w.runs ?? {},
    runSnapshots: w.runSnapshots ?? [],
    previzScene: w.previzScene ?? null,
    storyboardPlan: w.storyboardPlan ?? null,
  });
}

let lastPersistedSnap: string | null = null;
let lastScheduledSnap: string | null = null;
let cloudBooting = false;
let suppressSettingsPush = false;
let settingsTimer: any;
let activeCurrentClientGen = -1;
let currentPushInFlight = false;
let currentPushSeq = 0;
let queuedCurrentWf: Workflow | null = null;

/** Hold cloud writes while bootstrap resolves whether cloud or local is newer. */
export function setCloudBooting(booting: boolean) {
  cloudBooting = booting;
}

/** Apply settings fetched from Supabase without echoing an immediate write back. */
export function applyCloudSettings(settings: Settings) {
  suppressSettingsPush = true;
  try {
    useStore.getState().set({ settings });
  } finally {
    suppressSettingsPush = false;
  }
}

/** Surface a bootstrap/auth failure in the save indicator instead of failing silently. */
export function reportCloudIssue(reason: "offline" | "unconfigured" | "server", detail?: string) {
  const suffix = detail ? ` (${detail})` : "";
  setStatus({
    ...status,
    cloud: "failed",
    cloudSyncing: false,
    cloudMessage:
      reason === "unconfigured"
        ? `Cloud saves are not set up for this project yet — run supabase/schema.sql in Supabase (see docs/SUBSCRIPTION-SETUP.md).${suffix} Your local canvas is still saved in this browser.`
        : `Cloud save failed${suffix} — your canvas is safe in this browser.`,
  });
}

/** Re-attempt pushing the current canvas and settings (e.g. after reconnect or token refresh). */
export function retryCloudSync() {
  if (cloudBooting) return;
  persistNow({ forceCloud: true });
  void syncPushSettings?.(useStore.getState().settings as unknown as Record<string, unknown>);
}

/**
 * Content snapshot that answers "is my work safe?" — name + structure only (via the
 * export normalization), so selecting a node or a render landing never marks a
 * workflow unsaved.
 */
function wfSnap(s: { exportWf: () => Workflow }): string {
  const w = s.exportWf();
  return JSON.stringify({ name: w.name, nodes: w.nodes, edges: w.edges });
}
let safeSnap: string | null = null;
/** Mark the current canvas safe — it matches what was just loaded or saved to the Library. */
export const markWorkflowSafe = () => {
  safeSnap = wfSnap(useStore.getState());
};

/**
 * True when leaving or switching workflows could lose work: the local write is failing,
 * or the canvas has changed since it was last safe (loaded, or saved to the Library).
 */
export function workflowUnsaved(): boolean {
  if (!status.ok) return true;
  if (!useStore.getState().nodes.length) return false;
  return safeSnap == null || wfSnap(useStore.getState()) !== safeSnap;
}

/**
 * Whether the last save actually landed.
 *
 * A failed write used to be swallowed by `catch { /* quota *\/ }`, so a full localStorage
 * (or Safari in private mode, which allows no writes at all) looked exactly like a healthy
 * session — until the refresh lost everything. The UI shows this.
 */
export interface SaveStatus {
  ok: boolean;
  at: number;
  message?: string;
  /**
   * The account mirror for signed-in users. "off" = nothing to mirror (signed
   * out, or not signed in yet). "failed" = the local save is fine but the cloud
   * write did not land — cloudMessage says what to do about it.
   */
  cloud?: "saved" | "failed" | "off";
  cloudMessage?: string;
  cloudSyncing?: boolean;
}
let status: SaveStatus = { ok: true, at: 0 };
const statusListeners = new Set<() => void>();
export const saveStatus = () => status;
export const subscribeSaveStatus = (fn: () => void): (() => void) => {
  statusListeners.add(fn);
  return () => {
    statusListeners.delete(fn);
  };
};
function setStatus(next: SaveStatus) {
  if (status.ok === next.ok && status.message === next.message && status.cloud === next.cloud && status.cloudMessage === next.cloudMessage && status.cloudSyncing === next.cloudSyncing) return;
  status = next;
  statusListeners.forEach((fn) => fn());
}

/**
 * Fold a cloud-mirror outcome into the save status. The local write is what
 * "Saved" means; this only adds the account-mirror state — so a cloud failure
 * is finally VISIBLE (it used to be swallowed by `void syncPush(...)`, which is
 * exactly how "canvases not saving on my account" stayed undiagnosable) while
 * still never blocking the canvas.
 */
function reportCloud(outcome: import("./sync").PushOutcome) {
  if (outcome.ok) {
    setStatus({ ...status, cloud: "saved", cloudMessage: undefined, cloudSyncing: false });
    return;
  }
  if (outcome.reason === "signed-out") {
    setStatus({ ...status, cloud: "off", cloudMessage: undefined, cloudSyncing: false });
    return;
  }
  const detail = lastCloudError();
  const suffix = detail ? ` (${detail})` : "";
  setStatus({
    ...status,
    cloud: "failed",
    cloudSyncing: false,
    cloudMessage:
      outcome.reason === "unconfigured"
        ? `Cloud saves are not set up for this project yet — run supabase/schema.sql in Supabase (see docs/SUBSCRIPTION-SETUP.md).${suffix} Your local canvas is still saved in this browser.`
        : `Cloud save failed${suffix} — your canvas is safe in this browser.`,
  });
}

function enqueueCurrentCloudPush(wf: Workflow) {
  const gen = typeof syncClientGeneration === "function" ? syncClientGeneration() : 0;
  if (gen !== activeCurrentClientGen) {
    activeCurrentClientGen = gen;
    currentPushInFlight = false;
    queuedCurrentWf = null;
  }
  if (currentPushInFlight) {
    // Coalesce overlapping edits into one trailing upsert so Postgres always receives last-write-wins order.
    queuedCurrentWf = wf;
    return;
  }
  currentPushInFlight = true;
  const seq = ++currentPushSeq;
  setStatus({ ...status, cloudSyncing: true });
  void syncPush(CURRENT_KEY, wf)
    .then((outcome) => {
      if (gen === activeCurrentClientGen && seq === currentPushSeq) reportCloud(outcome);
    })
    .finally(() => {
      if (gen !== activeCurrentClientGen) return;
      currentPushInFlight = false;
      if (queuedCurrentWf) {
        const next = queuedCurrentWf;
        queuedCurrentWf = null;
        enqueueCurrentCloudPush(next);
      } else if (status.cloudSyncing) {
        setStatus({ ...status, cloudSyncing: false });
      }
    });
}

export function persistWorkflow() {
  persistNow({ forceCloud: true });
}

function persistNow(opts?: { fromDebounce?: boolean; forceCloud?: boolean }) {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  // No storage at all (SSR, tests) is not a save failure — only a browser that has
  // storage and refuses the write is.
  if (typeof localStorage === "undefined") return;
  const wf = useStore.getState().exportWf();
  const snap = persistedSnap(wf);
  // Skip ReactFlow layout measurements, selection changes, and transient quoting ticks
  // so mounting/clicking never writes a starter template over saved local or cloud work.
  if (opts?.fromDebounce && !opts?.forceCloud && snap === lastPersistedSnap) return;
  const now = Date.now();
  try {
    localStorage.setItem(LS_WF, JSON.stringify(wf));
    if (!opts?.forceCloud || snap !== lastPersistedSnap) localStorage.setItem(LS_WF_AT, String(now));
    lastPersistedSnap = snap;
    lastScheduledSnap = snap;
    setStatus({ ...status, ok: true, at: now });
  } catch (e: any) {
    setStatus({
      ...status,
      ok: false,
      at: now,
      message:
        e?.name === "QuotaExceededError"
          ? "Not saved — browser storage is full. Delete old items in History or Library, or export the workflow to a file."
          : "Not saved — this browser is blocking storage (private mode?). Export the workflow to keep it.",
    });
  }
  // Mirror to the cloud when signed in — even if localStorage is full/blocked.
  // Hold cloud pushes during bootstrap so initial mount cannot clobber a newer cloud copy.
  if (cloudBooting) return;
  enqueueCurrentCloudPush(wf);
}

let timer: any;
useStore.subscribe((s, prev) => {
  if (s.settings !== prev.settings) {
    try {
      localStorage.setItem(LS_SET, JSON.stringify(s.settings));
    } catch {
      /* storage full or blocked — do not abort workflow autosave scheduling */
    }
    if (!suppressSettingsPush && !cloudBooting) {
      clearTimeout(settingsTimer);
      settingsTimer = setTimeout(() => {
        void syncPushSettings?.(useStore.getState().settings as unknown as Record<string, unknown>);
      }, 800);
    }
  }
  // Debounce only changes to the workflow document, not transient quote/progress updates.
  // Otherwise a long-running quote can keep postponing the first save indefinitely.
  const snap = persistedSnap(s.exportWf());
  if (snap === lastScheduledSnap) return;
  lastScheduledSnap = snap;
  clearTimeout(timer);
  timer = setTimeout(() => persistNow({ fromDebounce: true }), 600);
});

/** Flush any debounced edit immediately on tab hide/close without firing redundant idle writes. */
function flushPendingWorkflow() {
  if (!timer) return;
  persistNow({ fromDebounce: true });
}

/*
 * A closed tab never fires the debounce. These events are the last chance to write pending edits
 * before the browser closes or suspends the tab, without overwriting cloud state when nothing changed.
 */
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushPendingWorkflow);
  window.addEventListener("beforeunload", flushPendingWorkflow);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushPendingWorkflow();
  });
}

/**
 * A node's data, read from this store — never from the `data` prop ReactFlow passes down.
 *
 * ReactFlow syncs the `nodes` prop into its internal store in an effect (xyflow #5504), so a
 * node that re-renders before that sync — or from any other subscription — receives a `data`
 * prop one keystroke stale. A controlled text input bound to that stale value rewrites the DOM
 * on every render ("type one letter, caret jumps to the end"; IME composition dies the same
 * way). Selectors here are evaluated at render against the live store, so the value is never
 * stale no matter what triggered the render. Every text input inside a flow node must bind
 * through this hook (or another live selector), never through props.data.
 */
export function useNodeData(id: string): Record<string, any> | undefined {
  return useStore((s) => s.nodes.find((n) => n.id === id)?.data);
}
