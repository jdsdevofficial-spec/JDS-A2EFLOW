export type Vec3 = [number, number, number];
export type PrevizAspect = "16:9" | "9:16" | "1:1" | "2.39:1";
export type ActorSpecies = "human" | "dog" | "cat" | "horse" | "bird" | "bear" | "dragon";
export type ActorPose = "idle" | "walk" | "point" | "sit" | "confront" | "fly";
export type PropShape =
  | "box" | "crate" | "cylinder" | "wall" | "arch" | "table" | "pillar" | "stairs"
  | "tree" | "pine" | "palm" | "bush" | "rock" | "flower"
  | "car" | "truck" | "bus"
  | "house" | "building" | "bridge" | "fence"
  | "bench" | "sign"
  | "lamp" | "neon" | "bulb";
export type LightPreset = "orbital" | "studio" | "golden" | "neon";
export type SetPreset = "orbital" | "studio" | "alley" | "tabletop";

export const ACTOR_SCALE_MIN = 0.2;
export const ACTOR_SCALE_MAX = 4.0;

export const SPECIES_OPTIONS: ActorSpecies[] = ["human", "dog", "cat", "horse", "bird", "bear", "dragon"];
export const SPECIES_META: Record<ActorSpecies, { label: string; badgeY: number; defaultColor: string; poses: ActorPose[] }> = {
  human: { label: "Human", badgeY: 2.02, defaultColor: "#38bdf8", poses: ["idle", "walk", "point", "confront", "sit"] },
  dog: { label: "Dog", badgeY: 1.05, defaultColor: "#f59e0b", poses: ["idle", "walk", "sit", "confront"] },
  cat: { label: "Cat", badgeY: 0.78, defaultColor: "#fb7185", poses: ["idle", "walk", "sit", "confront"] },
  horse: { label: "Horse", badgeY: 2.08, defaultColor: "#d97706", poses: ["idle", "walk", "confront", "sit"] },
  bird: { label: "Bird", badgeY: 1.55, defaultColor: "#34d399", poses: ["idle", "fly", "walk"] },
  bear: { label: "Bear", badgeY: 1.65, defaultColor: "#92400e", poses: ["idle", "walk", "sit", "confront"] },
  dragon: { label: "Dragon", badgeY: 2.55, defaultColor: "#a78bfa", poses: ["idle", "fly", "walk", "confront"] },
};

/** Normalize legacy scalar `scale` or non-uniform `[sx, sy, sz]` tuple cleanly. */
export function actorScaleVec(scale: number | Vec3 | undefined): Vec3 {
  if (Array.isArray(scale)) {
    return [
      Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, Number(scale[0]) || 1)),
      Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, Number(scale[1]) || 1)),
      Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, Number(scale[2]) || 1)),
    ];
  }
  const v = Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, Number(scale) || 1));
  return [v, v, v];
}

export interface PrevizActor {
  id: string;
  label: string;
  species?: ActorSpecies;
  color: string;
  position: Vec3;
  rotationY: number;
  scale: number | Vec3;
  pose: ActorPose;
  visible: boolean;
}

/** Practical light source attached to a prop (rendered as a THREE.PointLight in the viewport). */
export interface PropLight {
  color: string;
  /** 0–12, physical decay (candela-ish). 0 disables the light. */
  intensity: number;
  /** Reach in meters (2–40). */
  distance: number;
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
  /** Emitted light source; any prop shape may carry one, fixtures (lamp/neon/bulb) default it on. */
  light?: PropLight;
}

export const PROP_LIGHT_COLORS = ["#fde68a", "#fff7ed", "#93c5fd", "#67e8f9", "#f472b6", "#86efac", "#fca5a5", "#c4b5fd"] as const;
export const DEFAULT_PROP_LIGHT: PropLight = { color: "#fde68a", intensity: 5, distance: 14 };

/** Shapes that are themselves lighting fixtures (they render a glowing emitter). */
export function isLightShape(shape: PropShape): boolean {
  return shape === "lamp" || shape === "neon" || shape === "bulb";
}

export type PropGalleryCategory = "basic" | "nature" | "vehicles" | "buildings" | "street" | "lights";

export interface PropGalleryItem {
  shape: PropShape;
  label: string;
  category: PropGalleryCategory;
  color: string;
  /** Default footprint in meters; the prop is staged standing on the floor. */
  scale: Vec3;
  hint: string;
}

export const PROP_GALLERY_CATEGORIES: { id: PropGalleryCategory; label: string }[] = [
  { id: "basic", label: "Basics" },
  { id: "nature", label: "Nature" },
  { id: "vehicles", label: "Vehicles" },
  { id: "buildings", label: "Buildings" },
  { id: "street", label: "Street" },
  { id: "lights", label: "Lights" },
];

