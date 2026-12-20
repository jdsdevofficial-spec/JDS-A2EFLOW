import {
  interpolatePose,
  type CameraPose,
  type PrevizCamera,
  type PrevizSequenceSettings,
  type PrevizSequenceTransition,
  type PrevizShotTransition,
  type PrevizSnap,
  type Vec3,
} from "./previz";
import type { StoryboardClip } from "./storyboard";
import { shotGenerationPrompt } from "./previzProduction";

export const DEFAULT_SEQUENCE_SETTINGS: Required<Pick<PrevizSequenceSettings,
  "cameraMode" | "matchMotion" | "preserveCharacterContinuity" | "preserveEnvironmentContinuity" |
  "suggestTransitions" | "syncAudio" | "outputAspect" | "outputLongSide" | "frameRate" | "transitions" | "audioTracks"
>> = {
  cameraMode: "hard-cut",
  matchMotion: true,
  preserveCharacterContinuity: true,
  preserveEnvironmentContinuity: true,
  suggestTransitions: true,
  syncAudio: true,
  outputAspect: "16:9",
  outputLongSide: 1280,
  frameRate: 30,
  transitions: {},
  audioTracks: [],
};

export function resolveSequenceSettings(settings?: PrevizSequenceSettings) {
  return { ...DEFAULT_SEQUENCE_SETTINGS, ...settings, transitions: { ...DEFAULT_SEQUENCE_SETTINGS.transitions, ...settings?.transitions }, audioTracks: settings?.audioTracks ?? [] };
}

export function transitionForShot(shot: PrevizSnap, settings: PrevizSequenceSettings | undefined, index: number, count: number, nextShot?: PrevizSnap): PrevizSequenceTransition {
  const edge = settings?.transitions?.[shot.id];
  const type = edge?.type ?? shot.transition ?? "cut";
  const nextDuration = Number(edge?.durationSec ?? shot.transitionDurationSec ?? 0.5);
  const nextClipDuration = Math.max(0.5, Number(shot.durationSec) || 3);
  const followingDuration = Math.max(0.5, Number(nextShot?.durationSec ?? (index < count - 1 ? 3 : shot.durationSec)) || 3);
  const maxDuration = Math.max(0.1, Math.min(nextClipDuration, followingDuration) / 2);
  return { type, durationSec: Math.max(0, Math.min(maxDuration, Number.isFinite(nextDuration) ? nextDuration : 0.5)) };
}

export interface SequenceTimelineItem {
  shotId: string;
  index: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  transition: PrevizSequenceTransition;
}

const OVERLAP_TRANSITIONS = new Set<PrevizShotTransition>(["cross-dissolve", "whip-pan", "push", "continuous-move", "fade-through-black"]);

export function buildSequenceTimeline(shots: PrevizSnap[], settings?: PrevizSequenceSettings): SequenceTimelineItem[] {
  let cursor = 0;
  return shots.map((shot, index) => {
    const durationSec = Math.max(0.5, Number(shot.durationSec) || 3);
    const transition = transitionForShot(shot, settings, index, shots.length, shots[index + 1]);
    const startSec = cursor;
    const endSec = startSec + durationSec;
    const overlaps = index < shots.length - 1 && OVERLAP_TRANSITIONS.has(transition.type) ? transition.durationSec : 0;
    cursor = endSec - overlaps;
    return { shotId: shot.id, index, startSec: Number(startSec.toFixed(2)), endSec: Number(endSec.toFixed(2)), durationSec, transition };
  });
}

export function totalSequenceDuration(shots: PrevizSnap[], settings?: PrevizSequenceSettings): number {
  const timeline = buildSequenceTimeline(shots, settings);
  return timeline.length ? timeline[timeline.length - 1].endSec : 0;
}

function staticPose(camera: PrevizCamera): CameraPose {
  return {
    position: [...camera.position], target: [...camera.target], focalMm: camera.focalMm,
    rollDeg: camera.rollDeg, apertureF: camera.apertureF, focusDistanceM: camera.focusDistanceM,
  };
}

export function sampleCameraPath(camera: PrevizCamera, progress: number): CameraPose {
  const base = staticPose(camera);
  const points = [camera.poseA ?? base, ...(camera.waypoints ?? []), camera.poseB ?? base];
  const t = Math.max(0, Math.min(1, progress));
  const scaled = t * (points.length - 1);
  const segment = Math.min(points.length - 2, Math.floor(scaled));
  return interpolatePose(points[segment], points[segment + 1], scaled - segment, camera.moveEasing ?? "linear");
}

