"use client";

import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import {
  LIGHT_PRESETS,
  aspectRatioValue,
  clampRoll,
  exportDimensions,
  focalLengthToFov,
  interpolatePose,
  type ActorPose,
  type PrevizActor,
  type PrevizCamera,
  type PrevizProp,
  type PrevizScene,
  type Vec3,
} from "../lib/previz";

export type GizmoMode = "translate" | "rotate" | "scale";
export type ViewAxis = "+x" | "-x" | "+y" | "-y" | "+z" | "-z" | "reset";
export type SelectKind = "actor" | "prop" | "camera" | "target";

export interface PrevizViewportHandle {
  captureCamera: (cam: PrevizCamera, opts?: { longSide?: number; showGuides?: boolean }) => string | null;
  recordABWebm: (cam: PrevizCamera, durationSec?: number, onProgress?: (pct: number) => void) => Promise<Blob>;
  snapAxis: (axis: ViewAxis) => void;
  getDirectorPose: () => { position: Vec3; target: Vec3 } | null;
}

interface LabelPos { id: string; label: string; color: string; x: number; y: number; visible: boolean }

interface PrevizViewportProps {
  sceneData: PrevizScene;
  viewMode: "director" | "camera";
  activeCameraId: string;
  selectedId: string | null;
  selectedKind: SelectKind | null;
  gizmoMode: GizmoMode;
  showGrid: boolean;
  showThirds: boolean;
  showCamPip: boolean;
  snapEnabled: boolean;
  onSelect: (kind: SelectKind, id: string) => void;
  onTransformEnd: (kind: SelectKind, id: string, pos: Vec3, rotY: number, scale: Vec3, nextTarget?: Vec3) => void;
  onCameraPoseChange: (camId: string, pos: Vec3, target: Vec3) => void;
  onToggleCamPip?: () => void;
  onEnterCameraView?: () => void;
  onCycleCamera?: (dir: -1 | 1) => void;
}

const r2 = (n: number) => Number(n.toFixed(2));
const poseKey = (p: Vec3, t: Vec3) => `${r2(p[0])},${r2(p[1])},${r2(p[2])}|${r2(t[0])},${r2(t[1])},${r2(t[2])}`;

function fitRect(cw: number, ch: number, aspect: number, pad = 20): { w: number; h: number } {
  const aw = Math.max(120, cw - pad * 2);
  const ah = Math.max(80, ch - pad * 2);
  if (aw / ah > aspect) {
    const h = Math.round(ah);
    return { w: Math.round(h * aspect), h };
  }
  const w = Math.round(aw);
  return { w, h: Math.round(w / aspect) };
}

function buildMannequin(actor: PrevizActor): THREE.Group {
  const g = new THREE.Group();
  g.userData = { kind: "actor", id: actor.id };
  const mat = new THREE.MeshStandardMaterial({ color: actor.color, roughness: 0.42, metalness: 0.1 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.6 });

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.19), mat);
  pelvis.position.y = 0.9;
  g.add(pelvis);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.52, 12), mat);
  torso.position.y = 1.24;
  g.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 16), mat);
  head.position.y = 1.66;
  g.add(head);

  const visor = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 8), darkMat);
  visor.rotation.x = Math.PI / 2;
  visor.position.set(0, 1.66, 0.15);
  g.add(visor);

  const armGeo = new THREE.CapsuleGeometry(0.048, 0.42, 4, 8);
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.24, 1.44, 0);
  const leftArm = new THREE.Mesh(armGeo, mat);
  leftArm.position.y = -0.22;
  leftArmPivot.add(leftArm);
  g.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.24, 1.44, 0);
  const rightArm = new THREE.Mesh(armGeo, mat);
  rightArm.position.y = -0.22;
  rightArmPivot.add(rightArm);
  g.add(rightArmPivot);

  const legGeo = new THREE.CapsuleGeometry(0.06, 0.64, 4, 8);
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.1, 0.86, 0);
  const leftLeg = new THREE.Mesh(legGeo, mat);
  leftLeg.position.y = -0.4;
  leftLegPivot.add(leftLeg);
  g.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.1, 0.86, 0);
  const rightLeg = new THREE.Mesh(legGeo, mat);
  rightLeg.position.y = -0.4;
  rightLegPivot.add(rightLeg);
  g.add(rightLegPivot);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.36, 32),
    new THREE.MeshBasicMaterial({ color: actor.color, side: THREE.DoubleSide, transparent: true, opacity: 0.72 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.015;
  ring.userData.isHelper = true;
  g.add(ring);

  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.08, 0.16, 4),
    new THREE.MeshBasicMaterial({ color: actor.color }),
  );
  arrow.rotation.x = Math.PI / 2;
  arrow.position.set(0, 0.02, 0.43);
  arrow.userData.isHelper = true;
  g.add(arrow);

  applyPose(actor.pose, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot, pelvis, torso, head);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.isHelper) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
    o.userData.kind = "actor";
    o.userData.id = actor.id;
  });
  return g;
}