/** Extensive curated prop gallery — every shape builds procedurally in the viewport. */
export const PROP_GALLERY: PropGalleryItem[] = [
  // Basics
  { shape: "box", label: "Box", category: "basic", color: "#64748b", scale: [1, 1, 1], hint: "Generic block" },
  { shape: "crate", label: "Crate", category: "basic", color: "#475569", scale: [0.9, 0.9, 0.9], hint: "Shipping crate, edge frame" },
  { shape: "cylinder", label: "Cylinder", category: "basic", color: "#94a3b8", scale: [0.8, 1.2, 0.8], hint: "Plain column drum" },
  { shape: "wall", label: "Wall", category: "basic", color: "#334155", scale: [6, 3, 0.3], hint: "Flat wall panel" },
  { shape: "arch", label: "Arch Gate", category: "basic", color: "#1e293b", scale: [3, 3, 0.6], hint: "Framed archway" },
  { shape: "table", label: "Table", category: "basic", color: "#475569", scale: [1.8, 0.9, 1], hint: "Table / plinth" },
  { shape: "pillar", label: "Pillar", category: "basic", color: "#cbd5e1", scale: [0.6, 3.2, 0.6], hint: "Classical column" },
  { shape: "stairs", label: "Stairs", category: "basic", color: "#64748b", scale: [2.4, 1.2, 1.6], hint: "Four-step staircase" },
  // Nature
  { shape: "tree", label: "Tree", category: "nature", color: "#22c55e", scale: [1.6, 3.2, 1.6], hint: "Leafy deciduous tree" },
  { shape: "pine", label: "Pine", category: "nature", color: "#16a34a", scale: [1.4, 3.6, 1.4], hint: "Conifer with stacked cones" },
  { shape: "palm", label: "Palm", category: "nature", color: "#4ade80", scale: [2.2, 3.4, 2.2], hint: "Palm tree with fronds" },
  { shape: "bush", label: "Bush", category: "nature", color: "#4d7c0f", scale: [1.1, 0.8, 1.1], hint: "Rounded shrub clump" },
  { shape: "rock", label: "Rock", category: "nature", color: "#94a3b8", scale: [1.2, 0.9, 1.4], hint: "Angular boulder" },
  { shape: "flower", label: "Flowers", category: "nature", color: "#f472b6", scale: [0.5, 0.7, 0.5], hint: "Small flower clump" },
  // Vehicles
  { shape: "car", label: "Car", category: "vehicles", color: "#ef4444", scale: [4.2, 1.4, 1.8], hint: "Sedan with cabin & wheels" },
  { shape: "truck", label: "Truck", category: "vehicles", color: "#3b82f6", scale: [5.5, 2.4, 2.2], hint: "Box truck, six wheels" },
  { shape: "bus", label: "Bus", category: "vehicles", color: "#f59e0b", scale: [8, 2.6, 2.4], hint: "City bus with window strip" },
  // Buildings
  { shape: "house", label: "House", category: "buildings", color: "#f8fafc", scale: [4.5, 3.2, 4], hint: "Roof, door, windows, chimney" },
  { shape: "building", label: "Building", category: "buildings", color: "#64748b", scale: [4, 9, 4], hint: "Office block, lit windows" },
  { shape: "bridge", label: "Bridge", category: "buildings", color: "#94a3b8", scale: [8, 3, 2.4], hint: "Beam bridge, towers & cables" },
  { shape: "fence", label: "Fence", category: "buildings", color: "#a16207", scale: [4, 1.2, 0.2], hint: "Picket fence run" },
  // Street
  { shape: "bench", label: "Bench", category: "street", color: "#a16207", scale: [1.8, 1, 0.7], hint: "Park bench with backrest" },
  { shape: "sign", label: "Sign", category: "street", color: "#cbd5e1", scale: [0.9, 2.6, 0.2], hint: "Street sign on a pole" },
  // Lights
  { shape: "lamp", label: "Lamp", category: "lights", color: "#fde68a", scale: [0.7, 1.7, 0.7], hint: "Standing practical light" },
  { shape: "neon", label: "Neon Tube", category: "lights", color: "#f472b6", scale: [1.6, 0.2, 0.2], hint: "Glowing neon strip" },
  { shape: "bulb", label: "Bulb", category: "lights", color: "#fff7ed", scale: [0.5, 0.9, 0.5], hint: "Hanging light bulb" },
];

/** Build a gallery prop staged on the floor in a loose ring around set center. */
export function createGalleryProp(item: PropGalleryItem, index = 0): PrevizProp {
  const angle = (index % 8) * (Math.PI / 4) + 0.4;
  const radius = 2.6 + (index % 3) * 0.9;
  const prop: PrevizProp = {
    id: previzId("prop"),
    label: item.label,
    shape: item.shape,
    color: item.color,
    position: [
      Number((Math.sin(angle) * radius).toFixed(2)),
      Number((item.scale[1] / 2).toFixed(2)),
      Number((Math.cos(angle) * radius - 0.6).toFixed(2)),
    ],
    rotationY: Number((-angle * 0.6).toFixed(2)),
    scale: [...item.scale],
    visible: true,
  };
  if (isLightShape(item.shape)) {
    prop.emissive = item.color;
    prop.light = { ...DEFAULT_PROP_LIGHT, color: item.color };
  }
  return prop;
}

export const FOCAL_MIN = 12;
export const FOCAL_MAX = 200;
export const LENS_PRESETS = [14, 24, 35, 50, 85, 135, 200] as const;
export const ROLL_MIN = -45;
export const ROLL_MAX = 45;

export type CameraMoveCategory = "all" | "classic" | "arc" | "action" | "story" | "expressive" | "product";
export type CameraMovePath =
  | "linear"
  | "orbit180"
  | "orbit360"
  | "shortArc"
  | "arcRise"
  | "overheadRise"
  | "heroLowArc"
  | "handheld"
  | "whipPan"
  | "whipTilt"
  | "barrelRoll"
  | "droneDive"
  | "spiralDown"
  | "bulletTime";

export interface CameraPose {
  position: Vec3;
  target: Vec3;
  focalMm: number;
  rollDeg?: number;
}

export interface CameraMoveTemplate {
  id: string;
  code: string;
  label: string;
  category: Exclude<CameraMoveCategory, "all">;
  path: CameraMovePath;
  durationSec: number;
  summary: string;
  promptHint: string;
  buildPoses: (cam: PrevizCamera, center: Vec3) => { poseA: CameraPose; poseB: CameraPose; rollDeg?: number };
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
  moveTemplateId?: string;
  movePath?: CameraMovePath;
  moveDurationSec?: number;
}

export interface PrevizSnap {
  id: string;
  label: string;
  cameraId: string;
  dataUrl: string;
  prompt: string;
  durationSec?: number;
  createdAt: number;
}

