import type { Node } from "@xyflow/react";
import type { TextLimit } from "./limits";

export type Media = "text" | "image" | "video" | "audio";
export type Params = Record<string, any>;
export interface Opt {
  value: string;
  label: string;
}
export type Dyn<T> = T | ((p: Params) => T);

export type FieldType =
  | "select"
  | "slider"
  | "number"
  | "text"
  | "textarea"
  | "toggle"
  | "shots"
  | "voice";

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  options?: Dyn<Opt[]>;
  min?: Dyn<number>;
  max?: Dyn<number>;
  step?: number;
  def?: any;
  unit?: string;
  hint?: Dyn<string>;
  placeholder?: string;
  adv?: boolean; // shown in "Advanced" section
  full?: boolean; // span both columns
  show?: (p: Params) => boolean;
  /** Greys the control out. Pair with `hint` to say why. */
  disabled?: (p: Params) => boolean;
  /** Visual value to display while `disabled` is true (e.g. force a locked toggle off). */
  disabledValue?: any;
}

/** A2E-side validation message returned with the task, e.g. `... (code AUTO_AUDIO_WEB_ONLY)`. */
export interface ApiErrorInfo {
  message: string;
  code?: string;
}

export interface Port {
  id: string;
  type: Media | Media[];
  label: string;
  max: Dyn<number>;
  min?: Dyn<number>;
  show?: (p: Params) => boolean;
  hint?: Dyn<string>;
  textKey?: string; // inline textarea bound to params[textKey]
  placeholder?: string;
}

export type Inputs = Record<string, string[]>;

export interface BuildCtx {
  prompt: string;
  title: string;
  preview: boolean;
  typeOf: (url: string) => Media;
  duration: (url: string) => Promise<number>;
  imageSize: (url: string) => Promise<{ w: number; h: number }>;
}

export interface Result {
  /** Stable identity used to connect downstream results back to their source assets. */
  assetId?: string;
  lineage?: { runId: string; nodeId: string; parentAssetIds: string[] };
  type: Media;
  url?: string;
  text?: string;
  /** Poster/cover frame for video (and audio) results, when the provider returns one. */
  cover?: string;
  /** Local file (blob:) produced in the browser — not uploadable to the API. */
  local?: boolean;
  /** Provenance chip on the media, e.g. "Actual A2E model output" for real outputs shown through a demo run. */
  label?: string;
}

export interface WorkflowRunSnapshot {
  id: string;
  startedAt: number;
  finishedAt?: number;
  status: "running" | "done" | "partial" | "error" | "interrupted";
  scope: "workflow" | "selection" | "node" | "rerun";
  nodeIds: string[];
  graph: {
    nodes: FlowNode[];
    edges: { id: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }[];
  };
  outcomes?: Record<string, { status: RunStatus; assetIds: string[]; error?: string; failedOutputs?: string[]; totalOutputs?: number }>;
}

export interface ModelDef {
  id: string;
  name: string;
  group: string;
  kind: "video" | "image" | "audio" | "tool";
  out: Media[];
  desc: string;
  badge?: string;
  endpoint: string;
  detail?: (id: string) => string;
  sync?: (res: any) => Result[];
  /**
   * Pick this task's record out of a detail response that carries a list instead of one object
   * (Kling's asset list, for example). Receives the parsed `data` and the polled task id; without
   * it the poller reads the first record of the response, which is only right by accident.
   */
  pick?: (data: any, id: string) => any;
  named?: boolean;
  fields: Field[];
  ports: Port[];
  build: (p: Params, i: Inputs, c: BuildCtx) => Promise<Record<string, any>> | Record<string, any>;
  validate?: (p: Params, i: Inputs) => string | void;
  textResult?: (data: any) => string | undefined;
  /**
   * Documented prompt-character limits, checked against the request body before it is sent.
   *
   * Omitted means "no published limit" — see `lib/limits.ts` for why an invented one is worse than
   * none. A function receives the params so a limit can follow the selected mode.
   */
  textLimits?: TextLimit[] | ((p: Params) => TextLimit[]);
  pollMs?: number;
}

