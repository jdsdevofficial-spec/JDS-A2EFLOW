import { featurePricing } from "./api";
import { estimateFromUsdCatalog, formatUsd, usdEstimateBasis } from "./usdPricing";
import { useStore } from "./store";
import { buildRequest } from "./build";
import { getDef, normalizeParams } from "./registry";
import { durationValue } from "./duration";
import { exactModelName } from "./modelName";

/*
 * Estimates come from Cheap.dev's public live USD catalog and its declared billing units.
 * No gateway-credit quote or legacy credit rate is used for user-facing estimates.
 */

const st = () => useStore.getState();

export async function quoteNode(id: string, opts: { silent?: boolean } = {}) {
  const silent = !!opts.silent;
  st().setRuntime(id, { quoting: true, quoteError: undefined, quoteStatus: undefined });

  try {
    const { def, body, error } = await buildRequest(id, true);
    if (error || !def) {
      st().setRuntime(id, {
        quote: null,
        quoting: false,
        quoteError: error ?? "Request could not be built.",
        quoteStatus: "invalid",
        quoteBasis: undefined,
      });
      return;
    }

    const table = await featurePricing();
    const estimate = estimateFromUsdCatalog(
      table.usdPrices ?? {},
      table.units ?? {},
      { id: def.id, name: def.name, endpoint: def.endpoint },
      body ?? {},
      table.multipliers,
    );
    const node = st().nodes.find((n) => n.id === id);
    const label = (node?.data.title as string) || exactModelName(def, normalizeParams(def, node?.data.params));
    if (!estimate) {
      const reason = def.endpoint === "/v1/userGrokImage/start"
        ? "No USD catalog price or billing unit is published for Grok Imagine Image; only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/userWan30/start" && body?.parameters?.duration === -1
          ? "Wan 3.0 Intelligent duration (-1) chooses the output length during generation, so cost cannot be estimated before running; only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/userWan30/start" && Array.isArray(body?.input?.media) && body.input.media.some((item: any) => item?.type === "reference_video")
          ? "Wan 3.0 with reference videos bills input-video duration plus output duration; only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/userWan25/start" && body?.model === "wan2.7-i2v" && body?.task_type === "reference_image" && Array.isArray(body?.reference_media) && body.reference_media.some((item: any) => item?.type === "reference_video")
          ? "Wan 2.7 Reference with video inputs bills input-video duration plus output duration; image-only references show live estimates."
        : def.endpoint === "/v1/userWan25/start" && body?.model === "wan2.7-i2v" && !["text_to_video", "first_frame", "first_last_frame", "video_extend"].includes(body?.task_type)
          ? `Cheap.dev publishes no separate USD catalog rate for Wan 2.7 ${String(body?.task_type ?? "this").replace(/_/g, " ")} mode (only text to video, first frame, first + last frame, image-only reference, and extend video at 720p/1080p are priced live); only the completed task's reported charge can be shown.`
        : def.endpoint === "/v1/userWan26R2V/start" && Array.isArray(body?.reference_durations) && body.reference_durations.some((d: any) => Number(d) !== 0)
          ? "Wan 2.6 Reference with video inputs bills input-video duration plus output duration; image-only references show live estimates."
        : def.endpoint === "/v1/userImage2Video/start" && body?.generation_mode === "reference-to-video"
          ? "Cheap.dev publishes no separate USD catalog rate for A2E Video Reference mode; only the completed task's reported charge can be shown."
          : def.endpoint === "/v1/userImage2Video/start" && body?.starting_video_url
            ? "Cheap.dev publishes no separate USD catalog rate for A2E Video Extend mode; only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/userImage2Video/start" && body?.model_type === "FLF2V"
          ? "Cheap.dev publishes no separate USD catalog rate for A2E Video First + Last frame mode; only the completed task's reported charge can be shown."
          : `No unambiguous USD catalog price and billing unit matched ${label}.`;
      st().setRuntime(id, { quote: null, quoting: false, quoteError: reason, quoteStatus: "unpriced", quoteBasis: undefined });
      if (!silent) st().addLog(label, "info", `No estimate: ${reason} Check the live USD price catalog.`);
      return;
    }

    const basis = usdEstimateBasis(estimate);
    st().setRuntime(id, { quote: estimate.totalUsd, quoting: false, quoteError: undefined, quoteStatus: undefined, quoteBasis: basis });
    if (!silent) st().addLog(label, "info", `USD estimate: ${formatUsd(estimate.totalUsd)} · ${basis}`);
  } catch (error: any) {
    const msg = error?.message ?? String(error);
    st().setRuntime(id, { quote: null, quoting: false, quoteError: `Live USD catalog unavailable: ${msg}`, quoteStatus: "error", quoteBasis: undefined });
    if (!silent) st().addLog("USD estimate", "err", `Could not load Cheap.dev's live USD catalog: ${msg}`);
  }
}

/** Planned duration from a directly connected video model, for downstream pending renders. */
export function plannedSourceSeconds(targetId: string): number {
  const S = st();
  const incoming = S.edges.find((edge: any) => edge.target === targetId);
  if (!incoming) return 0;
  const source = S.nodes.find((node: any) => node.id === incoming.source);
  if (!source || source.type !== "model") return 0;
  const def = getDef(source.data?.modelId);
  if (!def || def.kind !== "video") return 0;
  return durationValue(source.data?.params ?? {}, def.fields as any);
}

export const RUN_SLOTS = 4;

/** Run tasks with a concurrency cap — keeps API task/query traffic bounded. */
export async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) await fn(items[cursor++]);
  });
  await Promise.all(workers);
}

export async function quoteAll() {
  const ids = st().nodes.filter((n) => n.type === "model").map((n) => n.id);
  if (!ids.length) return;
  // All nodes share the public catalog's short-lived cache; no per-node quote requests are sent.
  await pool(ids, 4, (id) => quoteNode(id).then(() => undefined));
  const priced = ids.filter((i) => st().runtime[i]?.quote != null);
  const total = ids.reduce((a, i) => a + (st().runtime[i]?.quote ?? 0), 0);
  const missing = ids.length - priced.length;
  st().toast(
    !priced.length
      ? "No live USD estimates available — check the price catalog and billing units"
      : `Estimated total: ≈ ${formatUsd(total)}${missing ? ` · ${missing} node${missing > 1 ? "s" : ""} unpriced` : ""}`,
    missing ? "info" : "ok",
  );
}

export function totalQuote() {
  const S = st();
  return S.nodes.filter((n) => n.type === "model").reduce((a, n) => a + (S.runtime[n.id]?.quote ?? 0), 0);
}