export interface PrevizScene {
  name: string;
  setPreset: SetPreset;
  lightPreset: LightPreset;
  exposure: number;
  pillMode?: boolean;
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
        species: "human" as ActorSpecies,
        color: ACTOR_COLORS[i % ACTOR_COLORS.length],
        position: [x, 0, z],
        rotationY: Number((-Math.atan2(x, -z - 0.5) * 0.45).toFixed(2)),
        scale: 1,
        pose: i === 0 ? "point" : i % 2 === 1 ? "walk" : "confront",
        visible: true,
      };
    });
  }

  // Also detect and spawn any animals explicitly mentioned in the shot prompt.
  const animalMatchers: [RegExp, ActorSpecies, string][] = [
    [/\b(dog|puppy|wolf|hound)\b/, "dog", "Dog"],
    [/\b(cat|kitten|lion|tiger|panther)\b/, "cat", "Cat"],
    [/\b(horse|stallion|pony|mare)\b/, "horse", "Horse"],
    [/\b(bird|eagle|crow|hawk|raven|owl)\b/, "bird", "Bird"],
    [/\b(bear|grizzly)\b/, "bear", "Bear"],
    [/\b(dragon|dino|dinosaur|wyvern)\b/, "dragon", "Dragon"],
  ];
  const matchedAnimals = animalMatchers.filter(([re]) => re.test(lower));
  if (matchedAnimals.length > 0) {
    // Keep people if mentioned, otherwise spawn just the requested animals cleanly centered.
    const hasHumanWord = /\b(people|persons?|actors?|pilot|detective|woman|man|girl|boy|child|human|soldier|commander|engineer)\b/.test(lower);
    const keepHumans = hasHumanWord || !!digitMatch ? base.actors : [];
    const animals: PrevizActor[] = matchedAnimals.map(([, species, label], idx) => ({
      id: previzId("act"),
      label,
      species,
      color: SPECIES_META[species].defaultColor,
      position: [Number(((idx - (matchedAnimals.length - 1) / 2) * 1.9 + (keepHumans.length ? 1.4 : 0)).toFixed(2)), species === "bird" ? 1.1 : 0, 0.4],
      rotationY: 0.2,
      scale: 1,
      pose: species === "bird" || species === "dragon" ? "fly" : "walk",
      visible: true,
    }));
    base.actors = [...keepHumans, ...animals];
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
  // Spawn a practical light-source prop when the prompt names one (lamp / neon / bulb fixtures).
  const lightMatchers: [RegExp, PropShape, string, string][] = [
    [/neon/, "neon", "Neon Tube", "#f472b6"],
    [/\b(street ?lamp|lamp|lantern|flashlight|torch)\b/, "lamp", "Practical Lamp", "#fde68a"],
    [/\b(candle|bulb|chandelier)\b/, "bulb", "Hanging Bulb", "#fff7ed"],
  ];
  const matchedLight = lightMatchers.find(([re]) => re.test(lower));
  if (matchedLight) {
    const [, shape, label, color] = matchedLight;
    const scale: Vec3 = shape === "neon" ? [1.6, 0.2, 0.2] : shape === "lamp" ? [0.7, 1.7, 0.7] : [0.5, 0.9, 0.5];
    base.props = [
      ...base.props,
      {
        id: previzId("prop"),
        label,
        shape,
        color,
        position: shape === "lamp" ? [2.4, scale[1] / 2, -1.4] : [2.4, 2.1, -1.6],
        rotationY: -0.5,
        scale,
        visible: true,
        emissive: color,
        light: { color, intensity: shape === "neon" ? 6 : DEFAULT_PROP_LIGHT.intensity, distance: shape === "neon" ? 16 : DEFAULT_PROP_LIGHT.distance },
      },
    ];
  }

  // Spawn gallery props for scenery nouns named in the prompt (up to 3).
  const galleryMatchers: [RegExp, PropShape][] = [
    [/\b(trees?|oaks?|forest|woods)\b/, "tree"],
    [/\b(pines?|conifers?|spruce)\b/, "pine"],
    [/\b(palms?)\b/, "palm"],
    [/\b(cars?|sedans?|vehicles?)\b/, "car"],
    [/\b(trucks?|lorries)\b/, "truck"],
    [/\b(buses)\b/, "bus"],
    [/\b(houses?|cottages?|cabins?)\b/, "house"],
    [/\b(buildings?|skyscrapers?)\b/, "building"],
    [/\b(bridges?)\b/, "bridge"],
    [/\b(fences?)\b/, "fence"],
    [/\b(boulders?|rocks?)\b/, "rock"],
    [/\b(bushes|shrubs?)\b/, "bush"],
    [/\b(benches)\b/, "bench"],
    [/\b(stairs|staircase)\b/, "stairs"],
    [/\b(columns?|pillars?)\b/, "pillar"],
  ];
  const matchedGallery = galleryMatchers.filter(([re]) => re.test(lower)).slice(0, 3);
  matchedGallery.forEach(([, shape], i) => {
    const item = PROP_GALLERY.find((g) => g.shape === shape);
    if (item) base.props = [...base.props, createGalleryProp(item, base.props.length + i)];
  });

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
  const tpl = cam.moveTemplateId ? CAMERA_MOVE_TEMPLATES.find((m) => m.id === cam.moveTemplateId) : undefined;
  if (tpl) return `${tpl.label} — ${tpl.promptHint}`;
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

export const CAMERA_MOVE_CATEGORIES: { id: CameraMoveCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "classic", label: "Classic" },
  { id: "arc", label: "Arc / Orbit" },
  { id: "action", label: "Action / FPV" },
  { id: "story", label: "Story" },
  { id: "expressive", label: "Angles" },
  { id: "product", label: "Product" },
];

const r2 = (n: number) => Number(n.toFixed(2));
const v3 = (x: number, y: number, z: number): Vec3 => [r2(x), r2(y), r2(z)];
const baseAngleDist = (cam: PrevizCamera, c: Vec3) => {
  const dx = cam.position[0] - c[0];
  const dz = cam.position[2] - c[2];
  const dist = Math.max(2.2, Math.min(8.5, Math.hypot(dx, dz) || 4.8));
  const ang = Math.atan2(dx, dz);
  return { dist, ang };
};
const polar = (c: Vec3, ang: number, dist: number, y: number): Vec3 => v3(c[0] + Math.sin(ang) * dist, Math.max(0.22, y), c[2] + Math.cos(ang) * dist);
const clampMm = (mm: number) => Math.max(FOCAL_MIN, Math.min(FOCAL_MAX, Math.round(mm)));

/**
 * Curated filmmaking camera movement library modeled on the taxonomy in
 * sirioberati/ai-filmmaking-camera-control-seedance-2-5 (137 moves & shots).
 */