const vecDistance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const vecSub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vecAdd = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vecDot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vecLength = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const normalize = (a: Vec3): Vec3 => { const len = vecLength(a); return len > 1e-6 ? [a[0] / len, a[1] / len, a[2] / len] : [0, 0, 0]; };

export interface CameraStitchFinding {
  shotId: string;
  severity: "review" | "info";
  category: "camera" | "motion";
  message: string;
}

export function analyzeCameraStitching(shots: PrevizSnap[]): CameraStitchFinding[] {
  const findings: CameraStitchFinding[] = [];
  for (let index = 1; index < shots.length; index++) {
    const previous = shots[index - 1];
    const current = shots[index];
    const a = previous.cameraSnapshot;
    const b = current.cameraSnapshot;
    if (!a || !b) {
      findings.push({ shotId: current.id, severity: "info", category: "camera", message: "One shot has no frozen camera snapshot; capture both endpoints to evaluate camera continuity." });
      continue;
    }
    const end = sampleCameraPath(a, 1);
    const start = sampleCameraPath(b, 0);
    const positionGap = vecDistance(end.position, start.position);
    const targetGap = vecDistance(end.target, start.target);
    if (positionGap > 0.35 || targetGap > 0.6) {
      findings.push({ shotId: current.id, severity: "review", category: "camera", message: `Camera handoff has a ${positionGap.toFixed(1)}m position gap and ${targetGap.toFixed(1)}m look-target gap.` });
    }
    const facingA = normalize(vecSub(end.target, end.position));
    const facingB = normalize(vecSub(start.target, start.position));
    const facingDot = vecDot(facingA, facingB);
    if (facingDot < 0.7) findings.push({ shotId: current.id, severity: "review", category: "camera", message: `Camera heading changes by about ${Math.round(Math.acos(Math.max(-1, Math.min(1, facingDot))) * 180 / Math.PI)}° across the handoff.` });
    if (Math.abs(end.focalMm - start.focalMm) > 25) findings.push({ shotId: current.id, severity: "info", category: "camera", message: `Lens jumps from ${end.focalMm}mm to ${start.focalMm}mm; check whether the change is intentional.` });

    const velocityA = vecSub(sampleCameraPath(a, 1).position, sampleCameraPath(a, 0.9).position);
    const velocityB = vecSub(sampleCameraPath(b, 0.1).position, sampleCameraPath(b, 0).position);
    const speedA = vecLength(velocityA) / Math.max(0.1, a.moveDurationSec ?? previous.durationSec ?? 3);
    const speedB = vecLength(velocityB) / Math.max(0.1, b.moveDurationSec ?? current.durationSec ?? 3);
    if (speedA > 0.03 && speedB > 0.03) {
      const directionDot = vecDot(normalize(velocityA), normalize(velocityB));
      if (directionDot < 0.55) findings.push({ shotId: current.id, severity: "review", category: "motion", message: "Camera movement changes direction at the cut; continue the move or mark an intentional reversal." });
      const ratio = Math.max(speedA, speedB) / Math.min(speedA, speedB);
      if (ratio > 1.8) findings.push({ shotId: current.id, severity: "info", category: "motion", message: `Camera speed changes by ${ratio.toFixed(1)}× across the handoff; consider easing or matching speed.` });
    } else if ((speedA > 0.1) !== (speedB > 0.1)) {
      findings.push({ shotId: current.id, severity: "info", category: "motion", message: "One shot moves and the adjacent shot holds; consider a deliberate settle or a motion continuation." });
    }
  }
  return findings;
}

function translatePose(pose: CameraPose, positionDelta: Vec3, targetDelta: Vec3): CameraPose {
  return { ...pose, position: vecAdd(pose.position, positionDelta), target: vecAdd(pose.target, targetDelta) };
}

/** Translate each following camera path so its start pose exactly meets the preceding end pose. */
function cameraPathLength(camera: PrevizCamera): number {
  const points = [sampleCameraPath(camera, 0).position, ...(camera.waypoints ?? []).map((point) => point.position), sampleCameraPath(camera, 1).position];
  let total = 0;
  for (let i = 1; i < points.length; i++) total += vecDistance(points[i - 1], points[i]);
  return total;
}

