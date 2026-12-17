export type Vec3 = [number, number, number];
export type PrevizAspect = "16:9" | "9:16" | "1:1" | "2.39:1";
export type ActorPose = "idle" | "walk" | "point" | "sit" | "confront";
export type PropShape = "box" | "crate" | "cylinder" | "wall" | "arch" | "table";
export type LightPreset = "orbital" | "studio" | "golden" | "neon";
export type SetPreset = "orbital" | "studio" | "alley" | "tabletop";

export interface PrevizActor {
  id: string;
  label: string;
  color: string;
  position: Vec3;
  rotationY: number;
  scale: number;
  pose: ActorPose;
  visible: boolean;
}

export interface PrevizProp {
  id: string;
  label: string;
  shape: PropShape;
  color: string;
  position: Vec3;
  rotationY: number;
  scale: Vec3;
  visible: boolean;
  emissive?: string;
}

export const FOCAL_MIN = 12;
export const FOCAL_MAX = 200;
export const LENS_PRESETS = [14, 24, 35, 50, 85, 135, 200] as const;
export const ROLL_MIN = -45;
export const ROLL_MAX = 45;

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  focalMm: number;
  rollDeg?: number;
}

export interface PrevizCamera {
  id: string;
  label: string;
  aspect: PrevizAspect;
  focalMm: number;
  rollDeg?: number;
  position: Vec3;
  target: Vec3;
  visible: boolean;
  poseA?: CameraPose;
  poseB?: CameraPose;
}

export interface PrevizSnap {
  id: string;
  label: string;
  cameraId: string;
  dataUrl: string;
  prompt: string;
  createdAt: number;
}

export interface PrevizScene {
  name: string;
  setPreset: SetPreset;
  lightPreset: LightPreset;
  exposure: number;
  actors: PrevizActor[];
  props: PrevizProp[];
  cameras: PrevizCamera[];
  snaps: PrevizSnap[];
}

export const ASPECT_OPTIONS: PrevizAspect[] = ["16:9", "9:16", "1:1", "2.39:1"];

export function aspectRatioValue(aspect: PrevizAspect): number {
  switch (aspect) {
    case "9:16": return 9 / 16;
    case "1:1": return 1;
    case "2.39:1": return 2.39;
    default: return 16 / 9;
  }
}

export function exportDimensions(aspect: PrevizAspect, longSide = 960): { w: number; h: number } {
  const r = aspectRatioValue(aspect);
  if (r >= 1) return { w: longSide, h: Math.max(2, Math.round(longSide / r / 2) * 2) };
  return { w: Math.max(2, Math.round(longSide * r / 2) * 2), h: longSide };
}

/**
 * Convert a 35mm full-frame focal length (mm) into vertical FOV degrees for Three.js PerspectiveCamera.
 * Full-frame sensor is 36mm × 24mm (ratio 1.5); adapt sensor height cleanly to aspect ratio.
 */
export function focalLengthToFov(focalMm: number, aspect: PrevizAspect = "16:9"): number {
  const mm = Math.max(FOCAL_MIN, Math.min(FOCAL_MAX, focalMm || 35));
  const r = aspectRatioValue(aspect);
  // Keep horizontal FOV faithful on wider ratios and vertical framing sensible on 9:16.
  const sensorHeight = r >= 1 ? 36 / r : 36;
  const fovRad = 2 * Math.atan(sensorHeight / (2 * mm));
  return Number(((fovRad * 180) / Math.PI).toFixed(2));
}