export const CAMERA_MOVE_TEMPLATES: CameraMoveTemplate[] = [
  // Classic dolly & zoom
  {
    id: "CAM01-LockedOff", code: "CAM01", label: "Locked-Off", category: "classic", path: "linear", durationSec: 2.5,
    summary: "Static tripod observation — world moves inside the frame.",
    promptHint: "locked-off static tripod camera, zero camera drift, crisp composition",
    buildPoses: (cam, c) => ({ poseA: { position: [...cam.position], target: [...c], focalMm: cam.focalMm, rollDeg: 0 }, poseB: { position: [...cam.position], target: [...c], focalMm: cam.focalMm, rollDeg: 0 }, rollDeg: 0 }),
  },
  {
    id: "CAM03-PushIn", code: "CAM03", label: "Push In", category: "classic", path: "linear", durationSec: 2.4,
    summary: "Smooth forward dolly into the subject's reaction.",
    promptHint: "smooth cinematic dolly push-in toward the subject, easing to a settle",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist, Math.max(1.25, cam.position[1])), target: [...c], focalMm: clampMm(cam.focalMm), rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(1.5, dist * 0.44), Math.max(1.2, c[1] + 0.15)), target: [...c], focalMm: clampMm(cam.focalMm + 8), rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM04-PullOutReveal", code: "CAM04", label: "Pull Out (Reveal)", category: "classic", path: "linear", durationSec: 2.6,
    summary: "Pull back from tight framing to reveal the full set.",
    promptHint: "smooth dolly pull-out revealing the surrounding environment and scale",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.max(1.6, dist * 0.48), c[1] + 0.15), target: [...c], focalMm: clampMm(Math.max(35, cam.focalMm)), rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.min(9.5, dist * 1.45), Math.max(2.1, cam.position[1] + 0.7)), target: [...c], focalMm: 24, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM05-DollyZoom", code: "CAM05", label: "Dolly Zoom (Vertigo)", category: "classic", path: "linear", durationSec: 2.6,
    summary: "Dolly back while zooming in — background warps around subject.",
    promptHint: "Hitchcock dolly zoom (vertigo effect), background compresses dramatically while subject holds size",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.max(1.9, dist * 0.55), c[1] + 0.18), target: [...c], focalMm: 24, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.min(10, dist * 1.55), c[1] + 0.22), target: [...c], focalMm: 85, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM40-ReverseDollyZoom", code: "CAM40", label: "Reverse Dolly Zoom", category: "classic", path: "linear", durationSec: 2.6,
    summary: "Dolly forward while widening lens — world opens up behind.",
    promptHint: "reverse dolly zoom, camera pushes forward as lens widens to expand the background",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.min(9.5, dist * 1.5), c[1] + 0.22), target: [...c], focalMm: 85, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(1.85, dist * 0.52), c[1] + 0.18), target: [...c], focalMm: 24, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM38-PushToCloseUp", code: "CAM38", label: "Push to Close-Up", category: "classic", path: "linear", durationSec: 2.4,
    summary: "Glide from medium framing right up to an intimate face shot.",
    promptHint: "slow relentless push-in ending in a tight emotional close-up",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      const face = v3(c[0], c[1] + 0.25, c[2]);
      return {
        poseA: { position: polar(c, ang, Math.max(3.6, dist), face[1] + 0.05), target: [...c], focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, 1.45, face[1]), target: face, focalMm: 85, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM17-SlowZoomIn", code: "CAM17", label: "Slow Zoom In", category: "classic", path: "linear", durationSec: 2.8,
    summary: "Camera stays locked while optical focal length tightens.",
    promptHint: "slow creeping optical zoom-in from a locked tripod position, rising tension",
    buildPoses: (cam, c) => ({
      poseA: { position: [...cam.position], target: [...c], focalMm: 28, rollDeg: 0 },
      poseB: { position: [...cam.position], target: [...c], focalMm: 85, rollDeg: 0 },
      rollDeg: 0,
    }),
  },
  {
    id: "CAM18-SlowZoomOut", code: "CAM18", label: "Slow Zoom Out", category: "classic", path: "linear", durationSec: 2.8,
    summary: "Locked tripod optical zoom-out revealing context.",
    promptHint: "slow steady optical zoom-out widening to show the full space",
    buildPoses: (cam, c) => ({
      poseA: { position: [...cam.position], target: [...c], focalMm: 85, rollDeg: 0 },
      poseB: { position: [...cam.position], target: [...c], focalMm: 24, rollDeg: 0 },
      rollDeg: 0,
    }),
  },
  {
    id: "CAM22-PedestalUp", code: "CAM22", label: "Pedestal Up", category: "classic", path: "linear", durationSec: 2.4,
    summary: "Straight vertical lift keeping the subject centered.",
    promptHint: "smooth vertical pedestal-up rising steadily from low waist height above eye level",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist, 0.75), target: v3(c[0], c[1] - 0.1, c[2]), focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, dist, 2.85), target: v3(c[0], c[1] + 0.1, c[2]), focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM23-PedestalDown", code: "CAM23", label: "Pedestal Down", category: "classic", path: "linear", durationSec: 2.4,
    summary: "Gentle vertical drop settling beneath subject's gaze.",
    promptHint: "smooth vertical pedestal-down lowering from overhead height to low eye-level",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist, 2.95), target: [...c], focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, dist, 0.65), target: v3(c[0], c[1] + 0.1, c[2]), focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },

  // Arcs, Orbits & Cranes
  {
    id: "CAM24-ShortArc", code: "CAM24", label: "Short Arc (45°)", category: "arc", path: "shortArc", durationSec: 2.4,
    summary: "Subtle curved swing shifting parallax behind the subject.",
    promptHint: "smooth curved 45-degree arc around the subject revealing background parallax",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang - Math.PI / 8, dist, Math.max(1.3, cam.position[1])), target: [...c], focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang + Math.PI / 8, dist, Math.max(1.3, cam.position[1])), target: [...c], focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM06-Orbit", code: "CAM06", label: "Orbit 180°", category: "arc", path: "orbit180", durationSec: 2.8,
    summary: "Half-circle sweep around the subject with constant radius.",
    promptHint: "cinematic 180-degree orbital camera sweep circling smoothly around the subject",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang - Math.PI / 2, dist, Math.max(1.4, cam.position[1])), target: [...c], focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang + Math.PI / 2, dist, Math.max(1.4, cam.position[1])), target: [...c], focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM48-OrbitWalk", code: "CAM48", label: "Orbit 360°", category: "arc", path: "orbit360", durationSec: 3.4,
    summary: "Full 360-degree revolution around the scene center.",
    promptHint: "continuous full 360-degree orbital camera circling smoothly around the central subject",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      const y = Math.max(1.5, cam.position[1]);
      return {
        poseA: { position: polar(c, ang, dist, y), target: [...c], focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, dist, y), target: [...c], focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM25-ArcAndRise", code: "CAM25", label: "Arc & Rise", category: "arc", path: "arcRise", durationSec: 2.8,
    summary: "Circle smoothly while ascending into a hero vista.",
    promptHint: "sweeping 110-degree arc rising simultaneously into an elevated wide reveal",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang - 0.55, dist * 0.85, 0.95), target: [...c], focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang + 1.35, dist * 1.25, 3.6), target: v3(c[0], c[1] - 0.1, c[2]), focalMm: 28, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM07-CraneUp", code: "CAM07", label: "Crane Up", category: "arc", path: "linear", durationSec: 2.8,
    summary: "Rise above the action and tilt down into the world.",
    promptHint: "sweeping crane-up lifting high above the subject while pulling gently back",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist * 0.82, 1.05), target: [...c], focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, dist * 1.28, 4.9), target: v3(c[0], c[1] - 0.25, c[2]), focalMm: 24, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM08-CraneDown", code: "CAM08", label: "Crane Down (Arrival)", category: "arc", path: "linear", durationSec: 2.8,
    summary: "Descend from high above to arrive face-to-face.",
    promptHint: "graceful crane-down descending from high establishing view down to eye level",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist * 1.28, 4.9), target: v3(c[0], c[1] - 0.15, c[2]), focalMm: 24, rollDeg: 0 },
        poseB: { position: polar(c, ang, dist * 0.78, 1.35), target: v3(c[0], c[1] + 0.12, c[2]), focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM31-OverheadRise", code: "CAM31", label: "Overhead Rise", category: "arc", path: "overheadRise", durationSec: 2.8,
    summary: "Pull up directly above the scene into top-down god's eye.",
    promptHint: "camera lifts smoothly straight above the subject finishing in a top-down bird's-eye view",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist * 0.9, 1.7), target: [...c], focalMm: 35, rollDeg: 0 },
        poseB: { position: v3(c[0] + 0.1, 6.2, c[2] + 0.35), target: v3(c[0], 0.2, c[2]), focalMm: 28, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM41-DroneOrbitHigh", code: "CAM41", label: "Drone Orbit High", category: "arc", path: "orbit180", durationSec: 3.2,
    summary: "Elevated aerial semicircle surveying the entire set.",
    promptHint: "high-altitude aerial drone orbit sweeping widely around the scene",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang - Math.PI / 2, Math.max(5.5, dist * 1.25), 4.6), target: [...c], focalMm: 24, rollDeg: 0 },
        poseB: { position: polar(c, ang + Math.PI / 2, Math.max(5.5, dist * 1.25), 4.6), target: [...c], focalMm: 24, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },

  // Action, Drone & Energy
  {
    id: "ACT01-BulletTimeOrbit", code: "ACT01", label: "Bullet-Time Orbit", category: "action", path: "bulletTime", durationSec: 3.0,
    summary: "Low-slung dramatic fast orbit like frozen Matrix time.",
    promptHint: "dramatic bullet-time low orbit racing around frozen subjects, subtle Dutch tilt",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang - 1.2, Math.max(2.6, dist * 0.72), 0.75), target: v3(c[0], c[1] + 0.08, c[2]), focalMm: 24, rollDeg: -6 },
        poseB: { position: polar(c, ang + 2.0, Math.max(2.6, dist * 0.72), 1.45), target: v3(c[0], c[1] + 0.08, c[2]), focalMm: 35, rollDeg: 6 },
        rollDeg: -6,
      };
    },
  },
  {
    id: "ACT06-HeroLowArc", code: "ACT06", label: "Hero Low Arc", category: "action", path: "heroLowArc", durationSec: 2.6,
    summary: "Low upward angle sweeping round to make actors tower.",
    promptHint: "heroic low-angle curved arc sweeping close past the subject looking up",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang - 0.75, Math.max(2.3, dist * 0.65), 0.48), target: v3(c[0], c[1] + 0.25, c[2]), focalMm: 24, rollDeg: 0 },
        poseB: { position: polar(c, ang + 0.75, Math.max(2.1, dist * 0.6), 0.65), target: v3(c[0], c[1] + 0.3, c[2]), focalMm: 28, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "ACT03-CrashZoomFight", code: "ACT03", label: "Crash Zoom", category: "action", path: "whipPan", durationSec: 1.8,
    summary: "Explosive snap zoom slamming into the impact focal point.",
    promptHint: "explosive rapid crash zoom slamming suddenly onto the subject on impact",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.max(4.6, dist), cam.position[1]), target: [...c], focalMm: 24, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(2.1, dist * 0.55), c[1] + 0.12), target: [...c], focalMm: 110, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM16-FPV", code: "CAM16", label: "FPV Drone Dive", category: "action", path: "droneDive", durationSec: 2.6,
    summary: "Banked high-speed dive curving into a tight pass.",
    promptHint: "fast banked FPV drone swooping down from above and leveling sharply near the subject",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang - 0.5, Math.max(5.8, dist * 1.35), 4.8), target: [...c], focalMm: 16, rollDeg: -16 },
        poseB: { position: polar(c, ang + 0.35, 1.9, 1.15), target: v3(c[0], c[1] + 0.12, c[2]), focalMm: 20, rollDeg: 10 },
        rollDeg: -16,
      };
    },
  },
  {
    id: "CAM15-ChaseDrone", code: "CAM15", label: "Chase Drone", category: "action", path: "linear", durationSec: 2.4,
    summary: "Fast sweeping pursuit low across the ground.",
    promptHint: "dynamic low chase-drone surge rushing forward behind and toward the subject",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang - 0.25, Math.max(5.4, dist * 1.3), 1.85), target: [...c], focalMm: 20, rollDeg: -5 },
        poseB: { position: polar(c, ang + 0.12, 1.85, 1.18), target: v3(c[0], c[1] + 0.15, c[2]), focalMm: 24, rollDeg: 3 },
        rollDeg: -5,
      };
    },
  },
  {
    id: "CAM28-BarrelRoll", code: "CAM28", label: "Barrel Roll (360°)", category: "action", path: "barrelRoll", durationSec: 2.8,
    summary: "Full horizon spin while pushing toward the subject.",
    promptHint: "disorienting smooth 360-degree camera barrel roll while dollying forward",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.max(4.4, dist), Math.max(1.4, cam.position[1])), target: [...c], focalMm: 24, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(2.2, dist * 0.58), Math.max(1.3, cam.position[1])), target: [...c], focalMm: 28, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM42-DroneDive", code: "CAM42", label: "Sky Dive Straight", category: "action", path: "droneDive", durationSec: 2.6,
    summary: "Plunge straight out of the sky onto the blocking.",
    promptHint: "dramatic vertical drone dive falling swiftly from overhead down to ground level",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: v3(c[0] + Math.sin(ang) * 0.8, 6.8, c[2] + Math.cos(ang) * 0.8), target: [...c], focalMm: 18, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(2.4, dist * 0.65), 1.35), target: [...c], focalMm: 28, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM43-DroneReveal", code: "CAM43", label: "Drone Rise Reveal", category: "action", path: "linear", durationSec: 2.8,
    summary: "Lift forward and up to unveil what waits ahead.",
    promptHint: "cinematic drone rise sweeping upward and forward to reveal the full location",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.max(3.4, dist), 0.7), target: v3(c[0], c[1] + 0.15, c[2]), focalMm: 28, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(5.2, dist * 1.15), 4.6), target: v3(c[0], c[1] - 0.1, c[2]), focalMm: 24, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },

  // Story, Dialogue & Handheld
  {
    id: "CAM11-TrackingSide", code: "CAM11", label: "Tracking Alongside", category: "story", path: "linear", durationSec: 2.6,
    summary: "Lateral dolly glide matching pace side-by-side.",
    promptHint: "smooth lateral tracking shot sliding parallel past the subjects with rich parallax",
    buildPoses: (cam, c) => {
      const y = Math.max(1.35, cam.position[1]);
      return {
        poseA: { position: v3(c[0] - 3.6, y, c[2] + 3.2), target: v3(c[0] - 0.8, c[1], c[2]), focalMm: 35, rollDeg: 0 },
        poseB: { position: v3(c[0] + 3.6, y, c[2] + 3.2), target: v3(c[0] + 0.8, c[1], c[2]), focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM36-TwoShotTruck", code: "CAM36", label: "Two-Shot Truck", category: "story", path: "linear", durationSec: 2.6,
    summary: "Slide across the space between two actors.",
    promptHint: "smooth horizontal truck slide scanning between characters while keeping focus locked",
    buildPoses: (cam, c) => {
      const y = Math.max(1.4, cam.position[1]);
      return {
        poseA: { position: v3(c[0] - 2.6, y, c[2] + 3.8), target: [...c], focalMm: 50, rollDeg: 0 },
        poseB: { position: v3(c[0] + 2.6, y, c[2] + 3.8), target: [...c], focalMm: 50, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM37-SliderPortrait", code: "CAM37", label: "Slider Portrait", category: "story", path: "linear", durationSec: 2.8,
    summary: "Intimate slow horizontal slide on a telephoto lens.",
    promptHint: "subtle silky-smooth slider move drifting slightly across the portrait subject",
    buildPoses: (cam, c) => {
      const y = Math.max(1.42, c[1] + 0.25);
      return {
        poseA: { position: v3(c[0] - 0.9, y, c[2] + 2.3), target: v3(c[0], c[1] + 0.22, c[2]), focalMm: 85, rollDeg: 0 },
        poseB: { position: v3(c[0] + 0.9, y, c[2] + 2.3), target: v3(c[0], c[1] + 0.22, c[2]), focalMm: 85, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM13-WhipPan", code: "CAM13", label: "Whip Pan", category: "story", path: "whipPan", durationSec: 1.8,
    summary: "Sudden fast horizontal snap onto the main subject.",
    promptHint: "fast whip-pan snapping sharply sideways with kinetic energy onto the subject",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist, Math.max(1.45, cam.position[1])), target: v3(c[0] - 3.8, c[1], c[2]), focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, dist, Math.max(1.45, cam.position[1])), target: [...c], focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM39-WhipTilt", code: "CAM39", label: "Whip Tilt", category: "story", path: "whipTilt", durationSec: 1.8,
    summary: "Snap upward fast from boots/ground straight to eye level.",
    promptHint: "rapid upward whip-tilt snapping from the floor onto the subject",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist, 1.35), target: v3(c[0], 0.05, c[2]), focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, dist, 1.35), target: v3(c[0], c[1] + 0.35, c[2]), focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM21-PanReveal", code: "CAM21", label: "Pan Reveal", category: "story", path: "linear", durationSec: 2.5,
    summary: "Turn gently from empty space onto the waiting cast.",
    promptHint: "smooth tripod pan turning smoothly into frame to reveal the subjects",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist, Math.max(1.4, cam.position[1])), target: v3(c[0] - 2.6, c[1], c[2]), focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, dist, Math.max(1.4, cam.position[1])), target: [...c], focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM19-TiltUp", code: "CAM19", label: "Tilt Up Reveal", category: "story", path: "linear", durationSec: 2.5,
    summary: "Meet the character from boots up to face.",
    promptHint: "slow smooth upward camera tilt revealing the figure head to toe",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.max(2.6, dist * 0.72), 1.05), target: v3(c[0], 0.2, c[2]), focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(2.6, dist * 0.72), 1.05), target: v3(c[0], c[1] + 0.55, c[2]), focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM20-TiltDown", code: "CAM20", label: "Tilt Down", category: "story", path: "linear", durationSec: 2.5,
    summary: "Drop gaze from the face down to hands/floor.",
    promptHint: "slow deliberate downward camera tilt descending from eye line to the floor",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.max(2.6, dist * 0.72), 1.5), target: v3(c[0], c[1] + 0.55, c[2]), focalMm: 35, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(2.6, dist * 0.72), 1.5), target: v3(c[0], 0.2, c[2]), focalMm: 35, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM14-Handheld", code: "CAM14", label: "Handheld Drift", category: "story", path: "handheld", durationSec: 2.6,
    summary: "Organic documentary sway — urgent and present.",
    promptHint: "intimate handheld documentary camera with subtle organic breathing drift",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang - 0.08, dist * 0.85, Math.max(1.4, cam.position[1])), target: [...c], focalMm: 35, rollDeg: -1 },
        poseB: { position: polar(c, ang + 0.08, dist * 0.7, Math.max(1.4, cam.position[1])), target: [...c], focalMm: 40, rollDeg: 1 },
        rollDeg: 0,
      };
    },
  },

  // Expressive & Angles
  {
    id: "CAM26-DutchAngle", code: "CAM26", label: "Dutch Angle", category: "expressive", path: "linear", durationSec: 2.4,
    summary: "Tilted horizon pushing uneasy tension.",
    promptHint: "unsettling 18-degree Dutch-angle tilted horizon with slow creep forward",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist, 1.3), target: [...c], focalMm: 28, rollDeg: -18 },
        poseB: { position: polar(c, ang, dist * 0.78, 1.25), target: [...c], focalMm: 35, rollDeg: -18 },
        rollDeg: -18,
      };
    },
  },
  {
    id: "CAM27-DutchPush", code: "CAM27", label: "Dutch Push-In", category: "expressive", path: "linear", durationSec: 2.6,
    summary: "Horizon twists steeper as camera closes in.",
    promptHint: "escalating Dutch roll tightening from level to 24 degrees during a slow push-in",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, dist, 1.5), target: [...c], focalMm: 28, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(1.7, dist * 0.48), 1.3), target: [...c], focalMm: 50, rollDeg: -24 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "CAM29-LowAngleHero", code: "CAM29", label: "Low-Angle Hero", category: "expressive", path: "linear", durationSec: 2.4,
    summary: "Ground-hugging power framing tilting upward.",
    promptHint: "imposing low-angle hero framing creeping closer while looking upward",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.max(2.6, dist * 0.75), 0.42), target: v3(c[0], c[1] + 0.3, c[2]), focalMm: 24, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(1.9, dist * 0.52), 0.52), target: v3(c[0], c[1] + 0.35, c[2]), focalMm: 24, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },
  {
    id: "ANG11-BirdsEye", code: "ANG11", label: "Bird's-Eye (Top)", category: "expressive", path: "linear", durationSec: 2.6,
    summary: "Straight top-down god's-eye drift downward.",
    promptHint: "overhead straight-down bird's-eye camera descending steadily toward the blocking",
    buildPoses: (_cam, c) => ({
      poseA: { position: v3(c[0], 6.4, c[2] + 0.25), target: v3(c[0], 0.1, c[2]), focalMm: 24, rollDeg: 0 },
      poseB: { position: v3(c[0], 3.8, c[2] + 0.18), target: v3(c[0], 0.1, c[2]), focalMm: 28, rollDeg: 0 },
      rollDeg: 0,
    }),
  },
  {
    id: "ANG12-WormsEye", code: "ANG12", label: "Worm's-Eye (Floor)", category: "expressive", path: "linear", durationSec: 2.4,
    summary: "Ultra-wide lens lying right on the floor looking up.",
    promptHint: "ultra-wide 16mm worm's-eye shot skimming the floor looking steeply upward",
    buildPoses: (cam, c) => {
      const { dist, ang } = baseAngleDist(cam, c);
      return {
        poseA: { position: polar(c, ang, Math.max(2.3, dist * 0.65), 0.24), target: v3(c[0], c[1] + 0.55, c[2]), focalMm: 16, rollDeg: 0 },
        poseB: { position: polar(c, ang, Math.max(1.55, dist * 0.44), 0.26), target: v3(c[0], c[1] + 0.65, c[2]), focalMm: 16, rollDeg: 0 },
        rollDeg: 0,
      };
    },
  },

  // Product & Showcase
  {
    id: "OBJ02-OrbitHero", code: "OBJ02", label: "Product Hero Orbit", category: "product", path: "shortArc", durationSec: 2.6,
    summary: "Silky commercial 3/4 showcase orbit for bottles & props.",
    promptHint: "glossy commercial hero product arc gently circling at tabletop three-quarter height",
    buildPoses: (_cam, c) => ({
      poseA: { position: polar(c, -0.6, 2.8, c[1] + 0.45), target: [...c], focalMm: 50, rollDeg: 0 },
      poseB: { position: polar(c, 0.75, 2.6, c[1] + 0.35), target: [...c], focalMm: 65, rollDeg: 0 },
      rollDeg: 0,
    }),
  },
  {
    id: "OBJ15-TopDownSpiral", code: "OBJ15", label: "Top-Down Spiral", category: "product", path: "spiralDown", durationSec: 3.0,
    summary: "Spiral down from map-like sky view onto the hero item.",
    promptHint: "spiral descending aerial move corkscrewing down from overhead to three-quarter close-up",
    buildPoses: (_cam, c) => ({
      poseA: { position: v3(c[0] + 1.2, 5.2, c[2] + 1.2), target: [...c], focalMm: 28, rollDeg: 0 },
      poseB: { position: polar(c, 2.1, 2.4, c[1] + 0.4), target: [...c], focalMm: 50, rollDeg: 0 },
      rollDeg: 0,
    }),
  },
  {
    id: "OBJ16-ProductSpin", code: "OBJ16", label: "Product Spin (360°)", category: "product", path: "orbit360", durationSec: 3.2,
    summary: "Clean turntable 360-degree spin at constant radius.",
    promptHint: "smooth studio 360-degree turntable spin showcasing every side of the product",
    buildPoses: (_cam, c) => ({
      poseA: { position: polar(c, 0, 2.7, c[1] + 0.42), target: [...c], focalMm: 50, rollDeg: 0 },
      poseB: { position: polar(c, 0, 2.7, c[1] + 0.42), target: [...c], focalMm: 50, rollDeg: 0 },
      rollDeg: 0,
    }),
  },
  {
    id: "PRD06-Glambot", code: "PRD06", label: "Glambot Sweep", category: "product", path: "heroLowArc", durationSec: 2.2,
    summary: "Fast robotic red-carpet swoop dropping into a crisp close-up.",
    promptHint: "high-speed robotic glambot sweep plunging gracefully into a dramatic low-angle close-up",
    buildPoses: (_cam, c) => ({
      poseA: { position: polar(c, -0.95, 3.8, c[1] + 1.5), target: [...c], focalMm: 28, rollDeg: -6 },
      poseB: { position: polar(c, 0.25, 1.85, c[1] + 0.1), target: v3(c[0], c[1] + 0.15, c[2]), focalMm: 50, rollDeg: 0 },
      rollDeg: -6,
    }),
  },
];

