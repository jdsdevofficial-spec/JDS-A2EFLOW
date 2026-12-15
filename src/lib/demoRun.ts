/**
 * Simulated runs for the /demo canvas.
 *
 * The demo must show the pipeline working without ever making a live request — the
 * bypass that started this was "anyone with an API token runs the paid
 * product free from /demo". So on the demo route every run entry resolves here
 * instead of the engine: the node walks submitting → processing → done on real
 * timings and lands a sample output from the site's own showcase media. Zero
 * API requests, no billing, and the same graph runs for real on the visitor's own
 * canvas.
 *
 * The outputs are the site's bundled sample media (public/showcase/*), stated
 * as simulated in the demo banner and the run toast — never presented as live
 * generations.
 */
import { useStore } from "./store";
import { getDef } from "./registry";
import type { FlowNode, Result } from "./types";

/* ───────── timing ───────── */

let speed = 1;

/** Tests set 0 to resolve every simulated delay on the next tick. */
export function setSimSpeed(multiplier: number) {
  speed = multiplier;
}

const sleep = (baseMs: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.round(baseMs * speed)));

const SUBMIT_MS = 600;
const RUN_MS: Record<string, number> = { video: 3200, image: 2000, audio: 1600, tool: 1000, plain: 700 };

/* ───────── stoppable sims ───────── */

const active = new Set<string>();
const stopped = new Set<string>();

export function stopSim(id: string) {
  if (!active.has(id)) return;
  stopped.add(id);
}

export function stopAllSims() {
  for (const id of active) stopped.add(id);
}

/* ───────── sample outputs ───────── */

const SAMPLE_IMAGE = "/showcase/sample-1.jpg";
const SAMPLE_VIDEO = "/showcase/sample-clip.mp4";

/**
 * Actual A2E model outputs for a setup whose runs show the real thing: files
 * uploaded from real runs of these very models, keyed by model id. The run is
 * still simulated (no API request or charge) — the honesty is in the labels:
 * the result media carry "Actual A2E model output", the log says so, and every
 * other node keeps landing clearly-sample showcase media.
 */
let actualOutputs: Map<string, Result[]> | null = null;

/** Set by the demo page when a setup with real outputs is loaded; null restores samples. */
export function setActualOutputs(byModelId: Record<string, Result[]> | null) {
  actualOutputs = byModelId ? new Map(Object.entries(byModelId)) : null;
}

function simResults(node: FlowNode): Result[] {
  const preset = actualOutputs?.get(String(node.data?.modelId));
  if (preset) return preset;
  const def = getDef(node.data?.modelId);
  // Prompt/parser/media nodes carry their outputs in their own data — the real
  // engine never writes runtime results for them either. Model nodes land a
  // sample of their output kind.
  if (!def) return [];
  const out = def.out?.[0] ?? (def.kind === "video" ? "video" : def.kind === "image" ? "image" : def.kind === "audio" ? "audio" : "text");
  if (out === "video") return [{ type: "video", url: SAMPLE_VIDEO }];
  if (out === "image") return [{ type: "image", url: SAMPLE_IMAGE }];
  if (out === "audio") return [{ type: "text", text: "[demo] Simulated voice line — real runs generate audio." }];
  return [{ type: "text", text: "[demo] Simulated output — real runs return the model's own result." }];
}

/** True when this node's demo run shows an actual A2E model output instead of sample media. */
function showsActual(node: FlowNode): boolean {
  return actualOutputs?.has(String(node.data?.modelId)) ?? false;
}

/* ───────── graph order ───────── */

function topoOrder(ids: string[], edges: { source: string; target: string }[]): string[] {
  const want = new Set(ids);
  const seen = new Set<string>();
  const out: string[] = [];
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const e of edges) if (e.target === id && want.has(e.source)) visit(e.source);
    out.push(id);
  };
  for (const id of ids) visit(id);
  return out;
}

