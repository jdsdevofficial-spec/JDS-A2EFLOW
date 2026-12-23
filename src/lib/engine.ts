import { isDemoRoute } from "./demoMode";
import { simulateNodeWithUpstream, simulateRerunNode, simulateRerunFrom, simulateRunNodes, simulateRunAll, simulateResume, stopSim, stopAllSims } from "./demoRun";
import { A2EError, TaskFailed, a2e, apiGateway, auth, guessType, looksLikeMedia, sleep } from "./api";
import { estimateA2eCredits } from "./a2eCreditPricing";
import { getDef, normalizeParams, portMin, visiblePorts } from "./registry";
import { collectPortraitsInto, continueBridgeAfterRun, inPorts, uid } from "./store";
import { useStore } from "./store";
import { buildRequest, outputsOf } from "./build";
import { viability } from "./dormant";
import { persistWorkflow } from "./store";
import { pool, RUN_SLOTS } from "./quote";
import type { Media, ModelDef, NodeTake, Params, Result, WorkflowRunSnapshot } from "./types";
import { rv } from "./registry/helpers";
import { playSound } from "./sound";
import { submitHappyWan } from "./happyWanStart";
import { formatCredits, formatUsd, gatewayCoinsToUsd } from "./usdPricing";
import { credentialForProfile, listKeyProfiles } from "./keyProfiles";
import { exactModelName } from "./modelName";

const MAX_TAKES_PER_NODE = 20;
const reportedCharge = (coins: number, gateway?: string) => gateway === "a2e"
  ? formatCredits(coins)
  : gateway === "custom"
    ? `${coins.toLocaleString()} provider units (reported)`
    : formatUsd(gatewayCoinsToUsd(coins));

function recordTake(id: string, def: ModelDef, params: Params, results: Result[], coins?: number, startedAt?: number, finishedAt = Date.now()) {
  const prev = st().runtime[id];
  const take: NodeTake = {
    id: uid(),
    createdAt: finishedAt,
    modelId: def.id,
    modelName: def.name,
    params: structuredClone(params),
    results,
    quoteUsd: prev?.quoteUnit === "usd" ? prev.quote ?? undefined : undefined,
    quoteCredits: prev?.quoteUnit === "credits" ? prev.quote ?? undefined : undefined,
    quoteUnit: prev?.quoteUnit,
    runGateway: prev?.runGateway,
    coins,
    durationMs: startedAt ? Math.max(0, finishedAt - startedAt) : undefined,
  };
  const existing = prev?.takes ?? [];
  const next = [...existing, take];
  while (next.length > MAX_TAKES_PER_NODE) {
    const dropIdx = next.findIndex((t) => !t.starred && t.id !== take.id);
    if (dropIdx === -1) next.shift();
    else next.splice(dropIdx, 1);
  }
  return { takes: next, activeTakeId: take.id };
}

/**
 * Execution only: submit, poll, extract results, join, stop. Request building lives in
 * build.ts and pricing in quote.ts — the three were one 620-line module whose boundaries
 * were impossible to test.
 *
 * The re-exports below keep every existing `from "./engine"` import working, so the split
 * stays invisible to the UI.
 */

const st = () => useStore.getState();

function nodeCredential(id: string) {
  const node = st().nodes.find((item) => item.id === id);
  const profileId = node?.data?.apiKeyProfileId;
  if (profileId) return credentialForProfile(profileId) ?? { apiKey: "", baseUrl: auth.baseUrl };
  return { apiKey: auth.apiKey, baseUrl: auth.baseUrl };
}

function hasAnyConfiguredKey() {
  return !!auth.apiKey || listKeyProfiles().some((profile) => !!profile.apiKey);
}

/**
 * Notification sounds are opt-in (see Settings). Two events matter: a single node finishing, and a
 * whole workflow finishing — the second is what you want when a batch runs unattended for minutes.
 *
 * Deliberately not fired on `resumeRun`: a reload that reattaches to a task should be quiet, because
 * the user did not ask for that run in this tab and a chime would look like something new started.
 */
function notify(kind: "done" | "error") {
  const s = useStore.getState().settings;
  if (!s.sound) return;
  // "Chime" is the fuller phrase; "subtle" is a single note. Only the louder style distinguishes
  // node finishes from workflow finishes.
  if (kind === "done" && !s.soundOnNode) return;
  playSound(kind, s.soundStyle ?? "chime");
}
const controllers = new Map<string, AbortController>();
const approvalWaiters = new Map<string, (approved: boolean) => void>();

/** User decision for a model node paused at its approval gate. */
export function decideApproval(id: string, approved: boolean) {
  const waiter = approvalWaiters.get(id);
  if (!waiter) return false;
  approvalWaiters.delete(id);
  waiter(approved);
  return true;
}

/** Persist a frozen graph definition before a run sends requests. */
function beginRunSnapshot(nodeIds: string[], scope: WorkflowRunSnapshot["scope"]): string {
  const S = st();
  const id = uid();
  const workflow = S.exportWf();
  const snapshot: WorkflowRunSnapshot = {
    id,
    startedAt: Date.now(),
    status: "running",
    scope,
    nodeIds: [...nodeIds],
    graph: { nodes: workflow.nodes, edges: workflow.edges },
  };
  S.set({ runSnapshots: [...S.runSnapshots, snapshot].slice(-20) });
  persistWorkflow();
  return id;
}