export type FlowNode = Node<Record<string, any>>;

/**
 * `skipped` is not a failure: it means the node had nothing to work on (a required input with
 * nothing behind it), so no request was sent. Kept distinct from `error` so a dropped branch does
 * not colour the graph red or read as something that broke.
 */
export type RunStatus = "idle" | "queued" | "awaitingApproval" | "uploading" | "submitting" | "processing" | "resuming" | "done" | "skipped" | "error";

export interface NodeTake {
  id: string;
  createdAt: number;
  modelId: string;
  modelName: string;
  params: Params;
  results: Result[];
  quoteUsd?: number;
  quoteCredits?: number;
  quoteUnit?: "usd" | "credits";
  coins?: number;
  runGateway?: "cheapdev" | "a2e" | "custom";
  durationMs?: number;
  starred?: boolean;
}

export interface RuntimeState {
  status: RunStatus;
  message?: string;
  serverStatus?: string;
  taskIds?: string[];
  /** Individual submitted outputs that failed while sibling outputs succeeded. */
  failedOutputs?: string[];
  totalOutputs?: number;
  startedAt?: number;
  finishedAt?: number;
  results?: Result[];
  /** Preserved take history so model/param re-runs never overwrite earlier outputs. */
  takes?: NodeTake[];
  /** Which entry in `takes` is currently active and exposed downstream. */
  activeTakeId?: string;
  /** Raw legacy coin charge reported by the compatible API; never used as a price estimate. */
  coins?: number;
  error?: string;
  quote?: number | null;
  /** Currency/denomination of quote: provider credits or USD. */
  quoteUnit?: "usd" | "credits";
  /** Gateway that submitted the current/last task, for correctly labeling reported charges. */
  runGateway?: "cheapdev" | "a2e" | "custom";
  quoting?: boolean;
  /** Why a live USD catalog estimate could not be matched or built. */
  quoteError?: string;
  /** Classifies `quoteError` so the badge does not tell users to retry unpriced modes or missing inputs. */
  quoteStatus?: "unpriced" | "invalid" | "error";
  /** Catalog billing basis used for the live USD estimate. */
  quoteBasis?: string;
  /**
   * Set when a run was in flight and the page went away. Remote providers may continue the job
   * after a refresh, so the task ids have to outlive the tab: without this the node came back
   * idle, the polling loop was gone, and the result was never collected.
   */
  interruptedAt?: number;
}

export interface Settings {
  theme: "dark" | "light" | "atelier";
  background: "dots" | "lines" | "cross" | "none";
  gridSize: number;
  snap: boolean;
  edgeType: "default" | "smoothstep" | "step" | "straight";
  edgeWidth: number;
  edgeAnimated: boolean;
  edgeColorByType: boolean;
  /** Colour each connection by the group frame its node sits in. */
  edgeColorByGroup?: boolean;
  minimap: boolean;
  controls: boolean;
  nodeWidth: number;
  showHints: boolean;
  compact: boolean;
  accent: string;
  /**
   * Family order in the library sidebar. Empty means "use the default" (`GROUP_ORDER`),
   * so this stays readable and a future default change reaches existing users.
   */
  groupOrder?: string[];
  /** Notification sounds. Defaults are off — a tool must not make noise until asked to. */
  sound?: boolean;
  soundStyle?: "subtle" | "chime";
  /** Play on each node finishing, rather than only when a whole workflow finishes. */
  soundOnNode?: boolean;
  /** Active BYOK provider preference; defaults to Cheap.dev. */
  providerId?: "cheapdev" | "fal" | "wavespeed" | "openai-compatible";
  /** Optional per-run budget guard in USD (0/undefined = disabled). */
  maxRunBudgetUsd?: number;
  /** Defer offscreen/unfocused canvas <video> elements to static posters for smoother pan/zoom. */
  deferCanvasVideo?: boolean;
}

export interface LogEntry {
  t: number;
  node: string;
  level: "info" | "ok" | "err";
  msg: string;
}