function applyPose(
  pose: ActorPose,
  la: THREE.Group,
  ra: THREE.Group,
  ll: THREE.Group,
  rl: THREE.Group,
  pelvis: THREE.Mesh,
  torso: THREE.Mesh,
  head: THREE.Mesh,
) {
  la.rotation.set(0, 0, 0.1);
  ra.rotation.set(0, 0, -0.1);
  ll.rotation.set(0, 0, 0);
  rl.rotation.set(0, 0, 0);
  if (pose === "point") {
    ra.rotation.set(-1.35, 0, -0.15);
    la.rotation.set(0.15, 0, 0.18);
  } else if (pose === "walk") {
    ll.rotation.x = -0.36;
    rl.rotation.x = 0.36;
    la.rotation.x = 0.32;
    ra.rotation.x = -0.32;
  } else if (pose === "confront") {
    la.rotation.set(-0.9, 0.3, 0.2);
    ra.rotation.set(-1.05, -0.25, -0.2);
  } else if (pose === "sit") {
    pelvis.position.y = 0.56;
    torso.position.y = 0.9;
    head.position.y = 1.32;
    la.position.y = 1.1;
    ra.position.y = 1.1;
    ll.position.y = 0.52;
    rl.position.y = 0.52;
    ll.rotation.x = -1.35;
    rl.rotation.x = -1.35;
    la.rotation.x = -0.5;
    ra.rotation.x = -0.5;
  }
}

function buildPropMesh(prop: PrevizProp): THREE.Group {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: prop.color,
    roughness: 0.65,
    metalness: 0.2,
    emissive: prop.emissive ? new THREE.Color(prop.emissive) : new THREE.Color("#000000"),
    emissiveIntensity: prop.emissive ? 0.18 : 0,
  });

  if (prop.shape === "arch") {
    const frameMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.45, metalness: 0.45 });
    const glowMat = new THREE.MeshBasicMaterial({ color: prop.emissive ?? "#7dd3fc" });
    const back = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.14), frameMat);
    back.position.z = -0.15;
    g.add(back);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 6, 8), frameMat);
    ring.rotation.z = Math.PI / 8;
    ring.scale.set(1.05, 1.12, 1);
    g.add(ring);
    const innerGlow = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.014, 6, 8), glowMat);
    innerGlow.rotation.z = Math.PI / 8;
    innerGlow.scale.set(1.05, 1.12, 1);
    innerGlow.position.z = 0.08;
    g.add(innerGlow);
    for (const side of [-0.46, 0.46]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.88, 0.04), glowMat);
      strip.position.set(side, 0, 0.1);
      g.add(strip);
    }
  } else if (prop.shape === "cylinder") {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 24), baseMat));
  } else if (prop.shape === "table") {
    const top = new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 1), baseMat);
    top.position.y = 0.42;
    g.add(top);
    const stem = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.84, 0.75), baseMat);
    stem.position.y = -0.08;
    g.add(stem);
  } else if (prop.shape === "crate") {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), baseMat);
    g.add(box);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)),
      new THREE.LineBasicMaterial({ color: "#94a3b8", transparent: true, opacity: 0.4 }),
    );
    g.add(edges);
  } else {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), baseMat));
  }

  g.position.set(...prop.position);
  g.rotation.y = prop.rotationY;
  g.scale.set(...prop.scale);
  g.visible = prop.visible;
  g.traverse((o) => {
    o.userData.kind = "prop";
    o.userData.id = prop.id;
  });
  return g;
}

function buildCameraMarker(cam: PrevizCamera, isActive: boolean): THREE.Group {
  const g = new THREE.Group();
  const color = isActive ? "#f59e0b" : "#94a3b8";
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.2, 0.36),
    new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.3 }),
  );
  g.add(body);

  const pts = [
    new THREE.Vector3(0, 0, -0.18), new THREE.Vector3(-0.36, 0.22, -0.9),
    new THREE.Vector3(0, 0, -0.18), new THREE.Vector3(0.36, 0.22, -0.9),
    new THREE.Vector3(0, 0, -0.18), new THREE.Vector3(-0.36, -0.22, -0.9),
    new THREE.Vector3(0, 0, -0.18), new THREE.Vector3(0.36, -0.22, -0.9),
    new THREE.Vector3(-0.36, 0.22, -0.9), new THREE.Vector3(0.36, 0.22, -0.9),
    new THREE.Vector3(0.36, 0.22, -0.9), new THREE.Vector3(0.36, -0.22, -0.9),
    new THREE.Vector3(0.36, -0.22, -0.9), new THREE.Vector3(-0.36, -0.22, -0.9),
    new THREE.Vector3(-0.36, -0.22, -0.9), new THREE.Vector3(-0.36, 0.22, -0.9),
  ];
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  g.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: isActive ? 0.95 : 0.42 })));

  g.position.set(...cam.position);
  g.lookAt(new THREE.Vector3(...cam.target));
  g.rotateY(Math.PI);
  const roll = clampRoll(cam.rollDeg);
  if (roll !== 0) g.rotateZ(THREE.MathUtils.degToRad(roll));
  g.visible = cam.visible;
  g.traverse((o) => {
    o.userData.kind = "camera";
    o.userData.id = cam.id;
    o.userData.isHelper = true;
  });
  return g;
}

function buildTargetHandle(cam: PrevizCamera): THREE.Group {
  const g = new THREE.Group();
  const diamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshBasicMaterial({ color: "#f59e0b", wireframe: true }),
  );
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 10, 10),
    new THREE.MeshBasicMaterial({ color: "#fbbf24" }),
  );
  g.add(diamond, core);
  g.position.set(...cam.target);
  g.traverse((o) => {
    o.userData.kind = "target";
    o.userData.id = cam.id;
    o.userData.isHelper = true;
  });
  return g;
}