/** Compute a natural scene focus point from visible actors (or fallback to `cam.target`). */
export function getSceneFocusCenter(scene: PrevizScene | undefined, fallback: Vec3): Vec3 {
  if (!scene) return [...fallback];
  const vis = scene.actors.filter((a) => a.visible);
  if (!vis.length) return [...fallback];
  const sx = vis.reduce((s, a) => s + a.position[0], 0) / vis.length;
  const sy = vis.reduce((s, a) => s + a.position[1] + 1.15 * actorScaleVec(a.scale)[1], 0) / vis.length;
  const sz = vis.reduce((s, a) => s + a.position[2], 0) / vis.length;
  return v3(sx, sy, sz);
}

/** Apply a filmmaking camera move template to `cam`, populating poseA/poseB and live framing. */
export function applyCameraMoveTemplate(cam: PrevizCamera, templateId: string, scene?: PrevizScene): PrevizCamera {
  const tpl = CAMERA_MOVE_TEMPLATES.find((m) => m.id === templateId);
  if (!tpl) return cam;
  const center = getSceneFocusCenter(scene, cam.target);
  const built = tpl.buildPoses(cam, center);
  return {
    ...cam,
    position: [...built.poseA.position],
    target: [...built.poseA.target],
    focalMm: built.poseA.focalMm,
    rollDeg: built.rollDeg ?? built.poseA.rollDeg ?? 0,
    poseA: built.poseA,
    poseB: built.poseB,
    moveTemplateId: tpl.id,
    movePath: tpl.path,
    moveDurationSec: tpl.durationSec,
  };
}