export function clampRoll(deg: number | undefined): number {
  if (!Number.isFinite(deg)) return 0;
  return Number(Math.max(ROLL_MIN, Math.min(ROLL_MAX, deg as number)).toFixed(1));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export function interpolatePose(a: CameraPose, b: CameraPose, t: number): CameraPose {
  const k = Math.max(0, Math.min(1, t));
  // Smoothstep easing gives natural cinema dolly acceleration/deceleration.
  const ease = k * k * (3 - 2 * k);
  const rollA = a.rollDeg ?? 0;
  const rollB = b.rollDeg ?? 0;
  const out: CameraPose = {
    position: lerpVec3(a.position, b.position, ease),
    target: lerpVec3(a.target, b.target, ease),
    focalMm: Number(lerp(a.focalMm, b.focalMm, ease).toFixed(1)),
  };
  if (rollA !== 0 || rollB !== 0) out.rollDeg = Number(lerp(rollA, rollB, ease).toFixed(1));
  return out;
}

let idCounter = 0;
export const previzId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++idCounter}`;

export const LIGHT_PRESETS: Record<LightPreset, { label: string; bg: string; fog: string; ambient: number; key: string; keyInt: number; rim: string; rimInt: number; fill: string; floor: string }> = {
  orbital: { label: "Orbital", bg: "#11162a", fog: "#11162a", ambient: 0.72, key: "#d8e4ff", keyInt: 2.2, rim: "#60a5fa", rimInt: 1.5, fill: "#818cf8", floor: "#1e2742" },
  studio: { label: "Studio", bg: "#1c2028", fog: "#1c2028", ambient: 0.85, key: "#ffffff", keyInt: 2.1, rim: "#cbd5e1", rimInt: 1.1, fill: "#94a3b8", floor: "#282e3a" },
  golden: { label: "Golden", bg: "#241918", fog: "#241918", ambient: 0.65, key: "#ffcf8c", keyInt: 2.5, rim: "#f97316", rimInt: 1.3, fill: "#fb7185", floor: "#2f2222" },
  neon: { label: "Neon", bg: "#0d0f1e", fog: "#0d0f1e", ambient: 0.45, key: "#38bdf8", keyInt: 2.0, rim: "#f472b6", rimInt: 2.2, fill: "#a855f7", floor: "#17182c" },
};

export function createStarterScene(preset: SetPreset = "orbital"): PrevizScene {
  if (preset === "studio") {
    return {
      name: "White-Box Studio",
      setPreset: "studio",
      lightPreset: "studio",
      exposure: 1,
      actors: [
        { id: "act-1", label: "Lead A", color: "#38bdf8", position: [-1.1, 0, 0], rotationY: 0.7, scale: 1, pose: "idle", visible: true },
        { id: "act-2", label: "Lead B", color: "#f472b6", position: [1.1, 0, 0], rotationY: -0.7, scale: 1, pose: "point", visible: true },
      ],
      props: [
        { id: "prop-1", label: "Backdrop wall", shape: "wall", color: "#334155", position: [0, 2, -4], rotationY: 0, scale: [10, 4, 0.3], visible: true },
      ],
      cameras: [
        { id: "cam-1", label: "Cam 1 Wide", aspect: "16:9", focalMm: 35, position: [0, 2.2, 6.5], target: [0, 1.1, 0], visible: true },
        { id: "cam-2", label: "Cam 2 Tight", aspect: "9:16", focalMm: 50, position: [1.8, 1.6, 3.2], target: [-0.6, 1.3, 0], visible: true },
      ],
      snaps: [],
    };
  }

  if (preset === "alley") {
    return {
      name: "Neon Alley (9:16)",
      setPreset: "alley",
      lightPreset: "neon",
      exposure: 1.05,
      actors: [
        { id: "act-1", label: "Detective", color: "#38bdf8", position: [0, 0, 0.8], rotationY: Math.PI, scale: 1, pose: "walk", visible: true },
        { id: "act-2", label: "Shadow", color: "#fb7185", position: [0.2, 0, -2.2], rotationY: 0, scale: 1, pose: "confront", visible: true },
      ],
      props: [
        { id: "prop-1", label: "Left Wall", shape: "wall", color: "#1e293b", position: [-2.6, 2.4, -1.5], rotationY: Math.PI / 2, scale: [10, 4.8, 0.4], visible: true, emissive: "#0ea5e9" },
        { id: "prop-2", label: "Right Wall", shape: "wall", color: "#1e293b", position: [2.6, 2.4, -1.5], rotationY: Math.PI / 2, scale: [10, 4.8, 0.4], visible: true, emissive: "#ec4899" },
        { id: "prop-3", label: "Crate", shape: "crate", color: "#475569", position: [-1.7, 0.4, -0.4], rotationY: 0.25, scale: [0.8, 0.8, 0.8], visible: true },
      ],
      cameras: [
        { id: "cam-1", label: "Cam 1 Hook (9:16)", aspect: "9:16", focalMm: 28, position: [0.2, 1.1, 4.6], target: [0, 1.2, -0.5], visible: true },
        { id: "cam-2", label: "Cam 2 Over shoulder", aspect: "9:16", focalMm: 50, position: [-0.8, 1.55, 1.9], target: [0.2, 1.35, -2.2], visible: true },
      ],
      snaps: [],
    };
  }

  if (preset === "tabletop") {
    return {
      name: "Product Tabletop",
      setPreset: "tabletop",
      lightPreset: "golden",
      exposure: 1,
      actors: [],
      props: [
        { id: "prop-1", label: "Plinth", shape: "table", color: "#334155", position: [0, 0.45, 0], rotationY: 0, scale: [2.6, 0.9, 1.8], visible: true },
        { id: "prop-2", label: "Hero Bottle", shape: "cylinder", color: "#f59e0b", position: [0, 1.35, 0], rotationY: 0, scale: [0.42, 0.9, 0.42], visible: true, emissive: "#fbbf24" },
        { id: "prop-3", label: "Accent Block", shape: "box", color: "#475569", position: [-0.7, 1.08, -0.35], rotationY: 0.4, scale: [0.45, 0.36, 0.45], visible: true },
      ],
      cameras: [
        { id: "cam-1", label: "Cam 1 Hero 3/4", aspect: "9:16", focalMm: 50, position: [1.6, 1.75, 2.7], target: [0, 1.2, 0], visible: true },
        { id: "cam-2", label: "Cam 2 Top-down", aspect: "1:1", focalMm: 35, position: [0, 4.2, 0.3], target: [0, 1.0, 0], visible: true },
      ],
      snaps: [],
    };
  }

  // Default: Orbital Station Airlock (inspired by 3D Director Desk layout)
  return {
    name: "Orbital Station",
    setPreset: "orbital",
    lightPreset: "orbital",
    exposure: 1,
    actors: [
      { id: "act-pilot", label: "Pilot", color: "#38bdf8", position: [-1.45, 0, 0.25], rotationY: 1.05, scale: 1, pose: "point", visible: true },
      { id: "act-cmd", label: "Commander", color: "#f59e0b", position: [0, 0, -0.9], rotationY: 0.05, scale: 1, pose: "walk", visible: true },
      { id: "act-eng", label: "Engineer", color: "#fb7185", position: [1.45, 0, 0.3], rotationY: -1.1, scale: 1, pose: "confront", visible: true },
    ],
    props: [
      { id: "prop-arch", label: "Airlock Gate", shape: "arch", color: "#1e293b", position: [0, 2.1, -3.5], rotationY: 0, scale: [5.4, 4.2, 0.8], visible: true, emissive: "#7dd3fc" },
      { id: "prop-c1", label: "Crate 01", shape: "crate", color: "#475569", position: [-2.8, 0.48, -0.6], rotationY: 0.12, scale: [0.95, 0.95, 0.95], visible: true },
      { id: "prop-c2", label: "Crate 02", shape: "crate", color: "#475569", position: [2.6, 0.42, -1.2], rotationY: -0.22, scale: [0.85, 0.85, 0.85], visible: true },
      { id: "prop-c3", label: "Crate 03", shape: "crate", color: "#64748b", position: [-1.1, 0.28, -2.0], rotationY: 0.35, scale: [0.55, 0.55, 0.55], visible: true },
      { id: "prop-c4", label: "Crate 04", shape: "crate", color: "#64748b", position: [1.8, 0.32, 1.3], rotationY: -0.18, scale: [0.64, 0.64, 0.64], visible: true },
    ],
    cameras: [
      { id: "cam-1", label: "Cam 1 Wide", aspect: "16:9", focalMm: 28, position: [0, 2.35, 6.4], target: [0, 1.15, -0.5], visible: true },
      { id: "cam-2", label: "Cam 2 Over shoulder", aspect: "16:9", focalMm: 35, position: [-2.25, 1.58, 1.45], target: [1.25, 1.28, 0.1], visible: true },
      {
        id: "cam-3",
        label: "Cam 3 Low angle",
        aspect: "16:9",
        focalMm: 28,
        position: [-0.81, 0.52, 2.9],
        target: [0.22, 1.2, -0.45],
        visible: true,
        poseA: { position: [-0.81, 0.52, 4.4], target: [0.22, 1.18, -0.45], focalMm: 28 },
        poseB: { position: [-0.35, 0.85, 2.1], target: [0.15, 1.25, -0.6], focalMm: 35 },
      },
      { id: "cam-4", label: "Cam 4 Close-up", aspect: "9:16", focalMm: 50, position: [0.25, 1.55, 1.4], target: [0, 1.45, -0.9], visible: true },
    ],
    snaps: [],
  };
}

const ACTOR_COLORS = ["#38bdf8", "#fb7185", "#f59e0b", "#34d399", "#a78bfa", "#f97316"];
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, solo: 1, couple: 2, trio: 3 };

/** Instant $0 deterministic blockout builder turning a natural-language shot description into a 3D scene. */
export function buildSceneFromPrompt(prompt: string, current?: PrevizScene): PrevizScene {
  const lower = prompt.toLowerCase();
  const preset: SetPreset =
    /(airlock|orbital|station|spaceship|sci-?fi|cockpit)/.test(lower) ? "orbital"
      : /(alley|street|rain|cyberpunk|neon|rooftop)/.test(lower) ? "alley"
        : /(bottle|product|table|commercial|tvc|ad\b|can\b)/.test(lower) ? "tabletop"
          : current?.setPreset ?? "studio";

  const base = createStarterScene(preset);

  // Parse actor count if mentioned.
  const digitMatch = lower.match(/\b([1-6])\s+(?:people|persons?|actors?|characters?|detectives?|pilots?|friends?)\b/);
  const wordMatch = lower.match(/\b(one|two|three|four|five|six|solo|couple|trio)\b/);
  const wantedActors = digitMatch
    ? Number(digitMatch[1])
    : wordMatch
      ? WORD_NUM[wordMatch[1]]
      : base.actors.length;

  if (wantedActors > 0 && preset !== "tabletop") {
    const names = ["Pilot", "Commander", "Engineer", "Lead 4", "Lead 5", "Lead 6"];
    const spread = Math.max(1.2, Math.min(2.2, 0.9 * wantedActors));
    base.actors = Array.from({ length: wantedActors }, (_, i) => {
      const t = wantedActors === 1 ? 0 : i / (wantedActors - 1) - 0.5;
      const x = Number((t * spread * 2).toFixed(2));
      const z = Number((Math.abs(t) * 0.7 - 0.35).toFixed(2));
      return {
        id: previzId("act"),
        label: names[i] ?? `Actor ${i + 1}`,
        color: ACTOR_COLORS[i % ACTOR_COLORS.length],
        position: [x, 0, z],
        rotationY: Number((-Math.atan2(x, -z - 0.5) * 0.45).toFixed(2)),
        scale: 1,
        pose: i === 0 ? "point" : i % 2 === 1 ? "walk" : "confront",
        visible: true,
      };
    });
  }

  // Parse camera framing & aspect.
  const aspect: PrevizAspect = /9:16|vertical|tiktok|reel/.test(lower)
    ? "9:16"
    : /2\.39|anamorphic|cinemascope/.test(lower)
      ? "2.39:1"
      : /1:1|square/.test(lower)
        ? "1:1"
        : "16:9";

  const isLow = /low[\s-]?angle|worm/.test(lower);
  const isHigh = /high[\s-]?angle|overhead|top[\s-]?down|bird/.test(lower);
  const isClose = /close[\s-]?up|tight/.test(lower);
  const focalMm = isClose ? 50 : /wide/.test(lower) ? 24 : 35;

  const startPos: Vec3 = isHigh ? [0.4, 3.8, 3.6] : isLow ? [-0.6, 0.55, 5.2] : [0, 1.9, 6.2];
  const endPos: Vec3 = /push[\s-]?in|dolly[\s-]?in|zoom[\s-]?in/.test(lower)
    ? [startPos[0] * 0.4, isLow ? 0.85 : isHigh ? 2.4 : 1.55, isClose ? 1.8 : 2.6]
    : /pull[\s-]?back|dolly[\s-]?out/.test(lower)
      ? [startPos[0], startPos[1] + 0.5, 8.2]
      : /orbit|arc|circle/.test(lower)
        ? [3.4, startPos[1], 3.4]
        : [startPos[0], startPos[1], startPos[2] - 1.2];

  const mainCam: PrevizCamera = {
    id: previzId("cam"),
    label: isLow ? "Cam Low angle" : isHigh ? "Cam High angle" : isClose ? "Cam Close-up" : "Cam Wide",
    aspect,
    focalMm,
    position: startPos,
    target: [0, 1.2, -0.35],
    visible: true,
    poseA: { position: startPos, target: [0, 1.2, -0.35], focalMm },
    poseB: { position: endPos, target: [0, 1.25, -0.35], focalMm: isClose ? 65 : focalMm },
  };
  base.cameras = [mainCam, ...base.cameras.slice(0, 2)];
  base.name = prompt.trim().slice(0, 32) || base.name;
  return base;
}

/** Generate a grounded, camera-blocking prompt describing what `cam` sees in `scene`. */
export function describeCameraShot(scene: PrevizScene, cam: PrevizCamera): string {
  const visibleActors = scene.actors.filter((a) => a.visible);
  const angle = cam.position[1] < 0.9 ? "Low-angle" : cam.position[1] > 2.8 ? "High-angle" : "Eye-level";
  const dist = Math.hypot(cam.position[0] - cam.target[0], cam.position[2] - cam.target[2]);
  const shot = dist < 2.2 ? "close-up" : dist < 4.5 ? "medium shot" : "wide shot";
  const castDesc = visibleActors.length
    ? visibleActors
        .sort((a, b) => a.position[0] - b.position[0])
        .map((a, i, arr) => {
          const side = arr.length === 1 ? "center" : i === 0 ? "left" : i === arr.length - 1 ? "right" : "center";
          return `${a.label} (${side}, ${a.pose})`;
        })
        .join(", ")
    : "empty staging set";
  const move = cam.poseA && cam.poseB ? ` Camera move: ${describeCameraMove(cam)}.` : "";
  const roll = clampRoll(cam.rollDeg);
  const dutch = Math.abs(roll) >= 3 ? ` Dutch angle ${roll > 0 ? "+" : ""}${roll}°.` : "";
  return `${angle} ${cam.focalMm}mm ${shot} (${cam.aspect}), ${scene.name} set with ${LIGHT_PRESETS[scene.lightPreset].label.toLowerCase()} lighting.${dutch} Blocking: ${castDesc}.${move}`;
}

export function describeCameraMove(cam: PrevizCamera): string {
  if (!cam.poseA || !cam.poseB) return "static locked-off camera";
  const dz = cam.poseB.position[2] - cam.poseA.position[2];
  const dx = cam.poseB.position[0] - cam.poseA.position[0];
  const dy = cam.poseB.position[1] - cam.poseA.position[1];
  const droll = (cam.poseB.rollDeg ?? 0) - (cam.poseA.rollDeg ?? 0);
  const parts: string[] = [];
  if (dz < -0.5) parts.push("smooth dolly push-in");
  else if (dz > 0.5) parts.push("smooth pull-back");
  if (dx > 0.6) parts.push("arc/truck right");
  else if (dx < -0.6) parts.push("arc/truck left");
  if (dy > 0.4) parts.push("crane up");
  else if (dy < -0.4) parts.push("crane down");
  if (cam.poseB.focalMm > cam.poseA.focalMm + 4) parts.push("subtle lens zoom-in");
  else if (cam.poseB.focalMm < cam.poseA.focalMm - 4) parts.push("subtle lens zoom-out");
  if (Math.abs(droll) >= 3) parts.push(droll > 0 ? "clockwise Dutch roll" : "counter-clockwise Dutch roll");
  return parts.length ? parts.join(", ") : "subtle handheld drift";
}