export const PrevizViewport = forwardRef<PrevizViewportHandle, PrevizViewportProps>(function PrevizViewport(
  { sceneData, viewMode, activeCameraId, selectedId, selectedKind, gizmoMode, showGrid, showThirds, showCamPip, snapEnabled, onSelect, onTransformEnd, onCameraPoseChange, onToggleCamPip, onEnterCameraView, onCycleCamera },
  ref,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pipSlotRef = useRef<HTMLDivElement>(null);
  const pipDragRef = useRef<{ dx: number; dy: number } | null>(null);
  const [labels, setLabels] = useState<LabelPos[]>([]);
  const [frameBox, setFrameBox] = useState<{ w: number; h: number } | null>(null);
  const [pipSize, setPipSize] = useState<"sm" | "md" | "lg">("md");
  const [pipPos, setPipPos] = useState<{ x: number; y: number }>({ x: 14, y: 14 });

  const stateRef = useRef({ sceneData, viewMode, activeCameraId, selectedId, selectedKind, gizmoMode, showGrid, showCamPip, snapEnabled, onSelect, onTransformEnd, onCameraPoseChange });
  stateRef.current = { sceneData, viewMode, activeCameraId, selectedId, selectedKind, gizmoMode, showGrid, showCamPip, snapEnabled, onSelect, onTransformEnd, onCameraPoseChange };

  const lastShotSyncRef = useRef<{ camId: string; key: string } | null>(null);
  const keysRef = useRef<Set<string>>(new Set());

  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    directorCam: THREE.PerspectiveCamera;
    shotCam: THREE.PerspectiveCamera;
    pipCam: THREE.PerspectiveCamera;
    orbit: OrbitControls;
    shotOrbit: OrbitControls;
    transform: TransformControls;
    transformHelper: THREE.Object3D;
    grid: THREE.GridHelper;
    ambient: THREE.AmbientLight;
    keyLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    fillLight: THREE.DirectionalLight;
    floor: THREE.Mesh;
    contentGroup: THREE.Group;
    camGroup: THREE.Group;
    actorGroups: Map<string, THREE.Group>;
    propGroups: Map<string, THREE.Group>;
    camMarkers: Map<string, THREE.Group>;
    targetHandles: Map<string, THREE.Group>;
    renderNow: () => void;
    syncShotCamFromActive: (force?: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const lp = LIGHT_PRESETS[stateRef.current.sceneData.lightPreset];
    scene.background = new THREE.Color(lp.bg);
    renderer.setClearColor(lp.bg);
    scene.fog = new THREE.Fog(lp.fog, 18, 56);

    const w = Math.max(1, wrap.clientWidth);
    const h = Math.max(1, wrap.clientHeight);
    const directorCam = new THREE.PerspectiveCamera(44, w / h, 0.1, 200);
    directorCam.position.set(3.4, 3.2, 6.2);

    const shotCam = new THREE.PerspectiveCamera(42, 16 / 9, 0.08, 200);
    const pipCam = new THREE.PerspectiveCamera(42, 16 / 9, 0.08, 200);

    const ambient = new THREE.AmbientLight("#ffffff", lp.ambient);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(lp.key, lp.keyInt);
    keyLight.position.set(4.5, 7, 5);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(lp.rim, lp.rimInt);
    rimLight.position.set(-4, 4, -5);
    scene.add(rimLight);
    const fillLight = new THREE.DirectionalLight(lp.fill, 0.65);
    fillLight.position.set(4, 2, -3);
    scene.add(fillLight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: lp.floor, roughness: 0.85, metalness: 0.15, side: THREE.DoubleSide }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(32, 32, "#475569", "#1e293b");
    grid.position.y = 0.005;
    scene.add(grid);

    const contentGroup = new THREE.Group();
    const camGroup = new THREE.Group();
    scene.add(contentGroup, camGroup);

    // Director orbit — full freedom including low worm's-eye tilts.
    const orbit = new OrbitControls(directorCam, renderer.domElement);
    orbit.enableDamping = true;
    orbit.minDistance = 0.2;
    orbit.maxDistance = 60;
    orbit.target.set(0, 1.1, -0.4);
    orbit.maxPolarAngle = Math.PI * 0.94;
    orbit.update();

    // Shot camera orbit — enables live drag/pan/zoom directly inside Camera View!
    const shotOrbit = new OrbitControls(shotCam, renderer.domElement);
    shotOrbit.enableDamping = true;
    shotOrbit.minDistance = 0.15;
    shotOrbit.maxDistance = 60;
    shotOrbit.maxPolarAngle = Math.PI - 0.04;
    shotOrbit.minPolarAngle = 0.04;
    shotOrbit.enabled = false;

    const commitShotPose = () => {
      const { activeCameraId: cid, sceneData: sd } = stateRef.current;
      const c = sd.cameras.find((x) => x.id === cid) ?? sd.cameras[0];
      if (!c) return;
      const pos: Vec3 = [r2(shotCam.position.x), r2(shotCam.position.y), r2(shotCam.position.z)];
      const tgt: Vec3 = [r2(shotOrbit.target.x), r2(shotOrbit.target.y), r2(shotOrbit.target.z)];
      lastShotSyncRef.current = { camId: c.id, key: poseKey(pos, tgt) };
      stateRef.current.onCameraPoseChange(c.id, pos, tgt);
    };
    shotOrbit.addEventListener("end", commitShotPose);

    const syncShotCamFromActive = (force = false) => {
      const { activeCameraId: cid, sceneData: sd } = stateRef.current;
      const c = sd.cameras.find((x) => x.id === cid) ?? sd.cameras[0];
      if (!c) return;
      const key = poseKey(c.position, c.target);
      if (!force && lastShotSyncRef.current?.camId === c.id && lastShotSyncRef.current.key === key) return;
      shotCam.position.set(...c.position);
      shotOrbit.target.set(...c.target);
      shotCam.fov = focalLengthToFov(c.focalMm, c.aspect);
      shotCam.updateProjectionMatrix();
      shotOrbit.update();
      lastShotSyncRef.current = { camId: c.id, key };
    };

    const transform = new TransformControls(directorCam, renderer.domElement);
    const transformHelper = transform.getHelper();
    scene.add(transformHelper);

    transform.addEventListener("dragging-changed", (e) => {
      if (stateRef.current.viewMode === "director") orbit.enabled = !e.value;
      if (!e.value && transform.object) {
        const obj = transform.object;
        const kind = obj.userData.kind as SelectKind | undefined;
        const id = obj.userData.id as string | undefined;
        if (!kind || !id) return;
        const pos: Vec3 = [r2(obj.position.x), r2(obj.position.y), r2(obj.position.z)];
        let nextTarget: Vec3 | undefined;
        if (kind === "camera") {
          // Project aim target along the rotated marker's forward (-Z) ray so Rotate (E) actually aims!
          const curCam = stateRef.current.sceneData.cameras.find((x) => x.id === id);
          if (curCam) {
            const dist = Math.max(
              0.8,
              Math.hypot(curCam.target[0] - curCam.position[0], curCam.target[1] - curCam.position[1], curCam.target[2] - curCam.position[2]),
            );
            const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(obj.quaternion).normalize();
            const tVec = obj.position.clone().addScaledVector(fwd, dist);
            nextTarget = [r2(tVec.x), r2(tVec.y), r2(tVec.z)];
          }
        }
        stateRef.current.onTransformEnd(kind, id, pos, r2(obj.rotation.y), [r2(obj.scale.x), r2(obj.scale.y), r2(obj.scale.z)], nextTarget);
      }
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => { downX = e.clientX; downY = e.clientY; };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      if (stateRef.current.viewMode !== "director") return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, directorCam);
      const hits = raycaster.intersectObjects([...contentGroup.children, ...camGroup.children], true);
      const hit = hits.find((h) => h.object.userData?.kind && h.object.userData?.id);
      if (hit) stateRef.current.onSelect(hit.object.userData.kind, hit.object.userData.id);
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointerup", onPointerUp);

    // Free-fly keyboard controls:
    //  - Camera View: WASD / Arrows (forward/back/strafe) + Q/E (down/up), Shift = fast
    //  - Director View: Arrows (forward/back/strafe) + PageUp/PageDown (up/down) so W/E/R gizmos stay intact
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && /input|textarea|select/i.test(el.tagName)) return;
      keysRef.current.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const had = keysRef.current.delete(k);
      if (had && stateRef.current.viewMode === "camera" && ["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        commitShotPose();
      }
    };
    const onBlur = () => keysRef.current.clear();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    const projectLabels = (cam: THREE.PerspectiveCamera, cw: number, ch: number) => {
      const next: LabelPos[] = [];
      for (const act of stateRef.current.sceneData.actors) {
        if (!act.visible) continue;
        const v = new THREE.Vector3(act.position[0], act.position[1] + 2.02 * act.scale, act.position[2]);
        v.project(cam);
        const visible = v.z >= -1 && v.z <= 1;
        next.push({
          id: act.id,
          label: act.label,
          color: act.color,
          x: ((v.x + 1) / 2) * cw,
          y: ((-v.y + 1) / 2) * ch,
          visible,
        });
      }
      setLabels(next);
    };

    const fwdVec = new THREE.Vector3();
    const rightVec = new THREE.Vector3();
    const upVec = new THREE.Vector3(0, 1, 0);
    const moveVec = new THREE.Vector3();

    const stepFlyControls = () => {
      const keys = keysRef.current;
      if (!keys.size) return;
      const inCam = stateRef.current.viewMode === "camera";
      const speed = keys.has("shift") ? 0.14 : 0.065;
      const cam = inCam ? shotCam : directorCam;
      const ctrl = inCam ? shotOrbit : orbit;

      let f = 0;
      let r = 0;
      let u = 0;
      if (keys.has("arrowup") || (inCam && keys.has("w"))) f += 1;
      if (keys.has("arrowdown") || (inCam && keys.has("s"))) f -= 1;
      if (keys.has("arrowright") || (inCam && keys.has("d"))) r += 1;
      if (keys.has("arrowleft") || (inCam && keys.has("a"))) r -= 1;
      if (keys.has("pageup") || (inCam && keys.has("e"))) u += 1;
      if (keys.has("pagedown") || (inCam && keys.has("q"))) u -= 1;
      if (!f && !r && !u) return;

      cam.getWorldDirection(fwdVec);
      rightVec.crossVectors(fwdVec, upVec).normalize();
      moveVec.set(0, 0, 0);
      if (f) moveVec.addScaledVector(fwdVec, f * speed);
      if (r) moveVec.addScaledVector(rightVec, r * speed);
      if (u) moveVec.addScaledVector(upVec, u * speed);
      cam.position.add(moveVec);
      ctrl.target.add(moveVec);
    };

    let lastSizeKey = "";
    const renderNow = () => {
      const cw = Math.max(1, wrap.clientWidth);
      const ch = Math.max(1, wrap.clientHeight);
      const { viewMode: vm, sceneData: sd, activeCameraId: cid } = stateRef.current;
      let activeCam: THREE.PerspectiveCamera = directorCam;
      let renderW = cw;
      let renderH = ch;
      let appliedRoll = 0;

      if (vm === "camera") {
        const c = sd.cameras.find((x) => x.id === cid) ?? sd.cameras[0];
        if (c) {
          const fitted = fitRect(cw, ch, aspectRatioValue(c.aspect));
          renderW = fitted.w;
          renderH = fitted.h;
          const sk = `${renderW}x${renderH}`;
          if (sk !== lastSizeKey) {
            lastSizeKey = sk;
            setFrameBox(fitted);
          }
          shotCam.fov = focalLengthToFov(c.focalMm, c.aspect);
          shotCam.aspect = aspectRatioValue(c.aspect);
          shotCam.updateProjectionMatrix();
          appliedRoll = THREE.MathUtils.degToRad(clampRoll(c.rollDeg));
          activeCam = shotCam;
        }
      } else {
        if (lastSizeKey !== "full") {
          lastSizeKey = "full";
          setFrameBox(null);
        }
        directorCam.aspect = cw / ch;
        directorCam.updateProjectionMatrix();
      }

      camGroup.visible = vm === "director";
      transformHelper.visible = vm === "director" && !!transform.object;
      renderer.setSize(renderW, renderH, false);

      const eng = engineRef.current;
      const pipEl = pipSlotRef.current;
      const showPipNow = vm === "director" && stateRef.current.showCamPip && !!pipEl && !!eng;

      if (!showPipNow) {
        // Apply Dutch angle roll cleanly for this frame, then restore so OrbitControls stays upright.
        if (appliedRoll !== 0) activeCam.rotateZ(appliedRoll);
        renderer.render(scene, activeCam);
        projectLabels(activeCam, renderW, renderH);
        if (appliedRoll !== 0) activeCam.rotateZ(-appliedRoll);
      } else {
        // Full Director View + pixel-sharp live Camera PiP rendered on the same WebGL context (0 extra contexts).
        renderer.autoClear = false;
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, renderW, renderH);
        renderer.clear();
        renderer.render(scene, directorCam);
        projectLabels(directorCam, renderW, renderH);

        const c = sd.cameras.find((x) => x.id === cid) ?? sd.cameras[0];
        if (c) {
          const cr = canvas.getBoundingClientRect();
          const sr = pipEl.getBoundingClientRect();
          const vx = Math.max(0, Math.round(sr.left - cr.left));
          const vw = Math.max(0, Math.min(renderW - vx, Math.round(sr.width)));
          const rawVy = Math.round(cr.height - (sr.top - cr.top) - sr.height);
          const vy = Math.max(0, rawVy);
          const vh = Math.max(0, Math.min(renderH - vy, Math.round(sr.height)));

          if (vw >= 16 && vh >= 16) {
            // Pull live dragged marker/target positions so moving camera or target updates the monitor at 60 FPS!
            const liveMarker = eng.camMarkers.get(c.id);
            const liveTarget = eng.targetHandles.get(c.id);
            const pipPosVec = liveMarker ? liveMarker.position.clone() : new THREE.Vector3(...c.position);
            let pipTargetVec: THREE.Vector3;
            if (liveTarget) {
              pipTargetVec = liveTarget.position.clone();
            } else {
              pipTargetVec = new THREE.Vector3(...c.target);
            }
            // If actively rotating the camera body itself, project aim down its rotated forward (-Z) ray.
            if (transform.object && transform.object.userData?.kind === "camera" && transform.object.userData?.id === c.id && transform.mode === "rotate") {
              const dist = Math.max(0.8, pipPosVec.distanceTo(pipTargetVec));
              const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(transform.object.quaternion).normalize();
              pipTargetVec = pipPosVec.clone().addScaledVector(fwd, dist);
            }

            pipCam.aspect = aspectRatioValue(c.aspect);
            pipCam.fov = focalLengthToFov(c.focalMm, c.aspect);
            pipCam.position.copy(pipPosVec);
            pipCam.lookAt(pipTargetVec);
            const pipRoll = THREE.MathUtils.degToRad(clampRoll(c.rollDeg));
            if (pipRoll !== 0) pipCam.rotateZ(pipRoll);
            pipCam.updateProjectionMatrix();

            const prevCamVis = camGroup.visible;
            const prevHelperVis = transformHelper.visible;
            const prevGridVis = grid.visible;
            const helperToggled: THREE.Object3D[] = [];
            camGroup.visible = false;
            transformHelper.visible = false;
            grid.visible = false;
            contentGroup.traverse((o) => {
              if (o.userData?.isHelper && o.visible) {
                o.visible = false;
                helperToggled.push(o);
              }
            });

            renderer.setScissorTest(true);
            renderer.setViewport(vx, vy, vw, vh);
            renderer.setScissor(vx, vy, vw, vh);
            renderer.clear();
            renderer.render(scene, pipCam);

            helperToggled.forEach((o) => { o.visible = true; });
            camGroup.visible = prevCamVis;
            transformHelper.visible = prevHelperVis;
            grid.visible = prevGridVis;
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, renderW, renderH);
          }
        }
        renderer.autoClear = true;
      }
    };

    const ro = new ResizeObserver(() => renderNow());
    ro.observe(wrap);

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      stepFlyControls();
      if (stateRef.current.viewMode === "director") orbit.update();
      else shotOrbit.update();
      renderNow();
    };
    tick();

    engineRef.current = {
      renderer,
      scene,
      directorCam,
      shotCam,
      pipCam,
      orbit,
      shotOrbit,
      transform,
      transformHelper,
      grid,
      ambient,
      keyLight,
      rimLight,
      fillLight,
      floor,
      contentGroup,
      camGroup,
      actorGroups: new Map(),
      propGroups: new Map(),
      camMarkers: new Map(),
      targetHandles: new Map(),
      renderNow,
      syncShotCamFromActive,
    };

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      shotOrbit.removeEventListener("end", commitShotPose);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      orbit.dispose();
      shotOrbit.dispose();
      transform.dispose();
      renderer.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync active controls & scene graph whenever React props change.
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    eng.orbit.enabled = viewMode === "director";
    eng.shotOrbit.enabled = viewMode === "camera";
    if (viewMode === "camera") eng.syncShotCamFromActive(false);

    const lp = LIGHT_PRESETS[sceneData.lightPreset];
    eng.scene.background = new THREE.Color(lp.bg);
    eng.renderer.setClearColor(lp.bg);
    eng.scene.fog = new THREE.Fog(lp.fog, 18, 56);
    eng.ambient.intensity = lp.ambient * sceneData.exposure;
    eng.keyLight.color = new THREE.Color(lp.key);
    eng.keyLight.intensity = lp.keyInt * sceneData.exposure;
    eng.rimLight.color = new THREE.Color(lp.rim);
    eng.rimLight.intensity = lp.rimInt * sceneData.exposure;
    eng.fillLight.color = new THREE.Color(lp.fill);
    (eng.floor.material as THREE.MeshStandardMaterial).color = new THREE.Color(lp.floor);
    eng.grid.visible = showGrid;

    eng.transform.setMode(selectedKind === "target" ? "translate" : gizmoMode);
    eng.transform.setTranslationSnap(snapEnabled ? 0.25 : null);
    eng.transform.setRotationSnap(snapEnabled ? THREE.MathUtils.degToRad(15) : null);
    eng.transform.setScaleSnap(snapEnabled ? 0.1 : null);

    eng.transform.detach();
    eng.contentGroup.clear();
    eng.camGroup.clear();
    eng.actorGroups.clear();
    eng.propGroups.clear();
    eng.camMarkers.clear();
    eng.targetHandles.clear();

    for (const act of sceneData.actors) {
      const mesh = buildMannequin(act);
      mesh.position.set(...act.position);
      mesh.rotation.y = act.rotationY;
      mesh.scale.setScalar(act.scale);
      mesh.visible = act.visible;
      eng.contentGroup.add(mesh);
      eng.actorGroups.set(act.id, mesh);
    }
    for (const prop of sceneData.props) {
      const mesh = buildPropMesh(prop);
      eng.contentGroup.add(mesh);
      eng.propGroups.set(prop.id, mesh);
    }
    for (const cam of sceneData.cameras) {
      const isAct = cam.id === activeCameraId;
      const marker = buildCameraMarker(cam, isAct);
      eng.camGroup.add(marker);
      eng.camMarkers.set(cam.id, marker);

      if (isAct && cam.visible) {
        const tgt = buildTargetHandle(cam);
        eng.camGroup.add(tgt);
        eng.targetHandles.set(cam.id, tgt);

        // Sight-line connecting active camera to its draggable Look Target.
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(...cam.position),
          new THREE.Vector3(...cam.target),
        ]);
        const sight = new THREE.Line(
          lineGeo,
          new THREE.LineDashedMaterial({ color: "#f59e0b", dashSize: 0.2, gapSize: 0.14, transparent: true, opacity: 0.72 }),
        );
        sight.computeLineDistances();
        eng.camGroup.add(sight);
      }
    }

    if (viewMode === "director" && selectedId && selectedKind) {
      const targetObj =
        selectedKind === "actor"
          ? eng.actorGroups.get(selectedId)
          : selectedKind === "prop"
            ? eng.propGroups.get(selectedId)
            : selectedKind === "target"
              ? eng.targetHandles.get(selectedId)
              : eng.camMarkers.get(selectedId);
      if (targetObj) eng.transform.attach(targetObj);
    }
  }, [sceneData, viewMode, activeCameraId, selectedId, selectedKind, gizmoMode, showGrid, snapEnabled]);

  useImperativeHandle(ref, () => ({
    snapAxis(axis) {
      const eng = engineRef.current;
      if (!eng) return;
      const t = eng.orbit.target.clone();
      const d = 6.5;
      const map: Record<ViewAxis, Vec3> = {
        "+x": [t.x + d, t.y, t.z],
        "-x": [t.x - d, t.y, t.z],
        "+y": [t.x, t.y + d, t.z + 0.01],
        "-y": [t.x, Math.max(0.2, t.y - d + 1.2), t.z + 0.01],
        "+z": [t.x, t.y, t.z + d],
        "-z": [t.x, t.y, t.z - d],
        reset: [3.4, 3.2, 6.2],
      };
      eng.directorCam.position.set(...map[axis]);
      if (axis === "reset") eng.orbit.target.set(0, 1.1, -0.4);
      eng.orbit.update();
    },

    getDirectorPose() {
      const eng = engineRef.current;
      if (!eng) return null;
      return {
        position: [r2(eng.directorCam.position.x), r2(eng.directorCam.position.y), r2(eng.directorCam.position.z)],
        target: [r2(eng.orbit.target.x), r2(eng.orbit.target.y), r2(eng.orbit.target.z)],
      };
    },

    captureCamera(cam, opts) {
      const eng = engineRef.current;
      if (!eng) return null;
      const { w, h } = exportDimensions(cam.aspect, opts?.longSide ?? 960);
      const prevCamVis = eng.camGroup.visible;
      const prevHelperVis = eng.transformHelper.visible;
      const prevGridVis = eng.grid.visible;
      const helperToggled: THREE.Object3D[] = [];
      eng.camGroup.visible = false;
      eng.transformHelper.visible = false;
      eng.grid.visible = !!opts?.showGuides;
      if (!opts?.showGuides) {
        eng.contentGroup.traverse((o) => {
          if (o.userData?.isHelper && o.visible) {
            o.visible = false;
            helperToggled.push(o);
          }
        });
      }

      const prevSize = new THREE.Vector2();
      eng.renderer.getSize(prevSize);
      eng.renderer.setSize(w, h, false);
      eng.shotCam.aspect = aspectRatioValue(cam.aspect);
      eng.shotCam.fov = focalLengthToFov(cam.focalMm, cam.aspect);
      eng.shotCam.position.set(...cam.position);
      eng.shotCam.lookAt(new THREE.Vector3(...cam.target));
      const rollRad = THREE.MathUtils.degToRad(clampRoll(cam.rollDeg));
      if (rollRad !== 0) eng.shotCam.rotateZ(rollRad);
      eng.shotCam.updateProjectionMatrix();
      eng.renderer.render(eng.scene, eng.shotCam);
      const dataUrl = eng.renderer.domElement.toDataURL("image/jpeg", 0.9);
      if (rollRad !== 0) eng.shotCam.rotateZ(-rollRad);

      helperToggled.forEach((o) => { o.visible = true; });
      eng.camGroup.visible = prevCamVis;
      eng.transformHelper.visible = prevHelperVis;
      eng.grid.visible = prevGridVis;
      eng.renderer.setSize(prevSize.x, prevSize.y, false);
      eng.renderNow();
      return dataUrl;
    },

    async recordABWebm(cam, durationSec = 2.4, onProgress) {
      const eng = engineRef.current;
      if (!eng) throw new Error("3D viewport not ready");
      if (!cam.poseA || !cam.poseB) throw new Error("Set Start A and End B poses on this camera first.");
      if (typeof MediaRecorder === "undefined") throw new Error("Browser MediaRecorder is unavailable.");

      const { w, h } = exportDimensions(cam.aspect, 960);
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const ctx = off.getContext("2d");
      if (!ctx) throw new Error("Could not create offscreen recording canvas.");

      const stream = off.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9") ? "video/webm;codecs=vp9" : "video/webm";
      const rec = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      const done = new Promise<Blob>((resolve, reject) => {
        rec.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
        rec.onerror = () => reject(new Error("WebM recording failed"));
      });

      const prevCamVis = eng.camGroup.visible;
      const prevHelperVis = eng.transformHelper.visible;
      const prevGridVis = eng.grid.visible;
      const helperToggled: THREE.Object3D[] = [];
      const prevSize = new THREE.Vector2();
      eng.renderer.getSize(prevSize);
      eng.camGroup.visible = false;
      eng.transformHelper.visible = false;
      eng.grid.visible = false;
      eng.contentGroup.traverse((o) => {
        if (o.userData?.isHelper && o.visible) {
          o.visible = false;
          helperToggled.push(o);
        }
      });
      eng.renderer.setSize(w, h, false);

      rec.start();
      const frames = Math.max(24, Math.round(durationSec * 30));
      try {
        for (let i = 0; i <= frames; i++) {
          const t = i / frames;
          const pose = interpolatePose(cam.poseA, cam.poseB, t);
          eng.shotCam.aspect = aspectRatioValue(cam.aspect);
          eng.shotCam.fov = focalLengthToFov(pose.focalMm, cam.aspect);
          eng.shotCam.position.set(...pose.position);
          eng.shotCam.lookAt(new THREE.Vector3(...pose.target));
          const rollRad = THREE.MathUtils.degToRad(clampRoll(pose.rollDeg));
          if (rollRad !== 0) eng.shotCam.rotateZ(rollRad);
          eng.shotCam.updateProjectionMatrix();
          eng.renderer.render(eng.scene, eng.shotCam);
          ctx.drawImage(eng.renderer.domElement, 0, 0, w, h);
          if (rollRad !== 0) eng.shotCam.rotateZ(-rollRad);
          onProgress?.(Math.round(t * 100));
          await new Promise((r) => setTimeout(r, 33));
        }
      } finally {
        rec.stop();
        helperToggled.forEach((o) => { o.visible = true; });
        eng.camGroup.visible = prevCamVis;
        eng.transformHelper.visible = prevHelperVis;
        eng.grid.visible = prevGridVis;
        eng.renderer.setSize(prevSize.x, prevSize.y, false);
        eng.renderNow();
      }
      return done;
    },
  }));

  const activeCam = sceneData.cameras.find((c) => c.id === activeCameraId) ?? sceneData.cameras[0];
  const dims = activeCam ? exportDimensions(activeCam.aspect, 960) : null;
  const pipLong = pipSize === "sm" ? 192 : pipSize === "lg" ? 344 : 264;
  const pipAspect = activeCam ? aspectRatioValue(activeCam.aspect) : 16 / 9;
  const pipW = pipAspect >= 1 ? pipLong : Math.round(pipLong * pipAspect);
  const pipH = pipAspect >= 1 ? Math.round(pipLong / pipAspect) : Math.min(280, pipLong);

  const onPipHeaderDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.stopPropagation();
    const wrap = wrapRef.current;
    if (!wrap) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { ...pipPos };
    pipDragRef.current = { dx: 0, dy: 0 };
    const onMove = (ev: PointerEvent) => {
      const maxX = Math.max(8, wrap.clientWidth - pipW - 10);
      const maxY = Math.max(8, wrap.clientHeight - pipH - 38);
      setPipPos({
        x: Math.max(8, Math.min(maxX, orig.x + (ev.clientX - startX))),
        y: Math.max(8, Math.min(maxY, orig.y + (ev.clientY - startY))),
      });
    };
    const onUp = () => {
      pipDragRef.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div ref={wrapRef} className="relative grid h-full w-full place-items-center overflow-hidden bg-[#06070d]">
      <div
        className={viewMode === "camera" && frameBox ? "relative overflow-hidden shadow-2xl ring-1 ring-white/25" : "relative h-full w-full"}
        style={viewMode === "camera" && frameBox ? { width: frameBox.w, height: frameBox.h } : undefined}
      >
        <canvas ref={canvasRef} className="block h-full w-full" />

        {/* Rule of Thirds overlay — fits exact matte frame in Camera View */}
        {showThirds && (
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute left-1/3 top-0 h-full w-px bg-white/25" />
            <div className="absolute left-2/3 top-0 h-full w-px bg-white/25" />
            <div className="absolute left-0 top-1/3 h-px w-full bg-white/25" />
            <div className="absolute left-0 top-2/3 h-px w-full bg-white/25" />
          </div>
        )}

        {/* Exact frame badge in Camera View */}
        {viewMode === "camera" && activeCam && dims && (
          <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-2 py-0.5 font-mono text-[9px] text-white/90 backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
            {activeCam.aspect} · {dims.w}×{dims.h} · {activeCam.focalMm}mm{clampRoll(activeCam.rollDeg) ? ` · ${clampRoll(activeCam.rollDeg)}°` : ""}
          </div>
        )}

        {/* Floating projected actor name badges (kept below PiP z-layer) */}
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {labels.map((l) =>
            l.visible ? (
              <button
                key={l.id}
                type="button"
                onClick={() => onSelect("actor", l.id)}
                style={{ left: l.x, top: l.y, borderColor: l.color }}
                className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full rounded-full border bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white shadow backdrop-blur transition hover:scale-105"
              >
                <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full" style={{ background: l.color }} />
                {l.label}
              </button>
            ) : null,
          )}
        </div>

        {/* Live real-time Picture-in-Picture Camera Monitor (rendered via GPU scissor on the same WebGL context) */}
        {viewMode === "director" && showCamPip && activeCam && (
          <div
            style={{ left: pipPos.x, top: pipPos.y, width: pipW + 2 }}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute z-20 overflow-hidden rounded-lg border border-amber-400/50 bg-[#0b0d14]/95 shadow-[0_14px_40px_rgba(0,0,0,0.65)] ring-1 ring-black/80"
          >
            <div
              onPointerDown={onPipHeaderDown}
              className="flex h-6 cursor-grab select-none items-center gap-1 border-b border-white/10 bg-[#10131e] px-1.5 text-[9px] text-white/90 active:cursor-grabbing"
              title="Drag to reposition live camera monitor"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.9)]" />
              <span className="min-w-0 flex-1 truncate font-semibold">{activeCam.label}</span>
              <span className="shrink-0 font-mono text-[8px] text-white/60">
                {activeCam.focalMm}mm · {activeCam.aspect}{clampRoll(activeCam.rollDeg) ? ` · ${clampRoll(activeCam.rollDeg)}°` : ""}
              </span>
              {sceneData.cameras.length > 1 && onCycleCamera && (
                <div className="flex items-center">
                  <button type="button" onClick={() => onCycleCamera(-1)} className="rounded p-0.5 text-white/65 hover:bg-white/10 hover:text-white" title="Previous camera"><ChevronLeft size={10} /></button>
                  <button type="button" onClick={() => onCycleCamera(1)} className="rounded p-0.5 text-white/65 hover:bg-white/10 hover:text-white" title="Next camera"><ChevronRight size={10} /></button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setPipSize((s) => (s === "sm" ? "md" : s === "md" ? "lg" : "sm"))}
                className="rounded px-1 font-mono text-[8px] uppercase text-white/65 hover:bg-white/10 hover:text-white"
                title="Cycle monitor size (S / M / L)"
              >
                {pipSize === "sm" ? "S" : pipSize === "md" ? "M" : "L"}
              </button>
              {onEnterCameraView && (
                <button type="button" onClick={onEnterCameraView} className="rounded p-0.5 text-white/65 hover:bg-white/10 hover:text-white" title="Expand to full Camera View"><Maximize2 size={9} /></button>
              )}
              {onToggleCamPip && (
                <button type="button" onClick={onToggleCamPip} className="rounded p-0.5 text-white/65 hover:bg-white/10 hover:text-white" title="Hide camera monitor"><X size={10} /></button>
              )}
            </div>
            {/* Transparent window interior — Three.js scissor renders live camera directly into this exact rect */}
            <div
              ref={pipSlotRef}
              onDoubleClick={() => onEnterCameraView?.()}
              style={{ width: pipW, height: pipH }}
              className="relative cursor-pointer bg-transparent"
              title="Double-click to enter full Camera View"
            >
              {showThirds && (
                <div className="pointer-events-none absolute inset-0">
                  <div className="absolute left-1/3 top-0 h-full w-px bg-white/25" />
                  <div className="absolute left-2/3 top-0 h-full w-px bg-white/25" />
                  <div className="absolute left-0 top-1/3 h-px w-full bg-white/25" />
                  <div className="absolute left-0 top-2/3 h-px w-full bg-white/25" />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