/** Sample camera pose at normalized time `t` (0..1), honoring curved paths like orbits, dives & barrel rolls. */
export function sampleCameraMovePose(cam: PrevizCamera, t: number): CameraPose {
  const k = Math.max(0, Math.min(1, t));
  if (!cam.poseA || !cam.poseB) {
    return { position: [...cam.position], target: [...cam.target], focalMm: cam.focalMm, rollDeg: clampRoll(cam.rollDeg) };
  }
  const a = cam.poseA;
  const b = cam.poseB;
  const path = cam.movePath ?? "linear";

  if (path === "linear") return interpolatePose(a, b, k);

  if (path === "whipPan" || path === "whipTilt") {
    // Exponential snap curve: holds, whips rapidly mid-shot, locks crisply.
    const snap = k < 0.5 ? 0.5 * Math.pow(2 * k, 4) : 1 - 0.5 * Math.pow(2 * (1 - k), 4);
    return {
      position: lerpVec3(a.position, b.position, snap),
      target: lerpVec3(a.target, b.target, snap),
      focalMm: Number(lerp(a.focalMm, b.focalMm, snap).toFixed(1)),
      rollDeg: Number(lerp(a.rollDeg ?? 0, b.rollDeg ?? 0, snap).toFixed(1)),
    };
  }

  if (path === "handheld") {
    const base = interpolatePose(a, b, k);
    const sx = Math.sin(k * Math.PI * 5.2) * 0.08 + Math.sin(k * Math.PI * 11.7) * 0.025;
    const sy = Math.cos(k * Math.PI * 4.1) * 0.06 + Math.sin(k * Math.PI * 9.3) * 0.02;
    const sr = Math.sin(k * Math.PI * 3.7) * 1.4;
    return {
      position: v3(base.position[0] + sx, Math.max(0.2, base.position[1] + sy), base.position[2]),
      target: v3(base.target[0] + sx * 0.35, base.target[1] + sy * 0.35, base.target[2]),
      focalMm: base.focalMm,
      rollDeg: Number(((base.rollDeg ?? 0) + sr).toFixed(1)),
    };
  }

  if (path === "barrelRoll") {
    const base = interpolatePose(a, b, k);
    const ease = k * k * (3 - 2 * k);
    return { ...base, rollDeg: Number((ease * 360).toFixed(1)) };
  }

  if (path === "droneDive") {
    // Fast initial drop flattening into a smooth sweep near B.
    const posEase = 1 - Math.pow(1 - k, 2.6);
    const yEase = Math.pow(k, 0.72);
    return {
      position: v3(
        lerp(a.position[0], b.position[0], posEase),
        Math.max(0.25, lerp(a.position[1], b.position[1], yEase)),
        lerp(a.position[2], b.position[2], posEase),
      ),
      target: lerpVec3(a.target, b.target, k * k * (3 - 2 * k)),
      focalMm: Number(lerp(a.focalMm, b.focalMm, k).toFixed(1)),
      rollDeg: Number(lerp(a.rollDeg ?? 0, b.rollDeg ?? 0, Math.sin(k * Math.PI)).toFixed(1)),
    };
  }

  if (path === "overheadRise") {
    const ease = k * k * (3 - 2 * k);
    return {
      position: v3(
        lerp(a.position[0], b.position[0], Math.pow(k, 1.35)),
        lerp(a.position[1], b.position[1], Math.pow(k, 0.85)),
        lerp(a.position[2], b.position[2], Math.pow(k, 1.35)),
      ),
      target: lerpVec3(a.target, b.target, ease),
      focalMm: Number(lerp(a.focalMm, b.focalMm, ease).toFixed(1)),
      rollDeg: 0,
    };
  }

  // Curved cylindrical/spherical orbits around target!
  const target = lerpVec3(a.target, b.target, k * k * (3 - 2 * k));
  const rA = Math.hypot(a.position[0] - a.target[0], a.position[2] - a.target[2]) || 0.2;
  const rB = Math.hypot(b.position[0] - b.target[0], b.position[2] - b.target[2]) || 0.2;
  const angA = Math.atan2(a.position[0] - a.target[0], a.position[2] - a.target[2]);
  const angB = Math.atan2(b.position[0] - b.target[0], b.position[2] - b.target[2]);

  let dAng = angB - angA;
  if (path === "orbit360") {
    dAng = Math.PI * 2;
  } else if (path === "spiralDown") {
    dAng = Math.PI * 2.15;
  } else if (path === "bulletTime") {
    dAng = Math.PI * 1.15;
  } else {
    // Choose shortest wrap direction for shortArc/heroLowArc, or explicit wide sweep for orbit180/arcRise.
    while (dAng > Math.PI) dAng -= Math.PI * 2;
    while (dAng < -Math.PI) dAng += Math.PI * 2;
    if (path === "orbit180" && Math.abs(dAng) < Math.PI * 0.6) dAng = Math.PI;
    if (path === "arcRise" && Math.abs(dAng) < 0.8) dAng = Math.PI * 0.72;
  }

  const ease = path === "orbit360" || path === "bulletTime" ? k : k * k * (3 - 2 * k);
  const ang = angA + dAng * ease;
  const r = lerp(rA, rB, ease);
  const y = Math.max(0.22, lerp(a.position[1], b.position[1], ease));
  return {
    position: polar(target, ang, r, y),
    target,
    focalMm: Number(lerp(a.focalMm, b.focalMm, ease).toFixed(1)),
    rollDeg: Number(lerp(a.rollDeg ?? 0, b.rollDeg ?? 0, ease).toFixed(1)),
  };
}