/** Record per-node outcome and asset identities for a completed run snapshot. */
function finishRunSnapshot(id: string, nodeIds: string[]) {
  const S = st();
  const outcomes: NonNullable<WorkflowRunSnapshot["outcomes"]> = {};
  let errors = 0;
  let skipped = 0;
  let partialOutputs = 0;
  for (const nodeId of nodeIds) {
    const runtime = S.runtime[nodeId] ?? { status: "idle" as const };
    if (runtime.status === "error") errors++;
    if (runtime.status === "skipped") skipped++;
    const failedOutputs = runtime.failedOutputs;
    if (failedOutputs?.length) partialOutputs++;
    outcomes[nodeId] = {
      status: runtime.status,
      assetIds: (runtime.results ?? []).map((result) => result.assetId).filter((assetId): assetId is string => !!assetId),
      error: runtime.error,
      failedOutputs,
      totalOutputs: runtime.totalOutputs,
    };
  }
  const status: WorkflowRunSnapshot["status"] = errors === nodeIds.length && errors > 0 ? "error" : errors || skipped || partialOutputs ? "partial" : "done";
  S.set({ runSnapshots: S.runSnapshots.map((run) => run.id === id ? { ...run, finishedAt: Date.now(), status, outcomes } : run) });
  persistWorkflow();
}

export { buildRequest, outputsOf, outputCount, textAt, textsForEdge, handleIndex, parserPrompts, resolveInputs, parseExtra, PLACEHOLDER } from "./build";
export { quoteNode, quoteAll, totalQuote, pool, RUN_SLOTS } from "./quote";

/* ───────── result extraction ───────── */
const VIDEO_KEYS = ["result_url", "result_video_url", "video_url", "hd_video_url", "result_video"];
const IMAGE_KEYS = ["result_image_urls", "result_image_url", "result_images", "image_urls", "image_url", "result_url"];
const AUDIO_KEYS = ["result_url", "audio_url", "result_audio_url"];
// `voice_url` is a training sample echoed back on the record — the input, never a result.
const SKIP_KEY = /(cover|thumb|input|reference|first_frame|last_frame|source|face_url|starting|edit_video|target|voice_url)/i;

function typeFor(def: ModelDef, url: string): Media {
  if (def.out.length === 1) return def.out[0];
  const g = guessType(url, "image");
  return def.out.includes(g) ? g : def.out[0];
}

export function extractResults(def: ModelDef, data: any, sent: Set<string>): Result[] {
  const found: string[] = [];
  const add = (v: any) => {
    if (typeof v === "string" && /^https?:\/\//i.test(v) && !sent.has(v) && !found.includes(v)) found.push(v);
    else if (Array.isArray(v)) v.forEach(add);
    else if (v && typeof v === "object" && typeof v.url === "string") add(v.url);
  };
  const keys = new Set<string>();
  def.out.forEach((o) => (o === "video" ? VIDEO_KEYS : o === "image" ? IMAGE_KEYS : o === "audio" ? AUDIO_KEYS : []).forEach((k) => keys.add(k)));
  if (def.out.length === 1 && def.out[0] === "video") {
    for (const k of VIDEO_KEYS) { add(data?.[k]); if (found.length) break; }
  } else if (def.out.length === 1 && def.out[0] === "image") {
    for (const k of IMAGE_KEYS) { add(data?.[k]); if (found.length) break; }
  } else {
    for (const k of keys) { add(data?.[k]); if (found.length) break; }
  }
  if (!found.length) {
    const walk = (o: any, depth = 0) => {
      if (!o || depth > 5) return;
      if (typeof o === "string") { if (looksLikeMedia(o)) add(o); return; }
      if (Array.isArray(o)) return o.forEach((x) => walk(x, depth + 1));
      if (typeof o === "object") for (const [k, v] of Object.entries(o)) if (!SKIP_KEY.test(k)) walk(v, depth + 1);
    };
    walk(data);
  }
  return found.map((url) => {
    // A returned cover/poster is not a result, but it is the only preview a video
    // gets in the shelf and on the node — carry it along.
    const c: any = data?.cover_url ?? data?.cover ?? data?.poster_url ?? data?.cover_image;
    const cover = typeof c === "string" && /^https?:\/\//i.test(c) ? c : typeof c?.url === "string" ? c.url : undefined;
    return { type: typeFor(def, url), url, cover };
  });
}

export function taskIds(data: any): string[] {
  if (Array.isArray(data)) return data.map((d) => d?._id || d?.id).filter(Boolean);
  if (data?.all_records?.length > 1) return data.all_records.map((r: any) => r._id).filter(Boolean);
  const id = data?._id || data?.id || data?.task_id;
  return id ? [id] : [];
}

async function poll(def: ModelDef, id: string, signal: AbortSignal, onTick: (s: string) => void, credential?: { apiKey: string; baseUrl: string }): Promise<any> {
  const started = Date.now();
  let errs = 0;
  let notFound = 0;
  let wait = def.pollMs ?? (def.kind === "image" ? 3000 : 5000);
  for (;;) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const r = await a2e(def.detail!(id), { signal, credential, modelId: def.id });
      errs = 0;
      wait = def.pollMs ?? (def.kind === "image" ? 3000 : 5000);
      const d = def.pick
        ? def.pick(Array.isArray(r.data) ? r.data : r.data ?? r, id)
        : Array.isArray(r.data) ? r.data[0] : r.data ?? r;
      const s = String(d?.current_status ?? d?.status ?? "").toLowerCase();
      onTick(s);
      if (["completed", "succeed", "success", "succeeded"].includes(s)) return d;
      if (["failed", "blocked", "canceled", "cancelled", "error"].includes(s)) {
        throw new TaskFailed(d?.failed_message || d?.failed_reason || d?.err_message || `Task ${s}`);
      }
    } catch (e: any) {
      if (e?.name === "AbortError" || e instanceof TaskFailed) throw e;
      if (e instanceof A2EError && e.status === 429) wait = Math.max(8, e.retryAfter ?? 10) * 1000;
      else if (e instanceof A2EError && (e.status === 401 || e.status === 403)) throw e;
      // A freshly submitted task is not readable instantly — 404 during the first minute
      // may still be indexing it, not a dead task. Failing there is exactly how a render
      // that later completes (and bills) shows up as "nothing happened".
      else if (e instanceof A2EError && e.status === 404) {
        if (Date.now() - started > 60_000 || ++notFound > 8) throw e;
      }
      else if (++errs > 6) throw e;
    }
    await sleep(wait, signal);
    if (Date.now() - started > 50 * 60_000) throw new Error("Timed out waiting for the result (50 min).");
  }
}