export function stitchCameraPaths(shots: PrevizSnap[], options: { preserveApproved?: boolean; matchMotion?: boolean } = {}): PrevizSnap[] {
  const out = structuredClone(shots);
  for (let i = 1; i < out.length; i++) {
    if (options.preserveApproved && out[i].approvalState === "approved") continue;
    const previous = out[i - 1].cameraSnapshot;
    const current = out[i].cameraSnapshot;
    if (!previous || !current) continue;
    const end = sampleCameraPath(previous, 1);
    const start = sampleCameraPath(current, 0);
    const positionDelta = vecSub(end.position, start.position);
    const targetDelta = vecSub(end.target, start.target);
    const translated: PrevizCamera = {
      ...current,
      position: vecAdd(current.position, positionDelta),
      target: vecAdd(current.target, targetDelta),
      poseA: current.poseA ? translatePose(current.poseA, positionDelta, targetDelta) : undefined,
      poseB: current.poseB ? translatePose(current.poseB, positionDelta, targetDelta) : undefined,
      waypoints: current.waypoints?.map((point) => translatePose(point, positionDelta, targetDelta)),
    };
    if (translated.poseA) translated.poseA = { ...translated.poseA, focalMm: end.focalMm };
    if (options.matchMotion) {
      const previousVelocity = vecSub(sampleCameraPath(previous, 1).position, sampleCameraPath(previous, 0.9).position);
      const previousDuration = Math.max(0.1, previous.moveDurationSec ?? out[i - 1].durationSec ?? 3);
      const terminalSpeed = vecLength(previousVelocity) / (previousDuration * 0.1);
      const nextDistance = cameraPathLength(current);
      if (terminalSpeed > 0.03 && nextDistance > 0.05) translated.moveDurationSec = Math.max(0.5, Math.min(30, nextDistance / terminalSpeed));
    }
    out[i].cameraSnapshot = translated;
  }
  return out;
}

export function suggestShotTransition(previous: PrevizSnap, current: PrevizSnap): PrevizSequenceTransition {
  const a = previous.cameraSnapshot;
  const b = current.cameraSnapshot;
  if (!a || !b) return { type: "cut", durationSec: 0 };
  const end = sampleCameraPath(a, 1);
  const start = sampleCameraPath(b, 0);
  const gap = vecDistance(end.position, start.position) + vecDistance(end.target, start.target) * 0.5;
  const sameScene = previous.sceneId && current.sceneId ? previous.sceneId === current.sceneId : previous.sceneSnapshot?.name === current.sceneSnapshot?.name;
  const directionA = normalize(vecSub(sampleCameraPath(a, 1).position, sampleCameraPath(a, 0.9).position));
  const directionB = normalize(vecSub(sampleCameraPath(b, 0.1).position, sampleCameraPath(b, 0).position));
  if (vecDot(directionA, directionB) < -0.35 && vecLength(directionA) > 0 && vecLength(directionB) > 0) return { type: "whip-pan", durationSec: 0.35 };
  if (sameScene && gap < 1 && Math.abs(end.focalMm - start.focalMm) < 15) return { type: "continuous-move", durationSec: 0.5 };
  if (sameScene && gap < 4) return { type: "match-cut", durationSec: 0 };
  if (!sameScene) return { type: "cross-dissolve", durationSec: 0.6 };
  return { type: "cutaway", durationSec: 0 };
}

export interface SequenceClipSource {
  url: string;
  kind: "video" | "image";
  modelId?: string;
  providerId?: string;
}

/** Uses completed generated videos when available and falls back to captured previz frames. */
export function buildSequenceClips(
  shots: PrevizSnap[],
  generatedByShot: Record<string, SequenceClipSource | undefined>,
  settings?: PrevizSequenceSettings,
): StoryboardClip[] {
  return shots.map((shot, index) => {
    const source = generatedByShot[shot.id];
    const transition = transitionForShot(shot, settings, index, shots.length, shots[index + 1]);
    return {
      id: shot.id,
      nodeId: shot.runNodeId ?? shot.id,
      title: shot.label || `Shot ${index + 1}`,
      caption: shot.prompt,
      kind: source?.kind ?? "image",
      url: source?.url ?? shot.dataUrl,
      durationSec: Math.max(0.5, Number(shot.durationSec) || 3),
      sourceInSec: shot.videoSourceInSec ?? 0,
      transition: transition.type,
      transitionDurationSec: transition.durationSec,
      sourceModelId: source?.modelId,
      sourceProviderId: source?.providerId,
    };
  });
}