/** Render a numbered printable storyboard contact sheet PNG from ordered snapshots. */
export async function exportSnapsContactSheetDataUrl(snaps: PrevizSnap[], title = "3D Previz Storyboard"): Promise<string> {
  if (!snaps.length) throw new Error("Add at least one snapshot first.");
  if (typeof document === "undefined") throw new Error("Contact sheet export requires a browser.");

  const cols = snaps.length === 1 ? 1 : snaps.length <= 4 ? 2 : 3;
  const rows = Math.ceil(snaps.length / cols);
  const pad = 28;
  const gap = 22;
  const cardW = 460;
  const imgH = 260;
  const metaH = 74;
  const headerH = 68;
  const w = pad * 2 + cols * cardW + (cols - 1) * gap;
  const h = headerH + pad + rows * (imgH + metaH) + (rows - 1) * gap + pad;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize contact sheet canvas.");

  ctx.fillStyle = "#0b0d14";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(title, pad, 40);
  const totalSec = snaps.reduce((sum, s) => sum + (s.durationSec ?? 3), 0);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "13px ui-monospace, monospace";
  ctx.fillText(`${snaps.length} shot${snaps.length === 1 ? "" : "s"} · ${totalSec.toFixed(1)}s total`, pad, 60);

  const loadImg = (src: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  for (let i = 0; i < snaps.length; i++) {
    const sn = snaps[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = pad + col * (cardW + gap);
    const y = headerH + pad + row * (imgH + metaH + gap);

    ctx.fillStyle = "#131622";
    ctx.fillRect(x, y, cardW, imgH + metaH);
    ctx.strokeStyle = "#2b3248";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, cardW, imgH + metaH);

    const img = await loadImg(sn.dataUrl);
    if (img) {
      const r = Math.min(cardW / img.width, imgH / img.height);
      const dw = img.width * r;
      const dh = img.height * r;
      ctx.fillStyle = "#06070d";
      ctx.fillRect(x, y, cardW, imgH);
      ctx.drawImage(img, x + (cardW - dw) / 2, y + (imgH - dh) / 2, dw, dh);
    }

    // Shot badge
    const badge = `SHOT ${String(i + 1).padStart(2, "0")} · ${(sn.durationSec ?? 3).toFixed(1)}s`;
    ctx.fillStyle = "rgba(0,0,0,0.78)";
    ctx.fillRect(x + 10, y + 10, 118, 22);
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 11px ui-monospace, monospace";
    ctx.fillText(badge, x + 17, y + 25);

    // Title & wrapped caption
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 13px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(sn.label.slice(0, 44), x + 12, y + imgH + 22);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
    const words = (sn.prompt || "").replace(/\s+/g, " ").trim().split(" ");
    let line = "";
    let lineY = y + imgH + 41;
    let lines = 0;
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > cardW - 24 && line) {
        ctx.fillText(line, x + 12, lineY);
        line = word;
        lineY += 15;
        lines++;
        if (lines >= 2) break;
      } else {
        line = next;
      }
    }
    if (line && lines < 2) ctx.fillText(line.slice(0, 68), x + 12, lineY);
  }

  return canvas.toDataURL("image/png");
}