/**
 * Poll several tasks to completion. One failed task must not discard its siblings'
 * outputs — submitted tasks may continue billing regardless of our polling, so partial results are the
 * honest outcome (they used to vanish: one failure aborted the whole group). A
 * user-initiated abort still cancels everything.
 */
export async function gather(
  def: ModelDef,
  ids: string[],
  signal: AbortSignal,
  onTick: (s: string) => void,
  credential?: { apiKey: string; baseUrl: string },
): Promise<{ datas: any[]; failures: string[] }> {
  const settled = await Promise.allSettled(ids.map((tid) => poll(def, tid, signal, onTick, credential)));
  const datas: any[] = [];
  const failures: string[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled") datas.push(r.value);
    else if (r.reason?.name === "AbortError") throw r.reason;
    else failures.push(String(r.reason?.message ?? r.reason));
  }
  return { datas, failures };
}

/* ───────── execution ───────── */
/** Model nodes reachable *downstream* of this one — what its output feeds. */
function downstreamModels(id: string, seen = new Set<string>()): string[] {
  const out: string[] = [];
  for (const e of st().edges.filter((x) => x.source === id)) {
    if (seen.has(e.target)) continue;
    seen.add(e.target);
    const n = st().nodes.find((x) => x.id === e.target);
    if (!n) continue;
    if (n.type === "model") out.push(e.target);
    else out.push(...downstreamModels(e.target, seen));
  }
  return out;
}

function upstreamModels(id: string, seen = new Set<string>()): string[] {
  const out: string[] = [];
  for (const e of st().edges.filter((x) => x.target === id)) {
    if (seen.has(e.source)) continue;
    seen.add(e.source);
    const n = st().nodes.find((x) => x.id === e.source);
    if (!n) continue;
    if (n.type === "model") out.push(n.id);
    else out.push(...upstreamModels(n.id, seen));
  }
  return out;
}

interface Ctx { runId: string; force: (id: string) => boolean; memo: Map<string, Promise<boolean>> }

function inputAssetIds(id: string): string[] {
  const ids = st().edges
    .filter((edge) => edge.target === id)
    .flatMap((edge) => outputsOf(edge.source).map((result) => result.assetId).filter((assetId): assetId is string => !!assetId));
  return [...new Set(ids)];
}

