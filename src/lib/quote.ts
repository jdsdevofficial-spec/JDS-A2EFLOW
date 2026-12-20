import { apiGateway, apiGatewayLabel, auth, featurePricing, isCheapDevBaseUrl, probeDuration } from "./api";
import { estimateA2eCredits } from "./a2eCreditPricing";
import { estimateFromUsdCatalog, formatUsd, usdEstimateBasis, type UsdEstimateOptions } from "./usdPricing";
import { useStore } from "./store";
import { buildRequest } from "./build";
import { getDef, normalizeParams } from "./registry";
import { durationValue } from "./duration";
import { exactModelName } from "./modelName";
import { credentialForProfile } from "./keyProfiles";

/*
 * Cheap.dev requests use its public live USD catalog and declared billing units.
 * Direct A2E.ai requests use a separate exact-match published credit-rate map; user-entered
 * per-profile USD equivalents are display-only and never replace the native quote unit.
 */

const st = () => useStore.getState();

const durationCache = new Map<string, number>();
const durationInFlight = new Map<string, Promise<number>>();
const quoteSeq = new Map<string, number>();

const round2 = (v: number) => Math.round(v * 100) / 100;

async function cachedProbeDuration(url: string): Promise<number> {
  if (!/^(https?:|blob:)/i.test(url)) return 0;
  const cached = durationCache.get(url);
  if (cached && cached > 0) return cached;
  let pending = durationInFlight.get(url);
  if (!pending) {
    pending = (async () => {
      try {
        const d = await probeDuration(url);
        const valid = Number.isFinite(d) && d > 0 ? d : 0;
        if (valid > 0) durationCache.set(url, valid);
        return valid;
      } catch {
        return 0;
      } finally {
        durationInFlight.delete(url);
      }
    })();
    durationInFlight.set(url, pending);
  }
  return pending;
}