export function sequenceSourceSummary(clips: StoryboardClip[]) {
  const videoCount = clips.filter((clip) => clip.kind === "video").length;
  const fallbackCount = clips.length - videoCount;
  const modelIds = [...new Set(clips.map((clip) => clip.sourceModelId).filter((id): id is string => !!id))];
  const providerIds = [...new Set(clips.map((clip) => clip.sourceProviderId).filter((id): id is string => !!id))];
  return { videoCount, fallbackCount, modelIds, providerIds, total: clips.length };
}

export function validateSequenceSources(clips: StoryboardClip[]): string[] {
  const messages: string[] = [];
  const summary = sequenceSourceSummary(clips);
  if (summary.fallbackCount) messages.push(`${summary.fallbackCount} shot${summary.fallbackCount === 1 ? " uses" : "s use"} a captured still because no generated video is linked yet.`);
  if (summary.videoCount && clips.some((clip) => clip.kind === "video" && !clip.sourceModelId)) messages.push("At least one generated clip is missing model metadata; provider compatibility cannot be inferred from the URL alone.");
  if (summary.modelIds.length > 1) messages.push(`Mixed source models (${summary.modelIds.join(", ")}) will be stitched as delivered; matching model names do not guarantee identical provider inputs or visual output.`);
  if (summary.providerIds.length > 1) messages.push(`This sequence contains outputs from multiple providers (${summary.providerIds.join(", ")}); each shot is checked and shown separately, with no cross-provider equivalence assumed.`);
  if (clips.some((clip) => clip.kind === "video" && !clip.sourceProviderId)) messages.push("At least one generated clip has no recorded provider/gateway metadata; source URL and model name are not enough to establish provider compatibility.");
  messages.push("Video frames are letterboxed to the chosen output aspect and rendered at the sequence frame rate. Remote assets and audio must allow browser CORS.");
  return messages;
}

export function sequenceManifest(shots: PrevizSnap[], settings?: PrevizSequenceSettings, sources: Record<string, SequenceClipSource | undefined> = {}) {
  const timeline = buildSequenceTimeline(shots, settings);
  return {
    format: "a2eflow-previz-sequence-v1",
    title: settings?.title || "Sequence Director",
    cameraMode: settings?.cameraMode ?? "hard-cut",
    output: {
      aspect: settings?.outputAspect ?? "16:9",
      longSide: settings?.outputLongSide ?? 1280,
      frameRate: settings?.frameRate ?? 30,
    },
    durationSec: totalSequenceDuration(shots, settings),
    audioTracks: settings?.syncAudio === false ? [] : settings?.audioTracks ?? [],
    shots: shots.map((shot, i) => ({
      index: i + 1,
      id: shot.id,
      label: shot.label,
      startSec: timeline[i]?.startSec ?? 0,
      endSec: timeline[i]?.endSec ?? 0,
      durationSec: timeline[i]?.durationSec ?? 0,
      transition: timeline[i]?.transition,
      cameraId: shot.cameraId,
      camera: shot.cameraSnapshot,
      sceneId: shot.sceneId,
      modelId: sources[shot.id]?.modelId,
      providerId: sources[shot.id]?.providerId,
      intendedModelId: shot.modelId,
      source: sources[shot.id] ?? null,
      generatedResults: shot.generatedResults ?? [],
      revision: shot.revision ?? 1,
      approvalState: shot.approvalState ?? "draft",
      workflowState: shot.workflowState ?? (shot.approvalState === "approved" ? "approved" : "previsualizing"),
      references: shot.references ?? [],
      videoReferenceNodeIds: shot.videoReferenceNodeIds ?? [],
      continuity: {
        subject: shot.subject,
        timeOfDay: shot.timeOfDay,
        atmosphere: shot.atmosphere,
        screenDirection: shot.screenDirection ?? "static",
        lightingNotes: shot.lightingNotes,
        actors: shot.sceneSnapshot?.actors?.map((actor) => ({ id: actor.soulId ?? actor.id, label: actor.label, costume: actor.costume, appearanceNotes: actor.appearanceNotes, position: actor.position })),
        props: shot.sceneSnapshot?.props?.map((prop) => ({ id: prop.id, label: prop.label, position: prop.position })),
        scene: shot.sceneSnapshot ? { name: shot.sceneSnapshot.name, setPreset: shot.sceneSnapshot.setPreset, lightPreset: shot.sceneSnapshot.lightPreset, exposure: shot.sceneSnapshot.exposure } : undefined,
      },
      prompt: shotGenerationPrompt(shot),
    })),
  };
}
