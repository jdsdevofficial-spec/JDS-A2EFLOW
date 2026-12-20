import type { FlowNode, NodeTake, RuntimeState } from "./types";
import type { PrevizScene, PrevizShotRevision, PrevizSnap } from "./previz";
import { gatewayCoinsToUsd } from "./usdPricing";

export interface PrevizMetrics {
  previewToShotMedianMs: number | null;
  approvedRevisionCount: number;
  approvalToGenerationRatePct: number | null;
  medianApprovalToRunMs: number | null;
  medianApprovalToResultMs: number | null;
  revisionLinkageRatePct: number | null;
  linkedRunCount: number;
  canvasRunCount: number;
  estimateVariance: {
    usdMeanAbsolutePct: number | null;
    usdSamples: number;
    creditsMeanAbsolutePct: number | null;
    creditsSamples: number;
    missingOrUnmatchedActuals: number;
  };
  methodology: string[];
}

interface RevisionRecord {
  shotId: string;
  revision: number;
  approvalState: string;
  approvedAt?: number;
  previewCapturedAt?: number;
  createdAt: number;
}
interface Attempt {
  shotKey?: string;
  startedAt?: number;
  finishedAt?: number;
  successful: boolean;
  take?: NodeTake;
}
const key = (shotId: string, revision: number) => `${shotId}@${revision}`;
const median = (values: number[]): number | null => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** Calculate workspace-local shot funnel and estimate-vs-reported-actual metrics. */
export function measurePrevizMetrics(
  scene: PrevizScene | undefined,
  nodes: FlowNode[],
  runtime: Record<string, RuntimeState>,
): PrevizMetrics {
  const shots = scene?.snaps ?? [];
  const revisions: RevisionRecord[] = shots.flatMap((shot: PrevizSnap) => [
    ...((shot.revisionHistory ?? []).map((rev: PrevizShotRevision) => ({
      shotId: shot.id, revision: rev.revision, approvalState: rev.approvalState, approvedAt: rev.approvedAt,
      previewCapturedAt: rev.previewCapturedAt, createdAt: rev.createdAt,
    }))),
    {
      shotId: shot.id, revision: shot.revision ?? 1, approvalState: shot.approvalState ?? "draft",
      approvedAt: shot.approvedAt, previewCapturedAt: shot.previewCapturedAt, createdAt: shot.createdAt,
    },
  ]);
  const revisionKeys = new Set(revisions.map((rev) => key(rev.shotId, rev.revision)));
  const approved = revisions.filter((rev) => rev.approvalState === "approved" && rev.approvedAt != null);
  const attempts: Attempt[] = [];
  for (const node of nodes.filter((candidate) => candidate.type === "model")) {
    const rt = runtime[node.id];
    const shotId = typeof node.data.previzShotId === "string" ? node.data.previzShotId : undefined;
    const revision = Number(node.data.previzShotRevision);
    const shotKey = shotId && Number.isFinite(revision) ? key(shotId, revision) : undefined;
    const takes = rt?.takes ?? [];
    for (const take of takes) {
      attempts.push({
        shotKey,
        startedAt: take.durationMs != null ? take.createdAt - take.durationMs : undefined,
        finishedAt: take.createdAt,
        successful: (take.results?.length ?? 0) > 0,
        take,
      });
    }
    const active = !!rt?.startedAt && ["queued", "uploading", "submitting", "processing", "resuming"].includes(rt.status);
    const latestTakeAt = takes.reduce((latest, take) => Math.max(latest, take.createdAt), 0);
    if ((active || (rt?.status === "error" && !!rt.startedAt)) && (!takes.length || (rt!.startedAt! > latestTakeAt))) {
      attempts.push({ shotKey, startedAt: rt!.startedAt, successful: false });
    } else if (!takes.length && rt?.results?.length) {
      attempts.push({ shotKey, startedAt: rt.startedAt, finishedAt: rt.finishedAt, successful: true });
    }
  }
  const linked = attempts.filter((attempt) => !!attempt.shotKey && revisionKeys.has(attempt.shotKey));
  const approvedStarts: number[] = [];
  const approvedResults: number[] = [];
  for (const rev of approved) {
    const revAttempts = attempts.filter((attempt) => attempt.shotKey === key(rev.shotId, rev.revision));
    const firstStart = revAttempts.map((attempt) => attempt.startedAt).filter((time): time is number => time != null && time >= rev.approvedAt!).sort((a, b) => a - b)[0];
    if (firstStart != null) {
      approvedStarts.push(firstStart - rev.approvedAt!);
      const firstResult = revAttempts.filter((attempt) => attempt.successful && attempt.finishedAt != null && attempt.finishedAt >= firstStart).map((attempt) => attempt.finishedAt!).sort((a, b) => a - b)[0];
      if (firstResult != null) approvedResults.push(firstResult - rev.approvedAt!);
    }
  }
  const usdVariances: number[] = [];
  const creditVariances: number[] = [];
  let missingOrUnmatchedActuals = 0;
  for (const attempt of attempts) {
    const take = attempt.take;
    if (!take) { missingOrUnmatchedActuals++; continue; }
    if (take.coins == null) { missingOrUnmatchedActuals++; continue; }
    let estimate: number | undefined;
    let actual: number | undefined;
    let target: number[] | undefined;
    if (take.runGateway === "a2e" && take.quoteUnit === "credits") {
      estimate = take.quoteCredits;
      actual = take.coins;
      target = creditVariances;
    } else if (take.runGateway === "cheapdev" && take.quoteUnit === "usd") {
      estimate = take.quoteUsd;
      actual = gatewayCoinsToUsd(take.coins);
      target = usdVariances;
    }
    if (estimate == null || actual == null || estimate <= 0 || !target) { missingOrUnmatchedActuals++; continue; }
    target.push(Math.abs(actual - estimate) / estimate * 100);
  }
  const previewIntervals = shots.map((shot) => shot.previewCapturedAt != null ? shot.createdAt - shot.previewCapturedAt : NaN).filter(Number.isFinite);
  const approvedWithRun = approved.filter((rev) => attempts.some((attempt) => attempt.shotKey === key(rev.shotId, rev.revision) && attempt.startedAt != null && attempt.startedAt >= rev.approvedAt!)).length;
  return {
    previewToShotMedianMs: median(previewIntervals),
    approvedRevisionCount: approved.length,
    approvalToGenerationRatePct: approved.length ? approvedWithRun / approved.length * 100 : null,
    medianApprovalToRunMs: median(approvedStarts),
    medianApprovalToResultMs: median(approvedResults),
    revisionLinkageRatePct: attempts.length ? linked.length / attempts.length * 100 : null,
    linkedRunCount: linked.length,
    canvasRunCount: attempts.length,
    estimateVariance: {
      usdMeanAbsolutePct: usdVariances.length ? usdVariances.reduce((sum, value) => sum + value, 0) / usdVariances.length : null,
      usdSamples: usdVariances.length,
      creditsMeanAbsolutePct: creditVariances.length ? creditVariances.reduce((sum, value) => sum + value, 0) / creditVariances.length : null,
      creditsSamples: creditVariances.length,
      missingOrUnmatchedActuals,
    },
    methodology: [
      "Preview-to-shot uses the captured-frame timestamp and saved shot timestamp; older shots without the capture timestamp are excluded.",
      "Approval funnel uses saved approved revisions and submitted run timestamps; awaiting-approval nodes are not counted as submitted.",
      "Result latency uses successful take completion timestamps linked to the same approved revision.",
      "Estimate variance is computed only for matching A2E credits or Cheap.dev USD units. No credits-to-USD conversion is performed.",
      "Missing actual charges, missing estimates, and unsupported gateway/unit pairs are reported separately.",
    ],
  };
}