export async function quoteNode(id: string, opts: { silent?: boolean } = {}) {
  const silent = !!opts.silent;
  const seq = (quoteSeq.get(id) ?? 0) + 1;
  quoteSeq.set(id, seq);
  const isStale = () => quoteSeq.get(id) !== seq;
  const selectedNode = st().nodes.find((node) => node.id === id);
  const selectedCredential = selectedNode?.data?.apiKeyProfileId
    ? credentialForProfile(selectedNode.data.apiKeyProfileId)
    : null;
  const quoteBase = selectedCredential?.baseUrl ?? auth.baseUrl;
  st().setRuntime(id, { quoting: true, quoteError: undefined, quoteStatus: undefined });

  try {
    if (selectedNode?.data?.apiKeyProfileId && !selectedCredential) {
      st().setRuntime(id, { quote: null, quoteUnit: undefined, quoting: false, quoteError: "The API key profile assigned to this node is missing.", quoteStatus: "unpriced", quoteBasis: undefined });
      return;
    }
    const { def, body, error } = await buildRequest(id, true);
    if (isStale()) return;
    if (error || !def) {
      st().setRuntime(id, {
        quote: null,
        quoteUnit: undefined,
        quoting: false,
        quoteError: error ?? "Request could not be built.",
        quoteStatus: "invalid",
        quoteBasis: undefined,
      });
      return;
    }

    if (!isCheapDevBaseUrl(quoteBase)) {
      const estimate = apiGateway(quoteBase) === "a2e" ? estimateA2eCredits(def, body ?? {}) : null;
      if (estimate) {
        const basis = `A2E published price · ${estimate.basis}`;
        st().setRuntime(id, { quote: estimate.credits, quoteUnit: "credits", quoting: false, quoteError: undefined, quoteStatus: undefined, quoteBasis: basis });
        if (!silent) st().addLog(def.name, "info", `A2E estimate: ${estimate.credits.toLocaleString()} credits · ${estimate.basis}`);
        return;
      }
      const message = apiGateway(quoteBase) === "a2e"
        ? `No verified A2E published credit rate matches this model and request mode. It remains unpriced; see ${"https://video.a2e.ai/pricing"}.`
        : `${apiGatewayLabel(quoteBase)} has no verified price catalog integrated; the request is unpriced.`;
      st().setRuntime(id, { quote: null, quoteUnit: undefined, quoting: false, quoteError: message, quoteStatus: "unpriced", quoteBasis: undefined });
      if (!silent) st().addLog(def.name, "info", message);
      return;
    }

    let quoteBody: Record<string, any> = body ?? {};
    let estimateOpts: UsdEstimateOptions | undefined;

    if (def.endpoint === "/v1/happyWanVideo/start" && Array.isArray(quoteBody.input?.media)) {
      const media: any[] = quoteBody.input.media;
      const refVideoUrls: string[] = media
        .filter((item: any) => item?.type === "reference_video" && typeof item.url === "string")
        .map((item: any) => item.url as string);
      if (refVideoUrls.length > 0) {
        const uniqueUrls = [...new Set(refVideoUrls)];
        const measuredEntries = await Promise.all(uniqueUrls.map(async (url) => [url, await cachedProbeDuration(url)] as const));
        if (isStale()) return;
        const measured = new Map<string, number>(measuredEntries);
        if (refVideoUrls.every((url) => (measured.get(url) ?? 0) > 0)) {
          quoteBody = {
            ...quoteBody,
            input: {
              ...quoteBody.input,
              media: media.map((item: any) => (
                item?.type === "reference_video" && typeof item.url === "string"
                  ? { ...item, duration: round2(measured.get(item.url)!) }
                  : item
              )),
            },
          };
        }
      }
    } else if (def.endpoint === "/v1/userHappyhorseVideo/start" && quoteBody.mode === "video-edit" && typeof quoteBody.edit_video_url === "string") {
      const probed = await cachedProbeDuration(quoteBody.edit_video_url);
      if (isStale()) return;
      if (probed > 0) {
        quoteBody = { ...quoteBody, input_video_seconds: round2(probed) };
        estimateOpts = { inputVideoSecondsMeasured: true };
      }
    } else if (
      def.endpoint === "/v1/seedance2Video/start"
      && !quoteBody.audio_urls?.length
      && Array.isArray(quoteBody.video_urls)
      && quoteBody.video_urls.length > 0
      && Number(quoteBody.duration) > 0
    ) {
      const videoUrls: string[] = quoteBody.video_urls.filter((u: any): u is string => typeof u === "string");
      if (videoUrls.length === quoteBody.video_urls.length) {
        const uniqueUrls = [...new Set(videoUrls)];
        const measuredEntries = await Promise.all(uniqueUrls.map(async (url) => [url, await cachedProbeDuration(url)] as const));
        if (isStale()) return;
        const measured = new Map<string, number>(measuredEntries);
        if (videoUrls.every((url) => (measured.get(url) ?? 0) > 0)) {
          const totalInput = videoUrls.reduce((sum, url) => sum + measured.get(url)!, 0);
          quoteBody = { ...quoteBody, input_video_duration: round2(totalInput) };
          estimateOpts = { inputVideoSecondsMeasured: true };
        }
      }
    } else if (
      def.endpoint === "/v1/klingVideo/start"
      && quoteBody.mode === "motion-control"
      && typeof quoteBody.video_url === "string"
    ) {
      const probed = await cachedProbeDuration(quoteBody.video_url);
      if (isStale()) return;
      if (probed > 0) {
        estimateOpts = { inputVideoSecondsMeasured: true, inputVideoSeconds: round2(probed) };
      }
    } else if (
      def.endpoint === "/v1/userWan26R2V/start"
      && Array.isArray(quoteBody.reference_urls)
      && Array.isArray(quoteBody.reference_durations)
      && quoteBody.reference_urls.length === quoteBody.reference_durations.length
    ) {
      const refUrls: string[] = quoteBody.reference_urls;
      const refDurs: any[] = quoteBody.reference_durations;
      const videoUrls = refUrls.filter((u, idx) => typeof u === "string" && Number(refDurs[idx]) !== 0);
      if (videoUrls.length > 0) {
        const uniqueUrls = [...new Set(videoUrls)];
        const measuredEntries = await Promise.all(uniqueUrls.map(async (url) => [url, await cachedProbeDuration(url)] as const));
        if (isStale()) return;
        const measured = new Map<string, number>(measuredEntries);
        if (videoUrls.every((url) => (measured.get(url) ?? 0) > 0)) {
          const cap = Math.floor((5 / refUrls.length) * 100) / 100;
          const probedDurs = refDurs.map((d, idx) => (
            Number(d) === 0 ? 0 : Math.min(cap, Math.max(1, Math.round(measured.get(refUrls[idx])!)))
          ));
          quoteBody = { ...quoteBody, reference_durations: probedDurs };
          estimateOpts = { inputVideoSecondsMeasured: true };
        }
      }
    } else if (
      def.endpoint === "/v1/userWan30/start"
      && Number(quoteBody.parameters?.duration) > 0
      && Array.isArray(quoteBody.input?.media)
    ) {
      const media: any[] = quoteBody.input.media;
      const refVideoUrls: string[] = media
        .filter((item: any) => item?.type === "reference_video" && typeof item.url === "string")
        .map((item: any) => item.url as string);
      if (refVideoUrls.length > 0) {
        const uniqueUrls = [...new Set(refVideoUrls)];
        const measuredEntries = await Promise.all(uniqueUrls.map(async (url) => [url, await cachedProbeDuration(url)] as const));
        if (isStale()) return;
        const measured = new Map<string, number>(measuredEntries);
        if (refVideoUrls.every((url) => (measured.get(url) ?? 0) > 0)) {
          quoteBody = {
            ...quoteBody,
            input: {
              ...quoteBody.input,
              media: media.map((item: any) => (
                item?.type === "reference_video" && typeof item.url === "string"
                  ? { ...item, duration: round2(measured.get(item.url)!) }
                  : item
              )),
            },
          };
          estimateOpts = { inputVideoSecondsMeasured: true };
        }
      }
    } else if (
      def.endpoint === "/v1/userWan25/start"
      && quoteBody.model === "wan2.7-i2v"
      && quoteBody.task_type === "reference_image"
      && Array.isArray(quoteBody.reference_media)
    ) {
      const refMedia: any[] = quoteBody.reference_media;
      const refVideoUrls: string[] = refMedia
        .filter((item: any) => item?.type === "reference_video" && typeof item.url === "string")
        .map((item: any) => item.url as string);
      if (refVideoUrls.length > 0 && refMedia.every((item: any) => item?.type === "reference_image" || item?.type === "reference_video")) {
        const uniqueUrls = [...new Set(refVideoUrls)];
        const measuredEntries = await Promise.all(uniqueUrls.map(async (url) => [url, await cachedProbeDuration(url)] as const));
        if (isStale()) return;
        const measured = new Map<string, number>(measuredEntries);
        if (refVideoUrls.every((url) => (measured.get(url) ?? 0) > 0)) {
          quoteBody = {
            ...quoteBody,
            reference_media: refMedia.map((item: any) => (
              item?.type === "reference_video" && typeof item.url === "string"
                ? { ...item, duration: round2(measured.get(item.url)!) }
                : item
            )),
          };
          estimateOpts = { inputVideoSecondsMeasured: true };
        }
      }
    } else if (def.endpoint === "/v1/actorSwap/start" && typeof quoteBody.video_url === "string") {
      // Actor Swap bills per second of the control video — probe it so the estimate has real seconds.
      const probed = await cachedProbeDuration(quoteBody.video_url);
      if (isStale()) return;
      if (probed > 0) {
        quoteBody = { ...quoteBody, input_video_seconds: round2(probed) };
        estimateOpts = { inputVideoSecondsMeasured: true, inputVideoSeconds: round2(probed) };
      }
    } else if (def.endpoint === "/v1/headSwap/start" && typeof quoteBody.target_image_url === "string") {
      // A video target bills per second (probed → measured flag picks the per-second key); an image
      // target fails the probe and stays on the per-use key.
      const probed = await cachedProbeDuration(quoteBody.target_image_url);
      if (isStale()) return;
      if (probed > 0) {
        quoteBody = { ...quoteBody, input_video_seconds: round2(probed) };
        estimateOpts = { inputVideoSecondsMeasured: true, inputVideoSeconds: round2(probed) };
      }
    } else if (def.endpoint === "/v1/userUpscale/start" && typeof quoteBody.source_url === "string") {
      // V1/V2 video rates are per second of the source; a real probe separates video (seconds)
      // from image (per use). A probe that cannot measure leaves V1 on the per-use image row and
      // forces V2 to unpriced instead of guessing.
      const probed = await cachedProbeDuration(quoteBody.source_url);
      if (isStale()) return;
      if (probed > 0) {
        quoteBody = { ...quoteBody, input_video_seconds: round2(probed) };
        estimateOpts = { inputVideoSecondsMeasured: true, inputVideoSeconds: round2(probed) };
      }
    }

    const table = await featurePricing();
    if (isStale()) return;
    const estimate = estimateFromUsdCatalog(
      table.usdPrices ?? {},
      table.units ?? {},
      { id: def.id, name: def.name, endpoint: def.endpoint },
      quoteBody,
      table.multipliers,
      estimateOpts,
    );
    const node = st().nodes.find((n) => n.id === id);
    const label = (node?.data.title as string) || exactModelName(def, normalizeParams(def, node?.data.params));
    if (!estimate) {
      const reason = def.endpoint === "/v1/userGrokImage/start"
        ? "No USD catalog price or billing unit is published for Grok Imagine Image; only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/userFlux2/start" && body?.model === "flux-3-klein"
        ? "No USD catalog price or billing unit is published for Flux 3 Klein; only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/seedance2Video/start" && body?.audio_urls?.length
          ? "Seedance 2.x with reference audio has no separate USD catalog rate; remove reference audio for live estimates, or check the completed task's reported charge."
        : def.endpoint === "/v1/seedance2Video/start" && body?.omni_reference_task_type === "edit"
          ? "Seedance 2.5 Edit uses automatic duration (-1), so output length is unknown before running; only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/seedance2Video/start" && Array.isArray(body?.video_urls) && body.video_urls.length > 0
          ? "Seedance 2.x with reference videos bills input + output seconds; could not read every reference video's metadata in this browser, so only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/klingVideo/start" && body?.mode === "motion-control"
          ? "Kling motion-control bills the measured input video length (rounded up with a 0.3s tolerance); could not read the source video metadata in this browser, so only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/userWan30/start" && body?.parameters?.duration === -1
          ? "Wan 3.0 Intelligent duration (-1) chooses the output length during generation, so cost cannot be estimated before running; only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/userWan30/start" && Array.isArray(body?.input?.media) && body.input.media.some((item: any) => item?.type === "reference_video")
          ? "Wan 3.0 with reference videos bills input-video duration (5s cap from live 480P run) plus output duration; could not read every reference video's metadata in this browser."
        : def.endpoint === "/v1/userWan25/start" && body?.model === "wan2.7-i2v" && body?.task_type === "reference_image" && Array.isArray(body?.reference_media) && body.reference_media.some((item: any) => item?.type === "reference_video")
          ? "Wan 2.7 Reference with video inputs bills input-video duration (5s cap) plus output duration; could not read every reference video's metadata in this browser."
        : def.endpoint === "/v1/userWan25/start" && body?.model === "wan2.7-i2v" && !["text_to_video", "first_frame", "first_last_frame", "video_extend"].includes(body?.task_type)
          ? `Cheap.dev publishes no separate USD catalog rate for Wan 2.7 ${String(body?.task_type ?? "this").replace(/_/g, " ")} mode (only text to video, first frame, first + last frame, image-only reference, and extend video at 720p/1080p are priced live); only the completed task's reported charge can be shown.`
        : def.endpoint === "/v1/userWan26R2V/start" && Array.isArray(body?.reference_durations) && body.reference_durations.some((d: any) => Number(d) !== 0)
          ? "Wan 2.6 Reference with video inputs bills capped input-video duration (5s cap) plus output duration; could not read every reference video's metadata in this browser."
        : def.endpoint === "/v1/happyWanVideo/start" && body?.parameters?.reference_task_type === "edit"
          ? "HappyWan Video edit bills 2× the server-measured input video duration (input + output at the resolution rate); could not read the source video metadata in this browser, so only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/happyWanVideo/start" && body?.parameters?.reference_task_type === "extend"
          ? "HappyWan Video extend bills the server-measured input video duration plus requested output duration; could not read the source video metadata in this browser, so only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/happyWanVideo/start" && Array.isArray(body?.input?.media) && body.input.media.some((item: any) => item?.type === "reference_video")
          ? "HappyWan with reference videos bills input-video duration plus requested output duration; could not read every reference video's metadata in this browser."
        : def.endpoint === "/v1/userHappyhorseVideo/start" && body?.mode === "video-edit"
          ? "HappyHorse Video edit bills the input video duration; could not read the source video metadata in this browser, so only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/userImage2Video/start" && body?.generation_mode === "reference-to-video"
          ? "Cheap.dev publishes no separate USD catalog rate for A2E Video Reference mode; only the completed task's reported charge can be shown."
          : def.endpoint === "/v1/userImage2Video/start" && body?.starting_video_url
            ? "Cheap.dev publishes no separate USD catalog rate for A2E Video Extend mode; only the completed task's reported charge can be shown."
        : def.endpoint === "/v1/userImage2Video/start" && body?.model_type === "FLF2V"
          ? "Cheap.dev publishes no separate USD catalog rate for A2E Video First + Last frame mode; only the completed task's reported charge can be shown."
          : `No unambiguous USD catalog price and billing unit matched ${label}.`;
      st().setRuntime(id, { quote: null, quoteUnit: undefined, quoting: false, quoteError: reason, quoteStatus: "unpriced", quoteBasis: undefined });
      if (!silent) st().addLog(label, "info", `No estimate: ${reason} Check the live USD price catalog.`);
      return;
    }

    const basis = usdEstimateBasis(estimate);
    st().setRuntime(id, { quote: estimate.totalUsd, quoteUnit: "usd", quoting: false, quoteError: undefined, quoteStatus: undefined, quoteBasis: basis });
    if (!silent) st().addLog(label, "info", `USD estimate: ${formatUsd(estimate.totalUsd)} · ${basis}`);
  } catch (error: any) {
    if (isStale()) return;
    const msg = error?.message ?? String(error);
    st().setRuntime(id, { quote: null, quoteUnit: undefined, quoting: false, quoteError: `Live USD catalog unavailable: ${msg}`, quoteStatus: "error", quoteBasis: undefined });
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

export async function quoteAll(opts: { silent?: boolean } = {}) {
  const silent = !!opts.silent;
  const ids = st().nodes.filter((n) => n.type === "model").map((n) => n.id);
  if (!ids.length) return;
  // All nodes share the public catalog's short-lived cache; no per-node quote requests are sent.
  await pool(ids, 4, (id) => quoteNode(id).then(() => undefined));
  const runtimes = ids.map((id) => st().runtime[id]);
  const usdTotal = runtimes.reduce((sum, runtime) => sum + (runtime?.quoteUnit === "usd" ? runtime.quote ?? 0 : 0), 0);
  const creditTotal = runtimes.reduce((sum, runtime) => sum + (runtime?.quoteUnit === "credits" ? runtime.quote ?? 0 : 0), 0);
  const priced = runtimes.filter((runtime) => runtime?.quote != null);
  const missing = ids.length - priced.length;
  const unitTotals = [usdTotal > 0 ? `≈ ${formatUsd(usdTotal)}` : "", creditTotal > 0 ? `≈ ${creditTotal.toLocaleString()} A2E credits` : ""].filter(Boolean);
  if (!silent) st().toast(
    !priced.length
      ? "No live estimates available for these requests"
      : `Estimated total${unitTotals.length > 1 ? "s" : ""}: ${unitTotals.join(" + ")}${missing ? ` · ${missing} node${missing > 1 ? "s" : ""} unpriced` : ""}`,
    missing ? "info" : "ok",
  );
}

export function totalQuote() {
  const S = st();
  // Used by USD budget controls; provider credits are intentionally not converted or mixed in.
  return S.nodes.filter((n) => n.type === "model").reduce((a, n) => {
    const runtime = S.runtime[n.id];
    return a + (runtime?.quoteUnit === "usd" ? runtime.quote ?? 0 : 0);
  }, 0);
}