async function exec(id: string, ctx: Ctx): Promise<boolean> {
  if (ctx.memo.has(id)) return ctx.memo.get(id)!;
  const p = (async () => {
    const S = st();
    const node = S.nodes.find((n) => n.id === id);
    if (!node || node.type !== "model") return true;
    const def = getDef(node.data.modelId);
    // A node whose model is not in this build (a workflow from another version, or one carrying a
    // node the gated build removes) must fail *itself*, not throw out of exec(). An exception here
    // happens before the try/catch below, so it escaped as a raw promise rejection and its
    // downstream siblings all failed with "an upstream node failed" — one bad node took out the run.
    if (!def) {
      const missing = `This node's model (${node.data.modelId || "unknown"}) is not in this build — it may have been removed or renamed. Delete it or pick another model.`;
      S.setRuntime(id, { status: "error", error: missing, finishedAt: Date.now() });
      S.addLog(node.data.title || "Node", "err", missing);
      return false;
    }
    const title = node.data.title || exactModelName(def, normalizeParams(def, node.data.params));
    const credential = nodeCredential(id);
    const rt = S.runtime[id];
    if (!credential.apiKey) {
      const msg = node.data.apiKeyProfileId
        ? "The API key profile assigned to this node is missing. Choose another profile in the Inspector or add it in API token settings."
        : "No API token is configured for this node. Add a default token or assign a key profile in the Inspector.";
      S.setRuntime(id, { status: "error", error: msg, finishedAt: Date.now() });
      S.addLog(title, "err", msg);
      return false;
    }
    if (!ctx.force(id) && rt?.status === "done" && rt.results?.length) return true;

    // A branch with nothing to work on is dropped, not run and failed.
    //
    // Five text→image nodes wired to a parser holding three prompts: three get a prompt, two get
    // nothing. Those two used to submit a request and fail, which then read downstream as "an
    // upstream node failed" — three errors, one of them caused by nothing at all. Skipping is also
    // the honest answer on cost: a request built entirely from absent inputs cannot succeed, so
    // running it can only spend a round trip and produce a red node.
    //
    // The message is not an error: nothing broke. It names the port so the fix is obvious (fill the
    // prompt, or unwire the branch).
    const dormant = viability().get(id);
    if (dormant && !dormant.ok) {
      S.setRuntime(id, { status: "skipped", message: `Skipped — ${dormant.reason}.`, error: undefined, finishedAt: Date.now() });
      S.addLog(title, "info", `Skipped — ${dormant.reason}.`);
      return false;
    }

    S.setRuntime(id, { status: "queued", runGateway: apiGateway(credential.baseUrl), message: "Waiting for upstream…", error: undefined, failedOutputs: undefined, totalOutputs: undefined, startedAt: Date.now(), finishedAt: undefined, serverStatus: undefined, taskIds: undefined });
    // Generate upstream first, then run this node with the real outputs.
    //
    // This used to be a guard that refused when upstream had not finished ("Run upstream
    // first") — but it ran *before* the line that starts upstream, so running the second
    // node of a pair never triggered the first one. exec() memoises, so an upstream that is
    // already done costs nothing and is not regenerated.
    const ups = upstreamModels(id);
    // One upstream failing must not stop its siblings, and must not block this node when another
    // upstream already supplied what it needs. Both used to be true: any failure aborted the node.
    const ok = await Promise.all(ups.map((u) => exec(u, ctx).catch(() => false)));
    if (needsUpstream(id) && ok.some((x) => !x)) {
      const failed = ups.filter((u) => st().runtime[u]?.status === "error");
      const names = failed.map((u) => {
        const un = st().nodes.find((n) => n.id === u);
        return un?.data.title || getDef(un?.data.modelId)?.name || "upstream";
      }).slice(0, 3);
      const msg = names.length
        ? `An upstream node failed${names.length ? ` (${names.join(", ")})` : ""} — fix or re-run it, then run this node again.`
        : "An upstream node failed.";
      st().setRuntime(id, { status: "error", error: msg, finishedAt: Date.now() });
      st().addLog(title, "err", msg);
      return false;
    }
    // Upstream "succeeded" but handed back nothing usable: do not submit a request
    // that would carry blank inputs.
    if (ups.length && !ups.some((u) => st().runtime[u]?.results?.length || st().runtime[u]?.status === "skipped")) {
      const names = ups.map((u) => st().nodes.find((n) => n.id === u)?.data.title || getDef(st().nodes.find((n) => n.id === u)?.data.modelId)?.name || "upstream").slice(0, 3);
      const msg = `Upstream finished without an output (${names.join(", ")}), so there is nothing to send yet.`;
      st().setRuntime(id, { status: "error", error: msg, finishedAt: Date.now() });
      st().addLog(title, "err", msg);
      return false;
    }

    if (st().nodes.find((candidate) => candidate.id === id)?.data.approvalRequired) {
      st().setRuntime(id, { status: "awaitingApproval", message: "Review the request in the Inspector, then approve or reject." });
      st().addLog(title, "info", "Paused at approval gate — no API request has been sent.");
      const approved = await new Promise<boolean>((resolve) => approvalWaiters.set(id, resolve));
      if (!approved) {
        st().setRuntime(id, { status: "skipped", message: "Approval declined — no request sent.", error: undefined, finishedAt: Date.now() });
        st().addLog(title, "info", "Approval declined — no API request was sent.");
        return false;
      }
    }

    const ac = new AbortController();
    controllers.set(id, ac);
    try {
      st().setRuntime(id, { status: "submitting", message: "Preparing request…" });
      const { body, error, note, extraKeys } = await buildRequest(id, false);
      if (error) throw new Error(error);
      if (apiGateway(credential.baseUrl) === "a2e" && !estimateA2eCredits(def, body ?? {})) {
        throw new Error("A2E Flow only submits A2E model requests with an exact published credit-rate match. This model or mode has no verified rate and was not sent.");
      }
      // The node runs with what the port can take; say what was left out rather than let surplus
      // connections disappear silently.
      if (note) st().addLog(title, "info", note);
      const sent = new Set<string>();
      const collectSent = (b: any) => {
        sent.clear();
        JSON.stringify(b, (_k, v) => { if (typeof v === "string" && /^https?:\/\//.test(v)) sent.add(v); return v; });
      };
      collectSent(body);
      st().addLog(title, "info", `POST ${def.endpoint}`);
      const post = (b: any) => {
        const send = () => a2e(def.endpoint, { method: "POST", body: b, signal: ac.signal, credential, modelId: def.id });
        return def.id === "happy-wan" ? submitHappyWan(send, ac.signal) : send();
      };
      // The compatible API can return a bare "Validation Failed" without naming the bad
      // value. Keep the diagnostic honest: show only field names, state that the response
      // lacked field-level detail, and retain its trace ID when available for support/debugging.
      const compose = (e: any, b: any) => {
        if (!/validation failed/i.test(String(e?.message ?? ""))) return e;
        const shape = Object.keys(b ?? {});
        const trace = e?.traceId ? ` Trace ID: ${e.traceId}.` : "";
        e.message = `The API rejected the request as invalid (${e.message}). Submitted fields: ${shape.join(", ")}. The API did not identify which value failed validation.${trace}`;
        return e;
      };
      let res: any;
      try {
        res = await post(body);
      } catch (e: any) {
        // An Extra JSON override reaches the body only through imported workflow JSON — no
        // editor writes it — and its legacy fields can draw a bare rejection. A rejected
        // submission creates no task, so rebuilding without the override and retrying once
        // costs a round trip, never a charge.
        const retryable = /validation failed/i.test(String(e?.message ?? "")) && !!extraKeys?.length && !ac.signal.aborted;
        if (!retryable) throw compose(e, body);
        st().addLog(title, "info", `Validation Failed — retrying without the Extra JSON override (${extraKeys.join(", ")})`);
        const clean = await buildRequest(id, false, { noExtra: true });
        if (clean.error) throw compose(e, body);
        try {
          res = await post(clean.body);
        } catch (e2: any) {
          throw compose(e2, clean.body);
        }
        collectSent(clean.body);
        if (clean.note) st().addLog(title, "info", clean.note);
      }

      let results: Result[] = [];
      let coins: number | undefined;
      let failedOutputs: string[] | undefined;
      let totalOutputs: number | undefined;
      if (def.sync) {
        results = def.sync(res).filter((r) => r.url);
      } else {
        const ids = taskIds(res.data);
        if (!ids.length) throw new Error(`No task id in response: ${JSON.stringify(res).slice(0, 200)}`);
        coins = typeof res.data?.coins === "number" ? res.data.coins : undefined;
        st().setRuntime(id, { status: "processing", taskIds: ids, coins, message: `Task ${ids[0].slice(-6)} queued` });
        const { datas, failures } = await gather(def, ids, ac.signal, (s) => st().setRuntime(id, { serverStatus: s, message: `Server: ${s || "…"}` }), credential);
        totalOutputs = ids.length;
        failedOutputs = failures.length ? failures : undefined;
        if (failures.length) st().addLog(title, "err", `${failures.length} of ${ids.length} outputs failed: ${failures.join("; ")}`);
        if (!datas.length) throw new Error(`All ${ids.length} tasks failed — ${failures[0] ?? "unknown error"}`);
        for (const d of datas) {
          results.push(...extractResults(def, d, sent));
          const t = def.textResult?.(d);
          if (t) results.push({ type: "text", text: t });
        }
        const c = datas.reduce((a, d) => a + (typeof d?.coins === "number" ? d.coins : 0), 0);
        if (c) coins = c;
      }
      if (!results.length) throw new Error("Task finished but no output URL was found in the response.");
      const parentAssetIds = inputAssetIds(id);
      results = results.map((result) => ({
        ...result,
        assetId: result.assetId ?? uid(),
        lineage: { runId: ctx.runId, nodeId: id, parentAssetIds },
      }));
      const finishedAt = Date.now();
      const takeParams = normalizeParams(def, st().nodes.find((n) => n.id === id)?.data.params);
      const takePatch = recordTake(id, def, takeParams, results, coins, st().runtime[id]?.startedAt, finishedAt);
      st().setRuntime(id, { status: "done", results, coins, finishedAt, message: undefined, error: undefined, failedOutputs, totalOutputs, ...takePatch });
      notify("done");
      st().addLog(title, "ok", `Done · ${results.length} output${results.length > 1 ? "s" : ""}${coins != null ? ` · charged ${reportedCharge(coins, st().runtime[id]?.runGateway)}` : ""}`);
      // ViMax-style continuity: a node created by "Bridge → …" carries `bridgeTo`; the moment it
      // renders, its final frame is wired into that target so the next shot starts where this one
      // ended. Hand-off failures are logged, never failed — the render itself already succeeded.
      if (node.data.bridgeTo) {
        try {
          const videoUrl = results.find((r) => r.type === "video" && r.url)?.url;
          if (videoUrl) await continueBridgeAfterRun(id, videoUrl);
        } catch (e: any) {
          st().addLog(title, "info", `Bridge hand-off skipped: ${e?.message ?? e}`);
        }
      }
      // Portrait runs land their images back on the Character profile they were built from.
      if (node.data.collectInto) {
        try {
          const urls = results.filter((r) => r.type === "image" && r.url).map((r) => r.url!);
          collectPortraitsInto(String(node.data.collectInto), urls);
        } catch (e: any) {
          st().addLog(title, "info", `Portrait collect skipped: ${e?.message ?? e}`);
        }
      }
      return true;
    } catch (e: any) {
      if (e?.name === "AbortError") {
        st().setRuntime(id, { status: "idle", message: "Stopped", finishedAt: Date.now() });
        st().addLog(title, "info", "Stopped (the remote task may still finish with the model provider)");
      } else {
        st().setRuntime(id, { status: "error", error: e?.message ?? String(e), finishedAt: Date.now() });
        notify("error");
        st().addLog(title, "err", e?.message ?? String(e));
      }
      return false;
    } finally {
      controllers.delete(id);
    }
  })();
  ctx.memo.set(id, p);
  return p;
}

/**
 * Does this node still need a successful upstream?
 *
 * An input port can be satisfied by an upstream node, a manual URL, or nothing at all when the port
 * is optional. Treating *any* failed upstream as fatal failed nodes that were already fully fed —
 * e.g. a start-frame node with two reference images where only one branch broke. The rule here is
 * the honest one: fail only when a port that requires an input has no output behind it.
 */
function needsUpstream(id: string): boolean {
  const st0 = st();
  const node = st0.nodes.find((n) => n.id === id);
  if (!node || node.type !== "model") return false;
  const def = getDef(node.data.modelId);
  if (!def) return false;
  const params = normalizeParams(def, node.data.params);
  for (const port of visiblePorts(def, params)) {
    const want = Array.isArray(port.type) ? port.type : [port.type];
    const edges = st0.edges.filter((e) => e.target === id && e.targetHandle === port.id);
    if (!edges.length) {
      const lo = portMin(port, params);
      const manual = String(node.data.manual?.[port.id] ?? "").trim();
      if (lo > 0 && !manual) return true;
      continue;
    }
    // Any connected source that produced something usable satisfies the port.
    //
    // This must go through outputsOf(), not runtime.results: a prompt node holds its text in its
    // data, a media node holds URLs in its items, and neither has any runtime results at all. Reading
    // runtime directly made every node fed by a prompt node look unfed, so it failed with "an
    // upstream node failed" even when everything it needed was present.
    const fed = edges.some((e) => {
      const rt = st0.runtime[e.source];
      if (rt?.status === "error") return false;
      return outputsOf(e.source).some((r) => want.includes(r.type) && (r.type === "text" ? !!r.text : !!r.url));
    });
    const manual = String(node.data.manual?.[port.id] ?? "").trim();
    if (!fed && !manual) return true;
  }
  return false;
}

/**
 * Pick a run back up after the page was reloaded.
 *
 * The model provider may continue generating and billing after the tab closes, so recovery is to
 * reattach to the task ids written to storage and keep polling — not to start a fresh,
 * second task. Nothing is re-submitted here.
 */
export async function resumeRun(id: string) {
  // On /demo nothing is really in flight: simulate the node and report success.
  if (isDemoRoute()) { await simulateResume(id); return true; }
  const S = st();
  const rt = S.runtime[id];
  if (!S.apiKeySet || !rt?.taskIds?.length) return false;
  const def = getDef(S.nodes.find((n) => n.id === id)?.data.modelId);
  if (!def?.detail) return false;
  const title = S.nodes.find((n) => n.id === id)?.data.title || def.name;
  const ac = new AbortController();
  controllers.set(id, ac);
  S.setRuntime(id, { status: "processing", message: "Reconnected — waiting for the model provider…", error: undefined, interruptedAt: undefined });
  S.addLog(title, "info", `Resumed tracking task ${rt.taskIds[0].slice(-6)} after the page was reloaded`);
  try {
    const { datas, failures } = await gather(def, rt.taskIds, ac.signal, (s) => S.setRuntime(id, { serverStatus: s, message: `Server: ${s || "…"}` }), nodeCredential(id));
    const results: Result[] = [];
    // No `sent` set survives a reload, so excluding anything the request already
    // referenced is impossible — the result keys are explicit enough to rely on.
    for (const d of datas) {
      results.push(...extractResults(def, d, new Set()));
      const t = def.textResult?.(d);
      if (t) results.push({ type: "text", text: t });
    }
    if (failures.length) S.addLog(title, "err", `${failures.length} of ${rt.taskIds.length} outputs failed: ${failures.join("; ")}`);
    if (!results.length) throw new Error(failures.length ? `All ${rt.taskIds.length} tasks failed — ${failures[0]}` : "Task finished but no output URL was found in the response.");
    const coins = datas.reduce((a, d) => a + (typeof d?.coins === "number" ? d.coins : 0), 0) || undefined;
    const finishedAt = Date.now();
    const nodeParams = normalizeParams(def, S.nodes.find((n) => n.id === id)?.data.params);
    const takePatch = recordTake(id, def, nodeParams, results, coins, S.runtime[id]?.startedAt, finishedAt);
    S.setRuntime(id, { status: "done", results, coins, finishedAt, message: undefined, error: undefined, failedOutputs: failures.length ? failures : undefined, totalOutputs: rt.taskIds.length, ...takePatch });
    S.addLog(title, "ok", `Recovered · ${results.length} output${results.length > 1 ? "s" : ""}${coins != null ? ` · charged ${reportedCharge(coins, st().runtime[id]?.runGateway)}` : ""}`);
    return true;
  } catch (e: any) {
    if (e?.name === "AbortError") return false;
    const msg = e?.message ?? String(e);
    S.setRuntime(id, { status: "error", error: msg, finishedAt: Date.now() });
    S.addLog(title, "err", `Resume failed: ${msg}`);
    return false;
  } finally {
    controllers.delete(id);
    persistWorkflow();
  }
}

/** Resume every run that was in flight when the page closed. Called once on startup. */
export async function resumeInterrupted() {
  const ids = Object.entries(st().runtime)
    .filter(([, r]) => r.status === "resuming" && r.taskIds?.length)
    .map(([id]) => id);
  if (!ids.length) return;
  st().toast(`Reconnected to ${ids.length} run${ids.length > 1 ? "s" : ""} that was still going.`, "info");
  await pool(ids, RUN_SLOTS, (id) => resumeRun(id).then(() => undefined));
  persistWorkflow();
}

export async function runNode(id: string) {
  if (isDemoRoute()) { await simulateNodeWithUpstream(id); return; }
  if (!hasAnyConfiguredKey()) { st().set({ modal: "key" }); return; }
  // Only the clicked node is regenerated. Upstream nodes are pulled in by exec() when this
  // node needs them, but an upstream that already has a result is reused rather than
  // re-billed — clicking "run" on the second node must not silently regenerate the first.
  const runId = beginRunSnapshot([id], "node");
  try {
    await exec(id, { runId, force: (x) => x === id, memo: new Map() });
  } finally {
    finishRunSnapshot(runId, [id]);
  }
}

/**
 * Re-run one node and leave its upstream alone.
 *
 * The four rules below are the whole point of a re-run, and each of them was a way to lose money or
 * lose work:
 *
 *  - **Upstream with a finished result is reused, not re-billed.** Every upstream node of this one is
 *    pinned, so `exec` returns its existing result instead of starting another task. This is the
 *    reported case — "I don't like the result of one node, how do I rerun it" — and the answer must
 *    not cost the four images before it.
 *  - **An upstream with no result is still allowed to run.** Refusing instead would make the button
 *    fail on exactly the graph where you want it: a node you have never run, whose inputs have never
 *    run either. There is nothing to reuse, so there is nothing to protect.
 *  - **Downstream results are invalidated, because they were made from what you just replaced.** The
 *    nodes are not run (that is what "and everything after" is for), but their stale outputs must not
 *    sit on the canvas looking current, and a later "run from here" must not reuse them.
 *  - **The old result stays until a new one exists.** If the request fails, the node keeps showing
 *    what it had; a re-run is an attempt, not a demolition.
 */
export async function rerunNode(id: string) {
  if (isDemoRoute()) { await simulateRerunNode(id); return; }
  if (!hasAnyConfiguredKey()) { st().set({ modal: "key" }); return; }
  const node = st().nodes.find((n) => n.id === id);
  if (!node || node.type !== "model") return;
  if (isRunning(id)) { st().toast("That node is still running — stop it first.", "info"); return; }

  // What this node feeds, walking the same graph the executor walks.
  const after = downstreamModels(id);
  for (const d of after) {
    const rt = st().runtime[d];
    if (rt?.results?.length || rt?.status === "done") {
      st().setRuntime(d, { status: "idle", results: undefined, message: "Out of date — its input was re-run", error: undefined, finishedAt: undefined, coins: undefined });
    }
  }
  if (after.length) {
    st().addLog(node.data.title || getDef(node.data.modelId)?.name || "Node", "info",
      `Re-running this node — ${after.length} node${after.length > 1 ? "s" : ""} after it now need re-running too.`);
  }
  // Seeded only when the upstream already has something; otherwise it is allowed to run.
  const runId = beginRunSnapshot([id], "rerun");
  const ctx: Ctx = { runId, force: (x) => x === id, memo: new Map() };
  try {
    await exec(id, ctx);
  } finally {
    finishRunSnapshot(runId, [id]);
    persistWorkflow();
  }
}

/**
 * Re-run one node and everything downstream of it, in order.
 *
 * The graph executor already runs upstream-first and memoises, so the set is simply "this node and
 * everything it feeds" — each downstream node waits for its inputs because that is what `exec` does
 * for any node.
 */
export async function rerunFrom(id: string) {
  if (isDemoRoute()) { await simulateRerunFrom(id); return; }
  if (!hasAnyConfiguredKey()) { st().set({ modal: "key" }); return; }
  if (isRunning(id)) { st().toast("That node is still running — stop it first.", "info"); return; }
  const ids = [id, ...downstreamModels(id)];
  // Everything in this set is meant to run: the pressed node, and the nodes downstream of it whose
  // inputs are about to change. `runNodes` with no `only` would keep whoever already has a result —
  // which for "and everything after" is everybody.
  await runNodes(ids, false, ids);
  const bad = ids.filter((i) => st().runtime[i]?.status === "error").length;
  st().toast(
    bad ? `Re-ran ${ids.length} nodes · ${bad} failed` : `Re-ran ${ids.length} node${ids.length > 1 ? "s" : ""} — this node and everything after it`,
    bad ? "err" : "ok",
  );
}

/**
 * Run a set of nodes.
 *
 * `all` means "run every one of these again". It is the *only* thing that forces a node that already
 * has a result, and it exists for `runAll` — "run the workflow" over a finished canvas is a request to
 * redo the workflow, and it says so by counting what it will redo before you press it.
 *
 * Without `all`, a node that already has a result is **kept**. This was the reported bug: a scoped run
 * planned 10 nodes of which the first 5 had already run, and pressing it re-billed all 10, because the
 * old code forced every id it was handed. The plan's job is to name what the scope *covers*; whether
 * each covered node needs a request is `exec`'s job, and it already knew how to answer.
 *
 * `only` is the opposite case: nodes that must run even though they have a result — the node you just
 * pressed "run again" on, and (in `rerunFrom`) the nodes that depend on it, which are stale by
 * construction.
 */
export async function runNodes(ids: string[], all = false, only?: string[]) {
  if (!ids.length) return;
  if (isDemoRoute()) { await simulateRunNodes(ids); return; }
  if (!hasAnyConfiguredKey()) { st().set({ modal: "key" }); return; }
  // No `only` means "no node is being forced" — *not* "every node is". The default has to be the
  // quiet one, or the bug comes straight back the next time a caller hands over a planned set.
  const must = new Set(only ?? []);
  const runId = beginRunSnapshot(ids, all ? "workflow" : "selection");
  const ctx: Ctx = { runId, force: (x) => all || must.has(x), memo: new Map() };
  // A bounded pool keeps task/query traffic civil; the API provider decides what runs in
  // parallel on the account. `exec` memoises, so upstream nodes are still run once.
  try {
    await pool(ids, RUN_SLOTS, (i) => exec(i, ctx).then(() => undefined));
  } finally {
    finishRunSnapshot(runId, ids);
    persistWorkflow();
  }
}

export async function runAll() {
  if (isDemoRoute()) { await simulateRunAll(); return; }
  const ids = st().nodes.filter((n) => n.type === "model").map((n) => n.id);
  if (!ids.length) { st().toast("Add a model node first.", "info"); return; }
  await runNodes(ids, true);
  const bad = ids.filter((i) => st().runtime[i]?.status === "error").length;
  // Skipped branches are reported, not counted as failures: "Run all" on five nodes where two have
  // no prompt did not fail twice, it ran three and left two switched off.
  const skipped = ids.filter((i) => st().runtime[i]?.status === "skipped").length;
  const ran = ids.length - bad - skipped;
  // The workflow-level sound fires regardless of `soundOnNode`: this is the "your batch is done,
  // come back to the tab" notification, and that is the whole point of the setting.
  if (useStore.getState().settings.sound) {
    playSound(bad ? "error" : "workflow", useStore.getState().settings.soundStyle ?? "chime");
  }
  const parts = [`${ran} ran`];
  if (skipped) parts.push(`${skipped} skipped (nothing to run on)`);
  if (bad) parts.push(`${bad} error${bad > 1 ? "s" : ""}`);
  st().toast(
    bad ? `Finished with ${bad} error${bad > 1 ? "s" : ""} — ${parts.join(" · ")}` : `Workflow finished — ${parts.join(" · ")}`,
    bad ? "err" : skipped ? "info" : "ok",
  );
}

export function stopNode(id: string) {
  if (isDemoRoute()) { stopSim(id); return; }
  decideApproval(id, false);
  controllers.get(id)?.abort();
  // A node blocked on a dead upstream latch would otherwise sit in "queued" forever.
  const rt = st().runtime[id];
  if (rt?.status === "queued") st().setRuntime(id, { status: "idle", message: "Stopped", finishedAt: Date.now() });
}
export function stopAll() {
  if (isDemoRoute()) { stopAllSims(); return; }
  for (const id of approvalWaiters.keys()) decideApproval(id, false);
  controllers.forEach((c) => c.abort());
}
export const isRunning = (id: string) => ["queued", "awaitingApproval", "submitting", "uploading", "processing", "resuming"].includes(st().runtime[id]?.status ?? "");

/**
 * Price one model node. The quote is built from a *preview* request, so upstream
 * outputs that don't exist yet are stood in for by placeholders — but the pricing
 * fields (duration, resolution, output count) are the real ones.
 */

export { inPorts, rv };