function relatives(id: string, dir: "up" | "down"): string[] {
  const { edges } = useStore.getState();
  const out = new Set<string>();
  const walk = (cur: string) => {
    for (const e of edges) {
      const next = dir === "up" ? (e.target === cur ? e.source : null) : e.source === cur ? e.target : null;
      if (next && !out.has(next)) {
        out.add(next);
        walk(next);
      }
    }
  };
  walk(id);
  return [...out];
}

const modelNodes = () => useStore.getState().nodes.filter((n) => n.type === "model").map((n) => n.id);

/* ───────── the sim itself ───────── */

async function simulateNode(id: string): Promise<boolean> {
  const st = useStore.getState();
  const node = st.nodes.find((n) => n.id === id);
  if (!node) return true;
  active.add(id);
  try {
    st.setRuntime(id, { status: "submitting", message: "Demo run — simulated", startedAt: Date.now(), results: undefined, error: undefined, finishedAt: undefined, coins: undefined });
    await sleep(SUBMIT_MS);
    if (stopped.has(id)) {
      useStore.getState().setRuntime(id, { status: "idle", message: "Stopped", finishedAt: Date.now() });
      return false;
    }
    const def = getDef(node.data?.modelId);
    st.setRuntime(id, { status: "processing", message: "Simulating — no request is sent", startedAt: Date.now() });
    await sleep(RUN_MS[def?.kind ?? "plain"] ?? RUN_MS.plain);
    if (stopped.has(id)) {
      useStore.getState().setRuntime(id, { status: "idle", message: "Stopped", finishedAt: Date.now() });
      return false;
    }
    st.setRuntime(id, { status: "done", results: simResults(node), finishedAt: Date.now(), message: undefined, error: undefined });
    useStore.getState().addLog(node.data.title || def?.name || "Node", "ok", showsActual(node) ? "Demo run simulated · actual A2E model output · no API call or charge" : "Demo run simulated · sample output · no API call or charge");
    return true;
  } finally {
    active.delete(id);
    stopped.delete(id);
  }
}

function finish(ids: string[]) {
  const stoppedEarly = ids.some((id) => useStore.getState().runtime[id]?.status !== "done");
  const anyActual = ids.some((id) => {
    const n = useStore.getState().nodes.find((x) => x.id === id);
    return n ? showsActual(n) : false;
  });
  useStore.getState().toast(
    stoppedEarly
      ? "Demo run stopped."
      : anyActual
        ? "Demo run simulated — outputs are this workflow's actual A2E model outputs, no API request or charge."
        : "Demo run simulated — outputs are sample media, no API request or charge.",
    stoppedEarly ? "info" : "ok",
  );
}

async function simulate(ids: string[]) {
  const order = topoOrder([...new Set(ids)], useStore.getState().edges);
  for (const id of order) {
    const ok = await simulateNode(id);
    if (!ok) break;
  }
  finish(order);
}

/** runNode: upstream first, then the node itself — same shape as the real entry. */
export async function simulateNodeWithUpstream(id: string) {
  await simulate([...relatives(id, "up"), id]);
}

export async function simulateRerunNode(id: string) {
  await simulate([id]);
}

export async function simulateRerunFrom(id: string) {
  await simulate([id, ...relatives(id, "down")]);
}

export async function simulateRunNodes(ids: string[]) {
  const all = new Set(ids);
  for (const id of ids) for (const up of relatives(id, "up")) all.add(up);
  await simulate([...all]);
}

export async function simulateRunAll() {
  const all = new Set(modelNodes());
  for (const id of [...all]) for (const up of relatives(id, "up")) all.add(up);
  if (!all.size) {
    useStore.getState().toast("Add a model node first.", "info");
    return;
  }
  await simulate([...all]);
}

/** resumeRun on the demo: nothing is really in flight, so re-simulate the node. */
export async function simulateResume(id: string) {
  await simulate([id]);
}
