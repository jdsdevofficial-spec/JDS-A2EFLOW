"use client";

import { ChevronLeft, ChevronRight, Maximize2, Sun, X } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  LIGHT_PRESETS,
  SPECIES_META,
  actorScaleVec,
  aspectRatioValue,
  clampRoll,
  exportDimensions,
  focalLengthToFov,
  sampleCameraMovePose,
  type ActorPose,
  type ActorSpecies,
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
  previewMove: (cam: PrevizCamera, durationSec?: number) => Promise<void>;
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

/** Small physical edge radii make the studio set read as crafted props, not sharp debug primitives. */
function softBoxGeometry(width: number, height: number, depth: number): THREE.BufferGeometry {
  const radius = Math.max(0.002, Math.min(width, height, depth) * 0.075);
  return new RoundedBoxGeometry(width, height, depth, 2, radius);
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

function addFloorCue(g: THREE.Group, color: string, radius: number) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius, radius + 0.045, 32),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.78 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.015;
  ring.userData.isHelper = true;
  g.add(ring);

  // Longer, brighter forward arrow along +Z so facing reads instantly in Director View.
  const shaft = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.015, radius * 0.65),
    new THREE.MeshBasicMaterial({ color: "#ffffff" }),
  );
  shaft.position.set(0, 0.02, radius + radius * 0.3);
  shaft.userData.isHelper = true;
  g.add(shaft);

  const arrow = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.24, 4),
    new THREE.MeshBasicMaterial({ color: "#ffffff" }),
  );
  arrow.rotation.x = Math.PI / 2;
  arrow.position.set(0, 0.02, radius + radius * 0.65 + 0.1);
  arrow.userData.isHelper = true;
  g.add(arrow);
}

function finalizeActorGroup(g: THREE.Group, actorId: string) {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.isHelper) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
    o.userData.kind = "actor";
    o.userData.id = actorId;
  });
}

function buildAnimalMesh(actor: PrevizActor, species: Exclude<ActorSpecies, "human">): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: actor.color, roughness: 0.46, metalness: 0.06 });
  const accentMat = new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.25, emissive: "#e2e8f0", emissiveIntensity: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.5 });

  if (species === "bird") {
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.28, 6, 12), mat);
    body.rotation.x = Math.PI / 2.2;
    body.position.set(0, 0.56, 0);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), mat);
    head.position.set(0, 0.72, 0.24);
    g.add(head);
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 6), accentMat);
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.71, 0.39);
    g.add(beak);
    const tail = new THREE.Mesh(softBoxGeometry(0.14, 0.04, 0.28), mat);
    tail.position.set(0, 0.52, -0.32);
    tail.rotation.x = 0.2;
    g.add(tail);
    const wingAngle = actor.pose === "fly" ? 0.25 : 1.05;
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(softBoxGeometry(0.55, 0.04, 0.22), mat);
      wing.position.set(s * 0.34, actor.pose === "fly" ? 0.68 : 0.55, 0.02);
      wing.rotation.z = s * wingAngle;
      g.add(wing);
      const featherMat = new THREE.MeshStandardMaterial({ color: actor.color, roughness: 0.76 });
      for (let i = 0; i < 4; i++) {
        const feather = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 7), featherMat);
        feather.scale.set(0.55, 0.55, 1.7);
        feather.position.set(s * (0.24 + i * 0.09), 0.52 - i * 0.035, -0.04 - i * 0.04);
        feather.rotation.y = s * -0.24;
        g.add(feather);
      }
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), accentMat);
      eye.position.set(s * 0.065, 0.75, 0.31);
      g.add(eye);
    }
    for (const s of [-0.06, 0.06]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 6), darkMat);
      leg.position.set(s, 0.21, 0);
      g.add(leg);
    }
    addFloorCue(g, actor.color, 0.34);
    finalizeActorGroup(g, actor.id);
    return g;
  }

  // Quadruped proportions tuned per species (facing +Z, tail on -Z).
  const spec =
    species === "horse" ? { bw: 0.44, bh: 0.48, bl: 1.25, legH: 0.85, legR: 0.065, neckH: 0.65, headR: 0.16, snoutL: 0.3, earH: 0.14, tailL: 0.65 }
      : species === "bear" ? { bw: 0.58, bh: 0.54, bl: 1.05, legH: 0.46, legR: 0.11, neckH: 0.16, headR: 0.22, snoutL: 0.22, earH: 0.09, tailL: 0.16 }
        : species === "dragon" ? { bw: 0.62, bh: 0.58, bl: 1.4, legH: 0.68, legR: 0.1, neckH: 0.75, headR: 0.22, snoutL: 0.38, earH: 0.28, tailL: 1.2 }
          : species === "cat" ? { bw: 0.2, bh: 0.2, bl: 0.5, legH: 0.26, legR: 0.032, neckH: 0.1, headR: 0.105, snoutL: 0.09, earH: 0.08, tailL: 0.42 }
            : { bw: 0.28, bh: 0.27, bl: 0.68, legH: 0.36, legR: 0.044, neckH: 0.14, headR: 0.125, snoutL: 0.18, earH: 0.1, tailL: 0.36 }; // dog

  const bodyY = actor.pose === "sit" ? spec.legH * 0.55 + spec.bh * 0.42 : spec.legH + spec.bh * 0.42;
  const body = new THREE.Mesh(softBoxGeometry(spec.bw, spec.bh, spec.bl), mat);
  body.position.set(0, bodyY, 0);
  if (actor.pose === "sit") body.rotation.x = -0.35;
  g.add(body);

  // Legs
  const lx = spec.bw * 0.35;
  const lz = spec.bl * 0.36;
  const legSwing = actor.pose === "walk" ? 0.32 : 0;
  [
    [-lx, lz, legSwing],
    [lx, lz, -legSwing],
    [-lx, -lz, -legSwing],
    [lx, -lz, legSwing],
  ].forEach(([x, z, rot], i) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(spec.legR, spec.legR * 0.85, spec.legH, 8), mat);
    leg.position.set(x, spec.legH * 0.5, z);
    leg.rotation.x = actor.pose === "sit" && i >= 2 ? 1.25 : rot;
    g.add(leg);
  });

  // Neck + Head + unmistakable snout & luminous eyes on +Z
  const neckY = bodyY + spec.bh * 0.28 + spec.neckH * 0.38;
  const neckZ = spec.bl * 0.44;
  if (spec.neckH > 0.2) {
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(spec.headR * 0.72, spec.headR * 0.95, spec.neckH, 10), mat);
    neck.position.set(0, neckY, neckZ);
    neck.rotation.x = 0.28;
    g.add(neck);
  }
  const headY = bodyY + spec.bh * 0.32 + spec.neckH * 0.78;
  const headZ = spec.bl * 0.52 + (spec.neckH > 0.2 ? 0.14 : 0.04);
  const head = new THREE.Mesh(new THREE.SphereGeometry(spec.headR, 14, 14), mat);
  head.position.set(0, headY, headZ);
  g.add(head);

  const snout = new THREE.Mesh(softBoxGeometry(spec.headR * 0.95, spec.headR * 0.7, spec.snoutL), mat);
  snout.position.set(0, headY - spec.headR * 0.16, headZ + spec.headR * 0.75 + spec.snoutL * 0.3);
  g.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(spec.headR * 0.22, 8, 8), darkMat);
  nose.position.set(0, headY - spec.headR * 0.08, headZ + spec.headR * 0.8 + spec.snoutL * 0.75);
  g.add(nose);

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(spec.headR * 0.16, 8, 8), accentMat);
    eye.position.set(s * spec.headR * 0.48, headY + spec.headR * 0.18, headZ + spec.headR * 0.76);
    g.add(eye);
    const ear = new THREE.Mesh(
      species === "bear" ? new THREE.SphereGeometry(spec.earH * 0.65, 8, 8) : new THREE.ConeGeometry(spec.earH * 0.42, spec.earH, 6),
      mat,
    );
    ear.position.set(s * spec.headR * 0.58, headY + spec.headR * 0.85, headZ - spec.headR * 0.08);
    g.add(ear);
  }

  // Tail on -Z (opposite facing direction).
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(spec.legR * 0.35, spec.legR * 0.6, spec.tailL, 8), mat);
  tail.position.set(0, bodyY + (species === "horse" ? -0.1 : 0.06), -(spec.bl * 0.5 + spec.tailL * 0.3));
  tail.rotation.x = species === "horse" ? -0.35 : -1.05;
  g.add(tail);

  // Species-specific silhouette cues turn the shared quadruped rig into readable characters.
  if (species === "horse") {
    const maneMat = new THREE.MeshStandardMaterial({ color: "#292018", roughness: 0.9 });
    for (let i = 0; i < 6; i++) {
      const lock = new THREE.Mesh(new THREE.SphereGeometry(spec.headR * 0.48, 8, 7), maneMat);
      lock.scale.set(0.62, 1.15, 1.25);
      lock.position.set(0, neckY + spec.neckH * 0.22 - i * 0.07, neckZ - 0.06 + i * 0.09);
      g.add(lock);
    }
    const forelock = new THREE.Mesh(new THREE.SphereGeometry(spec.headR * 0.46, 8, 7), maneMat);
    forelock.position.set(0, headY + spec.headR * 0.8, headZ - 0.02);
    g.add(forelock);
    for (const x of [-lx, lx]) for (const z of [-lz, lz]) {
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(spec.legR * 1.15, spec.legR * 1.35, 0.11, 8), darkMat);
      hoof.position.set(x, 0.04, z);
      g.add(hoof);
    }
  } else if (species === "dog" || species === "cat") {
    const pawMat = new THREE.MeshStandardMaterial({ color: species === "cat" ? "#d6d3d1" : actor.color, roughness: 0.72 });
    for (const x of [-lx, lx]) for (const z of [-lz, lz]) {
      const paw = new THREE.Mesh(new THREE.SphereGeometry(species === "cat" ? 0.065 : 0.085, 10, 8), pawMat);
      paw.scale.set(1.15, 0.58, 1.2);
      paw.position.set(x, 0.055, z + (z > 0 ? 0.025 : -0.015));
      g.add(paw);
    }
    if (species === "dog") {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(spec.headR * 0.82, spec.headR * 0.12, 8, 16), new THREE.MeshStandardMaterial({ color: "#f59e0b", metalness: 0.25, roughness: 0.5 }));
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, neckY - spec.neckH * 0.2, neckZ - 0.04);
      g.add(collar);
    } else {
      const whiskerMat = new THREE.MeshStandardMaterial({ color: "#f5f5f4", roughness: 0.8 });
      for (const side of [-1, 1]) for (let i = 0; i < 2; i++) {
        const whisker = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.16, 5), whiskerMat);
        whisker.position.set(side * spec.headR * 0.8, headY - spec.headR * (0.15 + i * 0.12), headZ + spec.headR * 0.55);
        whisker.rotation.z = side * (0.2 + i * 0.16);
        whisker.rotation.x = Math.PI / 2;
        g.add(whisker);
      }
      const bib = new THREE.Mesh(new THREE.SphereGeometry(spec.headR * 0.65, 9, 8), pawMat);
      bib.scale.set(0.75, 1.1, 0.55);
      bib.position.set(0, neckY - 0.02, neckZ + 0.04);
      g.add(bib);
    }
  } else if (species === "bear") {
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(spec.headR * 0.48, 10, 8), new THREE.MeshStandardMaterial({ color: "#b08968", roughness: 0.9 }));
    muzzle.scale.set(1.15, 0.75, 0.85);
    muzzle.position.set(0, headY - spec.headR * 0.24, headZ + spec.headR * 0.82);
    g.add(muzzle);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), new THREE.MeshStandardMaterial({ color: "#c4a484", roughness: 0.92 }));
    belly.scale.set(spec.bw * 0.36, spec.bh * 0.34, spec.bl * 0.37);
    belly.position.set(0, bodyY, spec.bl * 0.08);
    g.add(belly);
  }

  // Dragon wings are sculpted membranes with raised leading edges and visible supporting spars.
  if (species === "dragon") {
    const membraneMat = new THREE.MeshStandardMaterial({ color: actor.color, roughness: 0.75, side: THREE.DoubleSide });
    const ridgeMat = new THREE.MeshStandardMaterial({ color: "#451a03", roughness: 0.72 });
    for (const side of [-1, 1]) {
      const v: [number, number, number][] = [
        [side * 0.2, bodyY + 0.28, 0.12], [side * 0.7, bodyY + 0.5, 0.02],
        [side * 1.18, bodyY + 0.38, -0.46], [side * 0.78, bodyY + 0.08, -0.52],
        [side * 0.34, bodyY + 0.1, -0.24],
      ];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(v.flat(), 3));
      geo.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4]);
      geo.computeVertexNormals();
      g.add(new THREE.Mesh(geo, membraneMat));
      for (const [a, b] of [[0, 1], [1, 2], [1, 3], [0, 4]] as const) {
        const p = new THREE.Vector3(...v[a]);
        const q = new THREE.Vector3(...v[b]);
        const delta = q.clone().sub(p);
        const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, delta.length(), 6), ridgeMat);
        spar.position.copy(p.add(q).multiplyScalar(0.5));
        spar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
        g.add(spar);
      }
      for (let i = 0; i < 5; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.17, 5), ridgeMat);
        spike.position.set(side * (0.14 + i * 0.08), bodyY + spec.bh * 0.55, -spec.bl * 0.34 + i * 0.14);
        spike.rotation.z = Math.PI;
        g.add(spike);
      }
    }
  }

  addFloorCue(g, actor.color, Math.max(0.32, spec.bl * 0.52));
  finalizeActorGroup(g, actor.id);
  return g;
}

const pillTexCache = new Map<string, THREE.CanvasTexture>();
function getPillTexture(color: string): THREE.CanvasTexture {
  const existing = pillTexCache.get(color);
  if (existing) return existing;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, c.width, c.height);
    // Crisp white stripes so 3D camera parallax & rotation read accurately without limbs.
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    for (let y = 26; y < 236; y += 36) ctx.fillRect(0, y, c.width, 10);
    // Vertical seam stripe on the back (-Z) to differentiate front vs rear in orbits.
    ctx.fillStyle = "rgba(15,23,42,0.55)";
    ctx.fillRect(58, 0, 12, c.height);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  pillTexCache.set(color, tex);
  return tex;
}

/** Seedance 2.5 "pill pipeline" silhouette: striped bodyless capsule + white forward eye dot. */
function buildPillMesh(actor: PrevizActor): THREE.Group {
  const g = new THREE.Group();
  const species = actor.species ?? "human";
  const isQuad = species === "dog" || species === "cat" || species === "horse" || species === "bear" || species === "dragon";
  const radius = species === "cat" ? 0.14 : species === "dog" ? 0.18 : species === "bird" ? 0.16 : isQuad ? 0.28 : 0.24;
  const len = species === "cat" ? 0.34 : species === "dog" ? 0.44 : species === "bird" ? 0.36 : isQuad ? 0.72 : 1.24;
  const mat = new THREE.MeshStandardMaterial({ map: getPillTexture(actor.color), roughness: 0.38, metalness: 0.08 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(radius, len, 10, 20), mat);
  if (isQuad || species === "bird") {
    body.rotation.x = Math.PI / 2;
    body.position.y = radius + 0.32;
  } else {
    body.position.y = radius + len * 0.5;
  }
  g.add(body);

  // Unmistakable bright white facing dot on +Z (matches pill pipeline spec).
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.36, 12, 12),
    new THREE.MeshBasicMaterial({ color: "#ffffff" }),
  );
  if (isQuad || species === "bird") {
    dot.position.set(0, radius + 0.36, len * 0.5 + radius * 0.78);
  } else {
    dot.position.set(0, radius + len * 0.86, radius * 0.84);
  }
  g.add(dot);

  addFloorCue(g, actor.color, Math.max(0.32, radius * 1.45));
  finalizeActorGroup(g, actor.id);
  return g;
}

function buildActorMesh(actor: PrevizActor, pillMode = false): THREE.Group {
  if (pillMode) return buildPillMesh(actor);
  const species = actor.species ?? "human";
  if (species !== "human") return buildAnimalMesh(actor, species);
  return buildMannequin(actor);
}

function buildMannequin(actor: PrevizActor): THREE.Group {
  const g = new THREE.Group();
  g.userData = { kind: "actor", id: actor.id };
  const mat = new THREE.MeshStandardMaterial({ color: actor.color, roughness: 0.42, metalness: 0.1 });
  const frontMat = new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.2, metalness: 0.15, emissive: "#e2e8f0", emissiveIntensity: 0.32 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.55 });

  const pelvis = new THREE.Mesh(softBoxGeometry(0.32, 0.14, 0.19), mat);
  pelvis.position.y = 0.9;
  g.add(pelvis);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.52, 12), mat);
  torso.position.y = 1.24;
  g.add(torso);

  // Raised high-contrast chest emblem on +Z so front vs back is obvious from every camera angle.
  const chestPlate = new THREE.Mesh(softBoxGeometry(0.19, 0.14, 0.045), frontMat);
  chestPlate.position.set(0, 1.32, 0.17);
  g.add(chestPlate);
  const collar = new THREE.Mesh(softBoxGeometry(0.2, 0.065, 0.055), frontMat);
  collar.position.set(0, 1.53, 0.09);
  g.add(collar);
  const belt = new THREE.Mesh(softBoxGeometry(0.34, 0.055, 0.205), shoeMat);
  belt.position.set(0, 0.84, 0);
  g.add(belt);
  const buckle = new THREE.Mesh(softBoxGeometry(0.07, 0.07, 0.025), new THREE.MeshStandardMaterial({ color: "#fbbf24", metalness: 0.75, roughness: 0.28 }));
  buckle.position.set(0, 0.84, 0.115);
  g.add(buckle);
  const buttons = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), shoeMat);
    button.position.set(0, 1.42 - i * 0.085, 0.17);
    buttons.add(button);
  }
  g.add(buttons);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 16), mat);
  head.position.y = 1.66;
  g.add(head);

  // Bright wrap-around eye visor bar across +Z of head (replaces the subtle dark cone).
  const visor = new THREE.Mesh(softBoxGeometry(0.2, 0.055, 0.09), frontMat);
  visor.position.set(0, 1.67, 0.115);
  g.add(visor);

  const armGeo = new THREE.CapsuleGeometry(0.048, 0.42, 4, 8);
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.24, 1.44, 0);
  const leftArm = new THREE.Mesh(armGeo, mat);
  leftArm.position.y = -0.22;
  const leftCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 10), frontMat);
  leftCuff.position.y = -0.41;
  const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 9), shoeMat);
  leftHand.scale.set(0.86, 0.76, 0.7);
  leftHand.position.set(0, -0.49, 0.018);
  leftArmPivot.add(leftArm, leftCuff, leftHand);
  g.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.24, 1.44, 0);
  const rightArm = new THREE.Mesh(armGeo, mat);
  rightArm.position.y = -0.22;
  const rightCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 10), frontMat);
  rightCuff.position.y = -0.41;
  const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 9), shoeMat);
  rightHand.scale.set(0.86, 0.76, 0.7);
  rightHand.position.set(0, -0.49, 0.018);
  rightArmPivot.add(rightArm, rightCuff, rightHand);
  g.add(rightArmPivot);

  const legGeo = new THREE.CapsuleGeometry(0.06, 0.6, 4, 8);
  const shoeGeo = softBoxGeometry(0.095, 0.07, 0.2);
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.1, 0.86, 0);
  const leftLeg = new THREE.Mesh(legGeo, mat);
  leftLeg.position.y = -0.39;
  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.position.set(0, -0.78, 0.06);
  leftLegPivot.add(leftLeg, leftShoe);
  g.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.1, 0.86, 0);
  const rightLeg = new THREE.Mesh(legGeo, mat);
  rightLeg.position.y = -0.39;
  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rightShoe.position.set(0, -0.78, 0.06);
  rightLegPivot.add(rightLeg, rightShoe);
  g.add(rightLegPivot);

  addFloorCue(g, actor.color, 0.34);

  applyPose(actor.pose, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot, pelvis, torso, head, chestPlate, collar, belt, buckle, buttons);
  finalizeActorGroup(g, actor.id);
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
  chestPlate: THREE.Mesh,
  collar: THREE.Mesh,
  belt: THREE.Mesh,
  buckle: THREE.Mesh,
  buttons: THREE.Group,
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
    chestPlate.position.y = 0.98;
    collar.position.y = 1.19;
    belt.position.y = 0.5;
    buckle.position.y = 0.5;
    buttons.position.y = -0.34;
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

// Shared prop materials (built once; safe to reuse across prop rebuilds).
const PROP_WHEEL_MAT = new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.85 });
const PROP_TRUNK_MAT = new THREE.MeshStandardMaterial({ color: "#78350f", roughness: 0.9 });
const PROP_GLASS_MAT = new THREE.MeshStandardMaterial({ color: "#bae6fd", roughness: 0.15, metalness: 0.5, emissive: "#0ea5e9", emissiveIntensity: 0.18, transparent: true, opacity: 0.55 });
const PROP_WINDOW_LIT_MAT = new THREE.MeshStandardMaterial({ color: "#fde68a", emissive: "#f59e0b", emissiveIntensity: 0.7, roughness: 0.4 });
const PROP_WINDOW_DARK_MAT = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.3 });
const PROP_CABLE_MAT = new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.5, metalness: 0.6 });
const PROP_DARK_MAT = new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.7 });

function buildPropMesh(prop: PrevizProp): THREE.Group {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({
    color: prop.color,
    roughness: 0.65,
    metalness: 0.2,
    emissive: prop.emissive ? new THREE.Color(prop.emissive) : new THREE.Color("#000000"),
    emissiveIntensity: prop.emissive ? 0.18 : 0,
  });
  const lightColor = prop.light?.color ?? prop.emissive ?? "#fde68a";
  let emitter: Vec3 = [0, 0, 0];

  if (prop.shape === "arch") {
    const frameMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.45, metalness: 0.45 });
    const glowMat = new THREE.MeshBasicMaterial({ color: prop.emissive ?? "#7dd3fc" });
    const back = new THREE.Mesh(softBoxGeometry(1, 1, 0.14), frameMat);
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
      const strip = new THREE.Mesh(softBoxGeometry(0.025, 0.88, 0.04), glowMat);
      strip.position.set(side, 0, 0.1);
      g.add(strip);
    }
  } else if (prop.shape === "cylinder") {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 24), baseMat));
  } else if (prop.shape === "table") {
    const top = new THREE.Mesh(softBoxGeometry(1, 0.16, 1), baseMat);
    top.position.y = 0.42;
    g.add(top);
    const stem = new THREE.Mesh(softBoxGeometry(0.75, 0.84, 0.75), baseMat);
    stem.position.y = -0.08;
    g.add(stem);
  } else if (prop.shape === "crate") {
    const box = new THREE.Mesh(softBoxGeometry(1, 1, 1), baseMat);
    g.add(box);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(softBoxGeometry(1.01, 1.01, 1.01)),
      new THREE.LineBasicMaterial({ color: "#94a3b8", transparent: true, opacity: 0.4 }),
    );
    g.add(edges);
  } else if (prop.shape === "lamp") {
    // Standing practical lamp: weighted base, pole, cone shade, glowing bulb.
    const metal = new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.45, metalness: 0.55 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.07, 16), metal);
    base.position.y = -0.465;
    g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.78, 10), metal);
    pole.position.y = -0.05;
    g.add(pole);
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.3, 0.26, 18, 1, true),
      new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.55, side: THREE.DoubleSide }),
    );
    shade.position.y = 0.37;
    g.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), new THREE.MeshBasicMaterial({ color: lightColor }));
    bulb.position.y = 0.24;
    g.add(bulb);
    emitter = [0, 0.24, 0];
  } else if (prop.shape === "neon") {
    // Neon tube: bright capsule with dark end caps.
    const tube = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.09, 0.9, 6, 12),
      new THREE.MeshBasicMaterial({ color: lightColor }),
    );
    tube.rotation.z = Math.PI / 2;
    g.add(tube);
    const capMat = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.4, metalness: 0.6 });
    for (const side of [-0.53, 0.53]) {
      const cap = new THREE.Mesh(softBoxGeometry(0.08, 0.22, 0.16), capMat);
      cap.position.x = side;
      g.add(cap);
    }
    emitter = [0, 0, 0];
  } else if (prop.shape === "bulb") {
    // Hanging bare bulb: cord, socket, glowing globe.
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.5, 6),
      new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.7 }),
    );
    cord.position.y = 0.25;
    g.add(cord);
    const socket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.056, 0.09, 10),
      new THREE.MeshStandardMaterial({ color: "#94a3b8", roughness: 0.35, metalness: 0.7 }),
    );
    socket.position.y = -0.02;
    g.add(socket);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 14), new THREE.MeshBasicMaterial({ color: lightColor }));
    globe.position.y = -0.17;
    g.add(globe);
    emitter = [0, -0.17, 0];
  } else if (prop.shape === "tree") {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.5, 10), PROP_TRUNK_MAT);
    trunk.position.y = -0.25;
    g.add(trunk);
    const canopyMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.85 });
    const blobs: [number, number, number, number][] = [
      [0, 0.16, 0, 0.34],
      [-0.17, 0.02, 0.08, 0.24],
      [0.18, 0.05, -0.07, 0.22],
      [0.03, 0.35, -0.1, 0.2],
    ];
    for (const [x, y, z, r] of blobs) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), canopyMat);
      s.position.set(x, y, z);
      g.add(s);
    }
  } else if (prop.shape === "oak-tree") {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.58, 9), PROP_TRUNK_MAT);
    trunk.position.y = -0.2;
    g.add(trunk);
    const branchMat = new THREE.MeshStandardMaterial({ color: "#854d0e", roughness: 0.9 });
    for (const [x, z, tilt] of [[-0.18, 0, -0.5], [0.16, 0.05, 0.5], [0, -0.16, 0.15]] as const) {
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.07, 0.4, 7), branchMat);
      branch.position.set(x / 2, 0.02, z / 2);
      branch.rotation.z = tilt;
      g.add(branch);
    }
    const crown = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.88, flatShading: true });
    for (const [x, y, z, r] of [[0, 0.2, 0, 0.34], [-0.25, 0.12, 0.06, 0.25], [0.23, 0.13, -0.04, 0.26], [0.02, 0.34, -0.18, 0.23], [-0.1, 0.28, 0.2, 0.22]] as const) {
      const cluster = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), crown);
      cluster.position.set(x, y, z);
      g.add(cluster);
    }
  } else if (prop.shape === "birch") {
    const bark = new THREE.MeshStandardMaterial({ color: "#e7e5e4", roughness: 0.92 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 0.96, 9), bark);
    trunk.position.y = 0;
    g.add(trunk);
    const barkMark = new THREE.MeshStandardMaterial({ color: "#292524", roughness: 1 });
    for (let i = 0; i < 7; i++) {
      const mark = new THREE.Mesh(softBoxGeometry(0.11, 0.018, 0.012), barkMark);
      mark.position.set(i % 2 ? 0.025 : -0.02, -0.38 + i * 0.115, 0.055);
      mark.rotation.y = (i % 2 ? 1 : -1) * 0.12;
      g.add(mark);
    }
    const leaves = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.9, flatShading: true });
    for (const [x, y, z, r] of [[0, 0.32, 0, 0.25], [-0.13, 0.15, 0.04, 0.19], [0.14, 0.19, -0.03, 0.19], [0, 0.48, -0.1, 0.18]] as const) {
      const cluster = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaves);
      cluster.position.set(x, y, z);
      cluster.scale.set(0.82, 1.25, 0.82);
      g.add(cluster);
    }
  } else if (prop.shape === "willow") {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.7, 9), PROP_TRUNK_MAT);
    trunk.position.y = -0.12;
    g.add(trunk);
    const crown = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.92, flatShading: true });
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.39, 12, 9), crown);
    canopy.scale.set(1.15, 0.55, 1.1);
    canopy.position.y = 0.28;
    g.add(canopy);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const length = 0.28 + (i % 3) * 0.08;
      const strand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), crown);
      strand.scale.set(0.78, 2.9 + (i % 2), 0.78);
      strand.position.set(Math.cos(angle) * 0.36, 0.03 - length * 0.48, Math.sin(angle) * 0.36);
      g.add(strand);
    }
  } else if (prop.shape === "pine") {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.32, 8), PROP_TRUNK_MAT);
    trunk.position.y = -0.34;
    g.add(trunk);
    const tierMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.85 });
    const tiers: [number, number, number][] = [
      [-0.08, 0.36, 0.34],
      [0.12, 0.28, 0.3],
      [0.32, 0.19, 0.26],
    ];
    for (const [y, r, h] of tiers) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 10), tierMat);
      cone.position.y = y;
      g.add(cone);
    }
  } else if (prop.shape === "palm") {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.8, 8), PROP_TRUNK_MAT);
    trunk.position.y = -0.1;
    trunk.rotation.z = 0.1;
    g.add(trunk);
    const leafMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.8 });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const frond = new THREE.Mesh(softBoxGeometry(0.44, 0.03, 0.13), leafMat);
      frond.position.set(Math.cos(a) * 0.2, 0.32, Math.sin(a) * 0.2);
      frond.rotation.y = -a;
      frond.rotation.z = 0.4;
      g.add(frond);
    }
  } else if (prop.shape === "mountain" || prop.shape === "mountain-range") {
    const stone = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.96, flatShading: true });
    const snow = new THREE.MeshStandardMaterial({ color: "#e2e8f0", roughness: 0.9, flatShading: true });
    const peaks = prop.shape === "mountain" ? [[0, 0, 0.98, 0.64]] : [[-0.35, -0.02, 0.72, 0.42], [0, -0.04, 1, 0.61], [0.34, 0.03, 0.67, 0.4], [-0.1, 0.25, 0.48, 0.28]];
    for (const [x, z, height, radius] of peaks) {
      const peak = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 5, 1), stone);
      peak.position.set(x, -0.5 + height / 2, z);
      peak.rotation.y = (x + z) * 1.8;
      g.add(peak);
      const capHeight = height * 0.27;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.36, capHeight, 5, 1), snow);
      cap.position.set(x, -0.5 + height - capHeight * 0.38, z);
      cap.rotation.y = peak.rotation.y;
      g.add(cap);
    }
    const foothill = new THREE.Mesh(new THREE.DodecahedronGeometry(0.44, 1), stone);
    foothill.scale.set(1.2, 0.45, 0.85);
    foothill.position.set(0, -0.38, 0.12);
    g.add(foothill);
  } else if (prop.shape === "bush") {
    const mat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.9 });
    const blobs: [number, number, number, number][] = [
      [0, -0.14, 0, 0.3],
      [0.2, -0.2, 0.1, 0.22],
      [-0.2, -0.22, -0.08, 0.2],
      [0.02, -0.05, -0.18, 0.2],
    ];
    for (const [x, y, z, r] of blobs) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
      s.position.set(x, y, z);
      g.add(s);
    }
  } else if (prop.shape === "rock") {
    const mat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.95, flatShading: true });
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48), mat);
    rock.scale.set(1, 0.78, 1.15);
    rock.position.y = -0.08;
    rock.rotation.y = 0.6;
    g.add(rock);
  } else if (prop.shape === "flower") {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.4, 6), PROP_TRUNK_MAT);
    stem.position.y = -0.3;
    g.add(stem);
    const petalMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.7 });
    const headY = -0.06;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), petalMat);
      petal.position.set(Math.cos(a) * 0.1, headY, Math.sin(a) * 0.1);
      petal.scale.set(1.3, 0.6, 1);
      petal.rotation.y = -a;
      g.add(petal);
    }
    const center = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      new THREE.MeshStandardMaterial({ color: "#facc15", emissive: "#eab308", emissiveIntensity: 0.3, roughness: 0.6 }),
    );
    center.position.y = headY + 0.02;
    g.add(center);
  } else if (prop.shape === "car") {
    const bodyMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.35, metalness: 0.45 });
    const body = new THREE.Mesh(softBoxGeometry(1, 0.28, 0.44), bodyMat);
    body.position.y = -0.16;
    g.add(body);
    // Hollow cabin — roof, corner pillars and translucent window panes so a
    // seated figure placed inside reads through the glass.
    const roof = new THREE.Mesh(softBoxGeometry(0.5, 0.045, 0.42), bodyMat);
    roof.position.set(-0.04, 0.15, 0);
    g.add(roof);
    for (const px of [-0.27, 0.19]) {
      for (const pz of [-0.19, 0.19]) {
        const pillar = new THREE.Mesh(softBoxGeometry(0.045, 0.148, 0.04), bodyMat);
        pillar.position.set(px, 0.054, pz);
        g.add(pillar);
      }
    }
    for (const pz of [-0.19, 0.19]) {
      const pane = new THREE.Mesh(softBoxGeometry(0.41, 0.13, 0.015), PROP_GLASS_MAT);
      pane.position.set(-0.04, 0.06, pz);
      g.add(pane);
    }
    for (const px of [-0.27, 0.19]) {
      const pane = new THREE.Mesh(softBoxGeometry(0.015, 0.13, 0.34), PROP_GLASS_MAT);
      pane.position.set(px, 0.06, 0);
      g.add(pane);
    }
    // Fully blocked-out, visible sedan cabin: floor, front/rear seating, door cards,
    // dashboard, steering column/wheel, center console, shifter, pedals and rear-view mirror.
    const cabin = new THREE.MeshStandardMaterial({ color: "#111827", roughness: 0.86 });
    const upholstery = new THREE.MeshStandardMaterial({ color: "#292524", roughness: 0.94 });
    const stitch = new THREE.MeshStandardMaterial({ color: "#78716c", roughness: 0.88 });
    const trim = new THREE.MeshStandardMaterial({ color: "#64748b", roughness: 0.42, metalness: 0.62 });
    const display = new THREE.MeshStandardMaterial({ color: "#0c4a6e", emissive: "#0284c7", emissiveIntensity: 0.72, roughness: 0.34 });
    const floor = new THREE.Mesh(softBoxGeometry(0.44, 0.028, 0.33), cabin);
    floor.position.set(-0.04, -0.115, 0);
    g.add(floor);
    // Two front bucket seats with backs, cushions, headrests, and center armrest.
    for (const side of [-0.087, 0.087]) {
      const cushion = new THREE.Mesh(softBoxGeometry(0.14, 0.038, 0.125), upholstery);
      cushion.position.set(-0.005, -0.075, side);
      g.add(cushion);
      const back = new THREE.Mesh(softBoxGeometry(0.043, 0.155, 0.125), upholstery);
      back.position.set(-0.075, -0.005, side);
      back.rotation.z = -0.08;
      g.add(back);
      const headrest = new THREE.Mesh(softBoxGeometry(0.05, 0.055, 0.085), upholstery);
      headrest.position.set(-0.087, 0.095, side);
      g.add(headrest);
      const seatInset = new THREE.Mesh(softBoxGeometry(0.105, 0.008, 0.012), stitch);
      seatInset.position.set(-0.005, -0.053, side + (side > 0 ? -0.055 : 0.055));
      g.add(seatInset);
    }
    const rearCushion = new THREE.Mesh(softBoxGeometry(0.095, 0.035, 0.27), upholstery);
    rearCushion.position.set(-0.205, -0.075, 0);
    g.add(rearCushion);
    const rearBack = new THREE.Mesh(softBoxGeometry(0.035, 0.12, 0.27), upholstery);
    rearBack.position.set(-0.244, -0.018, 0);
    g.add(rearBack);
    const dashboard = new THREE.Mesh(softBoxGeometry(0.075, 0.09, 0.34), cabin);
    dashboard.position.set(0.145, -0.022, 0);
    g.add(dashboard);
    const instrumentHood = new THREE.Mesh(softBoxGeometry(0.045, 0.045, 0.13), cabin);
    instrumentHood.position.set(0.095, 0.015, 0.09);
    g.add(instrumentHood);
    const instrumentScreen = new THREE.Mesh(softBoxGeometry(0.012, 0.027, 0.09), display);
    instrumentScreen.position.set(0.071, 0.017, 0.09);
    g.add(instrumentScreen);
    const centerScreen = new THREE.Mesh(softBoxGeometry(0.018, 0.04, 0.07), display);
    centerScreen.position.set(0.095, -0.005, -0.015);
    g.add(centerScreen);
    for (const z of [-0.075, 0.075]) {
      const vent = new THREE.Mesh(softBoxGeometry(0.014, 0.02, 0.045), trim);
      vent.position.set(0.09, -0.025, z);
      g.add(vent);
    }
    // Wheel plane is across the cabin (YZ); the wheel is on the driver's side.
    const steeringColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.085, 9), trim);
    steeringColumn.rotation.z = Math.PI / 2;
    steeringColumn.position.set(0.065, -0.004, 0.085);
    g.add(steeringColumn);
    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 8, 20), new THREE.MeshStandardMaterial({ color: "#0f172a", roughness: 0.62 }));
    steeringWheel.rotation.y = Math.PI / 2;
    steeringWheel.position.set(0.025, 0.014, 0.085);
    g.add(steeringWheel);
    const wheelHub = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), trim);
    wheelHub.position.set(0.025, 0.014, 0.085);
    g.add(wheelHub);
    const console = new THREE.Mesh(softBoxGeometry(0.21, 0.045, 0.065), cabin);
    console.position.set(-0.035, -0.087, 0);
    g.add(console);
    const shifterStem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 0.045, 7), trim);
    shifterStem.position.set(0.01, -0.043, 0);
    g.add(shifterStem);
    const shifterKnob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 9, 7), upholstery);
    shifterKnob.position.set(0.01, -0.018, 0);
    g.add(shifterKnob);
    for (const z of [0.07, 0.115]) {
      const pedal = new THREE.Mesh(softBoxGeometry(0.015, 0.045, 0.028), trim);
      pedal.position.set(0.105, -0.085, z);
      pedal.rotation.z = -0.24;
      g.add(pedal);
    }
    for (const z of [-0.155, 0.155]) {
      const doorCard = new THREE.Mesh(softBoxGeometry(0.35, 0.072, 0.018), cabin);
      doorCard.position.set(-0.045, -0.015, z);
      g.add(doorCard);
      const armrest = new THREE.Mesh(softBoxGeometry(0.12, 0.018, 0.025), upholstery);
      armrest.position.set(-0.035, 0.014, z);
      g.add(armrest);
      const doorHandle = new THREE.Mesh(softBoxGeometry(0.035, 0.009, 0.012), trim);
      doorHandle.position.set(-0.13, 0.005, z);
      g.add(doorHandle);
    }
    const mirrorStem = new THREE.Mesh(softBoxGeometry(0.012, 0.045, 0.012), trim);
    mirrorStem.position.set(0.045, 0.105, 0);
    g.add(mirrorStem);
    const rearViewMirror = new THREE.Mesh(softBoxGeometry(0.018, 0.025, 0.09), new THREE.MeshStandardMaterial({ color: "#94a3b8", metalness: 0.45, roughness: 0.28 }));
    rearViewMirror.position.set(0.04, 0.12, 0);
    g.add(rearViewMirror);
    for (const x of [0.3, -0.3]) {
      for (const z of [0.24, -0.24]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.09, 14), PROP_WHEEL_MAT);
        w.rotation.x = Math.PI / 2;
        w.position.set(x, -0.33, z);
        g.add(w);
      }
    }
    for (const z of [0.14, -0.14]) {
      const hl = new THREE.Mesh(softBoxGeometry(0.03, 0.06, 0.09), new THREE.MeshBasicMaterial({ color: "#fef9c3" }));
      hl.position.set(0.51, -0.14, z);
      g.add(hl);
    }
  } else if (prop.shape === "truck") {
    const bodyMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.4, metalness: 0.35 });
    const cargo = new THREE.Mesh(softBoxGeometry(0.6, 0.46, 0.48), bodyMat);
    cargo.position.set(-0.16, -0.02, 0);
    g.add(cargo);
    const cab = new THREE.Mesh(softBoxGeometry(0.3, 0.34, 0.46), bodyMat);
    cab.position.set(0.34, -0.08, 0);
    g.add(cab);
    const windshield = new THREE.Mesh(softBoxGeometry(0.05, 0.16, 0.4), PROP_GLASS_MAT);
    windshield.position.set(0.49, -0.03, 0);
    g.add(windshield);
    for (const x of [0.36, -0.3, -0.44]) {
      for (const z of [0.25, -0.25]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 14), PROP_WHEEL_MAT);
        w.rotation.x = Math.PI / 2;
        w.position.set(x, -0.36, z);
        g.add(w);
      }
    }
  } else if (prop.shape === "bus") {
    const bodyMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.4, metalness: 0.3 });
    const body = new THREE.Mesh(softBoxGeometry(0.96, 0.5, 0.44), bodyMat);
    body.position.y = -0.02;
    g.add(body);
    const strip = new THREE.Mesh(softBoxGeometry(0.88, 0.16, 0.46), PROP_GLASS_MAT);
    strip.position.y = 0.08;
    g.add(strip);
    for (const x of [0.34, -0.34]) {
      for (const z of [0.24, -0.24]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 14), PROP_WHEEL_MAT);
        w.rotation.x = Math.PI / 2;
        w.position.set(x, -0.31, z);
        g.add(w);
      }
    }
    for (const z of [0.13, -0.13]) {
      const hl = new THREE.Mesh(softBoxGeometry(0.03, 0.06, 0.08), new THREE.MeshBasicMaterial({ color: "#fef9c3" }));
      hl.position.set(0.49, -0.14, z);
      g.add(hl);
    }
  } else if (prop.shape === "bed") {
    const frame = new THREE.MeshStandardMaterial({ color: "#78350f", roughness: 0.82 });
    const linen = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.94 });
    const duvet = new THREE.MeshStandardMaterial({ color: "#e2e8f0", roughness: 0.96 });
    const frameBase = new THREE.Mesh(softBoxGeometry(0.92, 0.12, 0.7), frame);
    frameBase.position.set(0, -0.31, 0);
    g.add(frameBase);
    const mattress = new THREE.Mesh(softBoxGeometry(0.9, 0.13, 0.68), linen);
    mattress.position.set(0, -0.18, 0);
    g.add(mattress);
    const blanket = new THREE.Mesh(softBoxGeometry(0.88, 0.055, 0.43), duvet);
    blanket.position.set(0, -0.085, 0.115);
    g.add(blanket);
    for (const x of [-0.22, 0.22]) {
      const pillow = new THREE.Mesh(softBoxGeometry(0.32, 0.055, 0.15), linen);
      pillow.position.set(x, -0.08, -0.23);
      pillow.rotation.y = x < 0 ? -0.08 : 0.08;
      g.add(pillow);
    }
    const headboard = new THREE.Mesh(softBoxGeometry(0.96, 0.4, 0.06), frame);
    headboard.position.set(0, -0.04, -0.36);
    g.add(headboard);
    for (const x of [-0.38, 0.38]) {
      const foot = new THREE.Mesh(softBoxGeometry(0.06, 0.18, 0.06), frame);
      foot.position.set(x, -0.41, 0.29);
      g.add(foot);
    }
  } else if (prop.shape === "train") {
    const body = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.42, metalness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: "#1e293b", roughness: 0.72, metalness: 0.35 });
    const carriage = new THREE.Mesh(softBoxGeometry(0.92, 0.34, 0.42), body);
    carriage.position.y = -0.04;
    g.add(carriage);
    const roof = new THREE.Mesh(softBoxGeometry(0.9, 0.06, 0.44), dark);
    roof.position.y = 0.16;
    g.add(roof);
    const cab = new THREE.Mesh(softBoxGeometry(0.2, 0.26, 0.43), body);
    cab.position.set(0.38, -0.03, 0);
    g.add(cab);
    const windscreen = new THREE.Mesh(softBoxGeometry(0.018, 0.15, 0.34), PROP_GLASS_MAT);
    windscreen.position.set(0.485, 0.02, 0);
    g.add(windscreen);
    for (const x of [-0.28, -0.08, 0.12, 0.3]) {
      const pane = new THREE.Mesh(softBoxGeometry(0.12, 0.12, 0.014), PROP_GLASS_MAT);
      pane.position.set(x, 0.035, 0.214);
      g.add(pane);
      const opposite = pane.clone();
      opposite.position.z = -0.214;
      g.add(opposite);
    }
    for (const x of [-0.32, 0.27]) {
      for (const z of [-0.22, 0.22]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 12), PROP_WHEEL_MAT);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(x, -0.25, z);
        g.add(wheel);
      }
    }
    const headlight = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 7), new THREE.MeshBasicMaterial({ color: "#fef3c7" }));
    headlight.position.set(0.49, -0.12, 0.13);
    g.add(headlight);
  } else if (prop.shape === "boat") {
    const hullMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.5, metalness: 0.18 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.62 });
    const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.36, 0.82, 5, 1), hullMat);
    hull.rotation.z = Math.PI / 2;
    hull.position.y = -0.25;
    g.add(hull);
    const deck = new THREE.Mesh(softBoxGeometry(0.78, 0.06, 0.34), new THREE.MeshStandardMaterial({ color: "#d6d3d1", roughness: 0.76 }));
    deck.position.y = -0.08;
    g.add(deck);
    const cabin = new THREE.Mesh(softBoxGeometry(0.28, 0.22, 0.3), cabinMat);
    cabin.position.set(-0.1, 0.06, 0);
    g.add(cabin);
    for (const z of [-0.155, 0.155]) {
      const window = new THREE.Mesh(softBoxGeometry(0.13, 0.08, 0.012), PROP_GLASS_MAT);
      window.position.set(-0.1, 0.09, z);
      g.add(window);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.62, 7), new THREE.MeshStandardMaterial({ color: "#78350f", roughness: 0.84 }));
    mast.position.set(-0.31, 0.21, -0.02);
    g.add(mast);
    const pennant = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 3), new THREE.MeshStandardMaterial({ color: "#f8fafc", side: THREE.DoubleSide }));
    pennant.position.set(-0.25, 0.24, 0);
    pennant.rotation.z = Math.PI / 2;
    g.add(pennant);
  } else if (prop.shape === "airplane") {
    const fuselageMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.38, metalness: 0.42 });
    const dark = new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.48, metalness: 0.38 });
    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.88, 12, 1), fuselageMat);
    fuselage.rotation.z = Math.PI / 2;
    fuselage.position.y = -0.09;
    g.add(fuselage);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 12), fuselageMat);
    nose.rotation.z = -Math.PI / 2;
    nose.position.set(0.52, -0.09, 0);
    g.add(nose);
    const cockpit = new THREE.Mesh(softBoxGeometry(0.12, 0.065, 0.12), PROP_GLASS_MAT);
    cockpit.position.set(0.31, -0.005, 0);
    g.add(cockpit);
    const wings = new THREE.Mesh(softBoxGeometry(0.29, 0.035, 0.92), fuselageMat);
    wings.position.set(0.04, -0.12, 0);
    wings.rotation.y = -0.08;
    g.add(wings);
    const tailplane = new THREE.Mesh(softBoxGeometry(0.16, 0.03, 0.42), fuselageMat);
    tailplane.position.set(-0.39, -0.055, 0);
    g.add(tailplane);
    const fin = new THREE.Mesh(softBoxGeometry(0.16, 0.22, 0.035), fuselageMat);
    fin.position.set(-0.39, 0.035, 0);
    g.add(fin);
    for (const x of [-0.2, -0.05, 0.1, 0.23]) {
      for (const z of [-0.079, 0.079]) {
        const window = new THREE.Mesh(new THREE.SphereGeometry(0.014, 7, 6), PROP_GLASS_MAT);
        window.scale.set(1, 0.8, 0.3);
        window.position.set(x, -0.035, z);
        g.add(window);
      }
    }
    for (const z of [-0.28, 0.28]) {
      const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.2, 12), dark);
      engine.rotation.x = Math.PI / 2;
      engine.position.set(0.08, -0.18, z);
      g.add(engine);
    }
  } else if (prop.shape === "house") {
    // Open-front cutaway home: rear/side walls preserve the exterior read while the
    // living/dining/kitchen plan remains directly visible from the director camera.
    const wallMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.82 });
    const floorMat = new THREE.MeshStandardMaterial({ color: "#a8a29e", roughness: 0.94 });
    const wood = new THREE.MeshStandardMaterial({ color: "#78350f", roughness: 0.82 });
    const upholstery = new THREE.MeshStandardMaterial({ color: "#94a3b8", roughness: 0.95 });
    const dark = new THREE.MeshStandardMaterial({ color: "#292524", roughness: 0.88 });
    const floor = new THREE.Mesh(softBoxGeometry(0.68, 0.035, 0.6), floorMat);
    floor.position.set(0, -0.48, 0);
    g.add(floor);
    for (const x of [-0.34, 0.34]) {
      const side = new THREE.Mesh(softBoxGeometry(0.035, 0.82, 0.6), wallMat);
      side.position.set(x, -0.07, 0);
      g.add(side);
    }
    const rearWall = new THREE.Mesh(softBoxGeometry(0.68, 0.82, 0.035), wallMat);
    rearWall.position.set(0, -0.07, -0.3);
    g.add(rearWall);
    for (const x of [-0.255, 0.255]) {
      const frontReturn = new THREE.Mesh(softBoxGeometry(0.17, 0.62, 0.035), wallMat);
      frontReturn.position.set(x, -0.17, 0.3);
      g.add(frontReturn);
      const window = new THREE.Mesh(softBoxGeometry(0.12, 0.17, 0.014), PROP_WINDOW_LIT_MAT);
      window.position.set(x, -0.09, 0.322);
      g.add(window);
    }
    const door = new THREE.Mesh(softBoxGeometry(0.13, 0.38, 0.035), wood);
    door.position.set(0, -0.29, 0.3);
    g.add(door);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshStandardMaterial({ color: "#fbbf24", metalness: 0.7, roughness: 0.3 }));
    knob.position.set(0.045, -0.29, 0.325);
    g.add(knob);
    // A partial pitched roof leaves the front half open for overhead/interior shots.
    const roofMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(prop.color).multiplyScalar(0.48), roughness: 0.78 });
    for (const side of [-1, 1]) {
      const roof = new THREE.Mesh(softBoxGeometry(0.49, 0.035, 0.34), roofMat);
      roof.position.set(side * 0.16, 0.37, -0.15);
      roof.rotation.z = side * -0.55;
      g.add(roof);
    }
    const chimney = new THREE.Mesh(softBoxGeometry(0.08, 0.24, 0.08), new THREE.MeshStandardMaterial({ color: "#64748b", roughness: 0.8 }));
    chimney.position.set(0.22, 0.31, -0.21);
    g.add(chimney);
    // Living room: sofa, back cushion, two arms, and low coffee table.
    const sofa = new THREE.Mesh(softBoxGeometry(0.27, 0.09, 0.12), upholstery);
    sofa.position.set(-0.17, -0.37, -0.015);
    g.add(sofa);
    const sofaBack = new THREE.Mesh(softBoxGeometry(0.28, 0.14, 0.035), upholstery);
    sofaBack.position.set(-0.17, -0.29, -0.08);
    g.add(sofaBack);
    for (const z of [-0.07, 0.04]) {
      const arm = new THREE.Mesh(softBoxGeometry(0.28, 0.1, 0.025), dark);
      arm.position.set(-0.17, -0.32, z);
      g.add(arm);
    }
    const coffeeTop = new THREE.Mesh(softBoxGeometry(0.23, 0.025, 0.12), wood);
    coffeeTop.position.set(-0.13, -0.39, 0.13);
    g.add(coffeeTop);
    // Dining table and four seats in the center of the plan.
    const diningTop = new THREE.Mesh(softBoxGeometry(0.19, 0.025, 0.13), wood);
    diningTop.position.set(0.08, -0.29, 0.055);
    g.add(diningTop);
    for (const [x, z] of [[-0.015, 0.055], [0.175, 0.055], [0.08, -0.025], [0.08, 0.135]] as const) {
      const chairSeat = new THREE.Mesh(softBoxGeometry(0.045, 0.018, 0.045), upholstery);
      chairSeat.position.set(x, -0.38, z);
      g.add(chairSeat);
      const chairBack = new THREE.Mesh(softBoxGeometry(0.045, 0.08, 0.014), wood);
      chairBack.position.set(x, -0.34, z - 0.023);
      g.add(chairBack);
    }
    // Rear kitchen run with counter, cabinet fronts, sink and hob.
    const counter = new THREE.Mesh(softBoxGeometry(0.25, 0.055, 0.095), new THREE.MeshStandardMaterial({ color: "#d6d3d1", roughness: 0.36 }));
    counter.position.set(0.17, -0.27, -0.19);
    g.add(counter);
    const cabinets = new THREE.Mesh(softBoxGeometry(0.24, 0.13, 0.085), wood);
    cabinets.position.set(0.17, -0.38, -0.19);
    g.add(cabinets);
    for (const x of [0.12, 0.2]) {
      const hob = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 5, 12), dark);
      hob.rotation.x = Math.PI / 2;
      hob.position.set(x, -0.239, -0.19);
      g.add(hob);
    }
    const sink = new THREE.Mesh(softBoxGeometry(0.045, 0.008, 0.038), new THREE.MeshStandardMaterial({ color: "#94a3b8", metalness: 0.65, roughness: 0.25 }));
    sink.position.set(0.23, -0.238, -0.19);
    g.add(sink);
  } else if (prop.shape === "building") {
    // Four storey office block in cutaway: structural side/rear shell, open glazed
    // front, legible floor plates, elevator core, desks, monitors and task chairs.
    const facadeMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.7, metalness: 0.15 });
    const floorMat = new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.62 });
    const deskMat = new THREE.MeshStandardMaterial({ color: "#a16207", roughness: 0.75 });
    const interiorDark = new THREE.MeshStandardMaterial({ color: "#334155", roughness: 0.78 });
    for (const x of [-0.235, 0.235]) {
      const side = new THREE.Mesh(softBoxGeometry(0.03, 0.96, 0.5), facadeMat);
      side.position.x = x;
      g.add(side);
    }
    const rear = new THREE.Mesh(softBoxGeometry(0.5, 0.96, 0.03), facadeMat);
    rear.position.z = -0.235;
    g.add(rear);
    const levels = 5;
    for (let r = 0; r < levels; r++) {
      const y = -0.46 + r * 0.2;
      const slab = new THREE.Mesh(softBoxGeometry(0.46, 0.025, 0.46), floorMat);
      slab.position.set(0, y, 0);
      g.add(slab);
      // The visible glazed front is split into generous panes with a narrow mullion.
      const frontGlass = new THREE.Mesh(softBoxGeometry(0.42, 0.16, 0.012), PROP_GLASS_MAT);
      frontGlass.position.set(0, y + 0.09, 0.242);
      g.add(frontGlass);
      for (const x of [-0.22, 0, 0.22]) {
        const mullion = new THREE.Mesh(softBoxGeometry(0.012, 0.18, 0.018), facadeMat);
        mullion.position.set(x, y + 0.09, 0.25);
        g.add(mullion);
      }
      if (r < levels - 1) {
        // Elevator/service core and an office workstation visible on every floor.
        const core = new THREE.Mesh(softBoxGeometry(0.09, 0.17, 0.12), interiorDark);
        core.position.set(-0.15, y + 0.105, -0.13);
        g.add(core);
        const elevatorDoor = new THREE.Mesh(softBoxGeometry(0.07, 0.13, 0.008), new THREE.MeshStandardMaterial({ color: "#94a3b8", metalness: 0.55, roughness: 0.35 }));
        elevatorDoor.position.set(-0.15, y + 0.095, -0.065);
        g.add(elevatorDoor);
        for (const x of [-0.015, 0.13]) {
          const desk = new THREE.Mesh(softBoxGeometry(0.115, 0.014, 0.075), deskMat);
          desk.position.set(x, y + 0.052, 0.07);
          g.add(desk);
          const monitor = new THREE.Mesh(softBoxGeometry(0.05, 0.04, 0.008), new THREE.MeshStandardMaterial({ color: "#0c4a6e", emissive: "#0284c7", emissiveIntensity: 0.4 }));
          monitor.position.set(x, y + 0.08, 0.09);
          g.add(monitor);
          const chair = new THREE.Mesh(softBoxGeometry(0.045, 0.045, 0.045), interiorDark);
          chair.position.set(x, y + 0.035, -0.005);
          g.add(chair);
        }
      }
    }
    const roof = new THREE.Mesh(softBoxGeometry(0.52, 0.025, 0.52), facadeMat);
    roof.position.y = 0.49;
    g.add(roof);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), PROP_DARK_MAT);
    antenna.position.y = 0.58;
    g.add(antenna);
  } else if (prop.shape === "church") {
    // Chapel cutaway, open at the front (+Z): nave, pitched roof halves, steeple,
    // stained-glass side lancets, a central runner, paired pew rows and a raised altar.
    const stone = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.84 });
    const trim = new THREE.MeshStandardMaterial({ color: "#d6d3d1", roughness: 0.78 });
    const wood = new THREE.MeshStandardMaterial({ color: "#78350f", roughness: 0.82 });
    const floor = new THREE.Mesh(softBoxGeometry(0.74, 0.035, 0.94), new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.78 }));
    floor.position.set(0, -0.48, -0.01);
    g.add(floor);
    for (const x of [-0.38, 0.38]) {
      const wall = new THREE.Mesh(softBoxGeometry(0.04, 0.78, 0.9), stone);
      wall.position.set(x, -0.08, -0.01);
      g.add(wall);
      for (const z of [-0.31, -0.02, 0.27]) {
        const lancet = new THREE.Mesh(softBoxGeometry(0.012, 0.22, 0.1), new THREE.MeshStandardMaterial({ color: z < 0 ? "#93c5fd" : "#f0abfc", emissive: z < 0 ? "#2563eb" : "#c026d3", emissiveIntensity: 0.25, roughness: 0.42 }));
        lancet.position.set(x * 0.94, -0.03, z);
        g.add(lancet);
        const archTop = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), lancet.material);
        archTop.scale.set(0.12, 0.42, 1);
        archTop.position.set(x * 0.94, 0.08, z);
        g.add(archTop);
      }
    }
    const rear = new THREE.Mesh(softBoxGeometry(0.72, 0.78, 0.04), stone);
    rear.position.set(0, -0.08, -0.46);
    g.add(rear);
    // Gable pitched roof; the front half is deliberately omitted for a clean interior view.
    for (const side of [-1, 1]) {
      const roofPanel = new THREE.Mesh(softBoxGeometry(0.48, 0.035, 0.48), stone);
      roofPanel.position.set(side * 0.17, 0.37, -0.23);
      roofPanel.rotation.z = side * -0.58;
      g.add(roofPanel);
    }
    const ridge = new THREE.Mesh(softBoxGeometry(0.045, 0.055, 0.65), trim);
    ridge.position.set(0, 0.51, -0.13);
    g.add(ridge);
    // Steeple and cross above the front-facing entrance.
    const tower = new THREE.Mesh(softBoxGeometry(0.18, 0.36, 0.18), trim);
    tower.position.set(0, 0.36, 0.35);
    g.add(tower);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.3, 4), stone);
    spire.position.set(0, 0.68, 0.35);
    spire.rotation.y = Math.PI / 4;
    g.add(spire);
    const crossV = new THREE.Mesh(softBoxGeometry(0.025, 0.18, 0.025), new THREE.MeshStandardMaterial({ color: "#fbbf24", metalness: 0.65, roughness: 0.32 }));
    crossV.position.set(0, 0.9, 0.35);
    g.add(crossV);
    const crossH = new THREE.Mesh(softBoxGeometry(0.12, 0.025, 0.025), crossV.material);
    crossH.position.set(0, 0.93, 0.35);
    g.add(crossH);
    // Open nave center aisle, low runners, and six paired pews with backs and arms.
    const runner = new THREE.Mesh(softBoxGeometry(0.18, 0.012, 0.57), new THREE.MeshStandardMaterial({ color: "#be123c", roughness: 0.9 }));
    runner.position.set(0, -0.455, 0.15);
    g.add(runner);
    for (const z of [-0.25, -0.1, 0.05, 0.2, 0.35]) {
      for (const x of [-0.2, 0.2]) {
        const seat = new THREE.Mesh(softBoxGeometry(0.28, 0.035, 0.055), wood);
        seat.position.set(x, -0.34, z);
        g.add(seat);
        const back = new THREE.Mesh(softBoxGeometry(0.28, 0.13, 0.025), wood);
        back.position.set(x, -0.27, z - 0.035);
        g.add(back);
        for (const dx of [-0.135, 0.135]) {
          const end = new THREE.Mesh(softBoxGeometry(0.025, 0.13, 0.065), trim);
          end.position.set(x + dx, -0.3, z);
          g.add(end);
        }
      }
    }
    const dais = new THREE.Mesh(softBoxGeometry(0.4, 0.06, 0.2), trim);
    dais.position.set(0, -0.42, -0.36);
    g.add(dais);
    const altar = new THREE.Mesh(softBoxGeometry(0.28, 0.075, 0.11), wood);
    altar.position.set(0, -0.35, -0.36);
    g.add(altar);
    const linen = new THREE.Mesh(softBoxGeometry(0.29, 0.018, 0.12), new THREE.MeshStandardMaterial({ color: "#fafaf9", roughness: 0.95 }));
    linen.position.set(0, -0.305, -0.36);
    g.add(linen);
    for (const x of [-0.07, 0.07]) {
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 0.07, 7), trim);
      candle.position.set(x, -0.25, -0.36);
      g.add(candle);
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.012, 7, 6), new THREE.MeshBasicMaterial({ color: "#fde68a" }));
      flame.position.set(x, -0.21, -0.36);
      g.add(flame);
    }
    const rose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 7), new THREE.MeshStandardMaterial({ color: "#f9a8d4", roughness: 0.7 }));
    rose.position.set(0, -0.25, -0.29);
    g.add(rose);
    // Entrance jambs and open arched doorway framing.
    for (const x of [-0.16, 0.16]) {
      const jamb = new THREE.Mesh(softBoxGeometry(0.035, 0.44, 0.06), trim);
      jamb.position.set(x, -0.27, 0.455);
      g.add(jamb);
    }
    const lintel = new THREE.Mesh(softBoxGeometry(0.35, 0.035, 0.06), trim);
    lintel.position.set(0, -0.04, 0.455);
    g.add(lintel);
  } else if (prop.shape === "wedding-arch") {
    const frame = new THREE.MeshStandardMaterial({ color: "#f5f5f4", roughness: 0.58, metalness: 0.08 });
    const florals = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.9 });
    for (const x of [-0.42, 0.42]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.82, 9), frame);
      post.position.set(x, -0.08, 0);
      g.add(post);
    }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 9), frame);
    top.rotation.z = Math.PI / 2;
    top.position.y = 0.34;
    g.add(top);
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const x = -0.45 + 0.9 * t;
      const y = 0.34 - 0.13 * Math.sin(t * Math.PI);
      const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.065 + (i % 3) * 0.008, 8, 7), florals);
      blossom.position.set(x, y, 0.015);
      g.add(blossom);
      if (i % 3 === 0) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), new THREE.MeshStandardMaterial({ color: "#4d7c0f", roughness: 0.9 }));
        leaf.scale.set(1.8, 0.45, 0.7);
        leaf.position.set(x + 0.05, y - 0.07, -0.01);
        g.add(leaf);
      }
    }
    const drape = new THREE.Mesh(softBoxGeometry(0.62, 0.025, 0.02), new THREE.MeshStandardMaterial({ color: "#fff1f2", roughness: 0.95 }));
    drape.position.set(0, 0.23, -0.02);
    drape.rotation.z = 0.08;
    g.add(drape);
  } else if (prop.shape === "aisle-runner") {
    const runner = new THREE.Mesh(softBoxGeometry(0.9, 0.025, 1), new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.95 }));
    runner.position.y = -0.48;
    g.add(runner);
    const petals = new THREE.MeshStandardMaterial({ color: "#f9a8d4", roughness: 0.92 });
    for (let i = 0; i < 11; i++) {
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), petals);
      petal.position.set((i % 2 ? 0.1 : -0.1), -0.462, -0.42 + i * 0.084);
      g.add(petal);
    }
  } else if (prop.shape === "altar") {
    const linen = new THREE.MeshStandardMaterial({ color: "#fafaf9", roughness: 0.9 });
    const wood = new THREE.MeshStandardMaterial({ color: "#a16207", roughness: 0.78 });
    const top = new THREE.Mesh(softBoxGeometry(0.9, 0.07, 0.42), linen);
    top.position.y = 0.04;
    g.add(top);
    for (const x of [-0.36, 0.36]) {
      const leg = new THREE.Mesh(softBoxGeometry(0.06, 0.54, 0.36), wood);
      leg.position.set(x, -0.225, 0);
      g.add(leg);
    }
    const frontCloth = new THREE.Mesh(softBoxGeometry(0.65, 0.16, 0.02), linen);
    frontCloth.position.set(0, -0.075, 0.215);
    g.add(frontCloth);
    const flowers = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 7), new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.9 }));
    flowers.position.set(0, 0.12, 0.02);
    g.add(flowers);
    for (const x of [-0.24, 0.24]) {
      const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.12, 8), new THREE.MeshStandardMaterial({ color: "#e7e5e4", roughness: 0.45 }));
      candle.position.set(x, 0.13, 0);
      g.add(candle);
    }
  } else if (prop.shape === "pew") {
    const wood = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.8 });
    const cushion = new THREE.Mesh(softBoxGeometry(0.9, 0.06, 0.22), wood);
    cushion.position.set(0, -0.12, 0.04);
    g.add(cushion);
    const back = new THREE.Mesh(softBoxGeometry(0.9, 0.33, 0.055), wood);
    back.position.set(0, 0.06, -0.09);
    g.add(back);
    for (const x of [-0.41, 0.41]) {
      const end = new THREE.Mesh(softBoxGeometry(0.08, 0.5, 0.27), new THREE.MeshStandardMaterial({ color: "#a8a29e", roughness: 0.82 }));
      end.position.set(x, -0.25, 0.01);
      g.add(end);
    }
    const seatPad = new THREE.Mesh(softBoxGeometry(0.72, 0.025, 0.17), new THREE.MeshStandardMaterial({ color: "#7f1d1d", roughness: 0.9 }));
    seatPad.position.set(0, -0.075, 0.04);
    g.add(seatPad);
  } else if (prop.shape === "bridge") {
    const steel = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.5, metalness: 0.55 });
    const deck = new THREE.Mesh(softBoxGeometry(1, 0.07, 0.42), steel);
    deck.position.y = -0.06;
    g.add(deck);
    for (const x of [-0.3, 0.3]) {
      const tower = new THREE.Mesh(softBoxGeometry(0.07, 0.62, 0.46), steel);
      tower.position.set(x, 0.17, 0);
      g.add(tower);
    }
    const angle = Math.atan2(0.47, 0.3);
    const segLen = Math.hypot(0.3, 0.47);
    for (const z of [0.17, -0.17]) {
      const left = new THREE.Mesh(softBoxGeometry(segLen, 0.02, 0.02), PROP_CABLE_MAT);
      left.position.set(-0.15, 0.225, z);
      left.rotation.z = -angle;
      g.add(left);
      const right = new THREE.Mesh(softBoxGeometry(segLen, 0.02, 0.02), PROP_CABLE_MAT);
      right.position.set(0.15, 0.225, z);
      right.rotation.z = angle;
      g.add(right);
      for (const x of [-0.16, 0, 0.16]) {
        const cableY = -0.01 + (1 - Math.abs(x) / 0.3) * 0.47;
        const h = cableY + 0.03;
        const hanger = new THREE.Mesh(softBoxGeometry(0.014, h, 0.014), PROP_CABLE_MAT);
        hanger.position.set(x, -0.03 + h / 2, z);
        g.add(hanger);
      }
    }
  } else if (prop.shape === "fence") {
    const woodMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.85 });
    for (let i = 0; i < 5; i++) {
      const x = -0.4 + i * 0.2;
      const post = new THREE.Mesh(softBoxGeometry(0.06, 0.72, 0.05), woodMat);
      post.position.set(x, -0.14, 0);
      g.add(post);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.07, 4), woodMat);
      cap.rotation.y = Math.PI / 4;
      cap.position.set(x, 0.265, 0);
      g.add(cap);
    }
    for (const y of [0.08, -0.24]) {
      const rail = new THREE.Mesh(softBoxGeometry(1, 0.06, 0.035), woodMat);
      rail.position.y = y;
      g.add(rail);
    }
  } else if (prop.shape === "stairs") {
    const mat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.8 });
    for (let i = 0; i < 4; i++) {
      const step = new THREE.Mesh(softBoxGeometry(1, 0.24, 0.25), mat);
      step.position.set(0, -0.38 + i * 0.24, 0.375 - i * 0.25);
      g.add(step);
    }
  } else if (prop.shape === "bench") {
    const woodMat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.8 });
    const seat = new THREE.Mesh(softBoxGeometry(0.9, 0.05, 0.3), woodMat);
    seat.position.y = -0.1;
    g.add(seat);
    const back = new THREE.Mesh(softBoxGeometry(0.9, 0.3, 0.05), woodMat);
    back.position.set(0, 0.08, -0.15);
    back.rotation.x = -0.12;
    g.add(back);
    for (const x of [-0.38, 0.38]) {
      const leg = new THREE.Mesh(softBoxGeometry(0.05, 0.38, 0.28), PROP_DARK_MAT);
      leg.position.set(x, -0.31, 0);
      g.add(leg);
    }
  } else if (prop.shape === "sign") {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.8, 10), PROP_CABLE_MAT);
    pole.position.y = -0.1;
    g.add(pole);
    const board = new THREE.Mesh(
      softBoxGeometry(0.5, 0.3, 0.05),
      new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.5, metalness: 0.3 }),
    );
    board.position.y = 0.35;
    g.add(board);
    const bar = new THREE.Mesh(softBoxGeometry(0.32, 0.06, 0.02), PROP_DARK_MAT);
    bar.position.set(0, 0.37, 0.035);
    g.add(bar);
    const bar2 = new THREE.Mesh(softBoxGeometry(0.2, 0.05, 0.02), PROP_DARK_MAT);
    bar2.position.set(-0.06, 0.29, 0.035);
    g.add(bar2);
  } else if (prop.shape === "pillar") {
    const mat = new THREE.MeshStandardMaterial({ color: prop.color, roughness: 0.6 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.8, 14), mat);
    g.add(shaft);
    const base = new THREE.Mesh(softBoxGeometry(0.42, 0.1, 0.42), mat);
    base.position.y = -0.45;
    g.add(base);
    const capital = new THREE.Mesh(softBoxGeometry(0.42, 0.1, 0.42), mat);
    capital.position.y = 0.45;
    g.add(capital);
  } else {
    g.add(new THREE.Mesh(softBoxGeometry(1, 1, 1), baseMat));
  }

  // Practical light source: any prop shape can emit, fixtures default it on.
  if (prop.light && prop.light.intensity > 0) {
    const pl = new THREE.PointLight(new THREE.Color(prop.light.color), prop.light.intensity, prop.light.distance, 2);
    pl.position.set(...emitter);
    g.add(pl);
  }

  g.position.set(...prop.position);
  g.rotation.y = prop.rotationY;
  g.scale.set(...prop.scale);
  g.visible = prop.visible;
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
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
  const [pipBoost, setPipBoost] = useState(true);
  const isRecordingRef = useRef(false);

  const stateRef = useRef({ sceneData, viewMode, activeCameraId, selectedId, selectedKind, gizmoMode, showGrid, showCamPip, pipBoost, snapEnabled, onSelect, onTransformEnd, onCameraPoseChange });
  stateRef.current = { sceneData, viewMode, activeCameraId, selectedId, selectedKind, gizmoMode, showGrid, showCamPip, pipBoost, snapEnabled, onSelect, onTransformEnd, onCameraPoseChange };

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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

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
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -22;
    keyLight.shadow.camera.right = 22;
    keyLight.shadow.camera.top = 22;
    keyLight.shadow.camera.bottom = -22;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 45;
    keyLight.shadow.bias = -0.00015;
    keyLight.shadow.normalBias = 0.025;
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
      shotCam.fov = focalLengthToFov(c.focalMm, c.aspect, c.sensorFormat);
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
        const [, sy] = actorScaleVec(act.scale);
        const badgeH = SPECIES_META[act.species ?? "human"].badgeY;
        const v = new THREE.Vector3(act.position[0], act.position[1] + badgeH * sy, act.position[2]);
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
      if (isRecordingRef.current) return;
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
          shotCam.fov = focalLengthToFov(c.focalMm, c.aspect, c.sensorFormat);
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
            pipCam.fov = focalLengthToFov(c.focalMm, c.aspect, c.sensorFormat);
            pipCam.position.copy(pipPosVec);
            pipCam.lookAt(pipTargetVec);
            const pipRoll = THREE.MathUtils.degToRad(clampRoll(c.rollDeg));
            if (pipRoll !== 0) pipCam.rotateZ(pipRoll);
            pipCam.updateProjectionMatrix();

            const prevCamVis = camGroup.visible;
            const prevHelperVis = transformHelper.visible;
            const prevGridVis = grid.visible;
            const prevAmb = ambient.intensity;
            const prevKey = keyLight.intensity;
            const prevRim = rimLight.intensity;
            const prevFill = fillLight.intensity;
            const prevBg = scene.background instanceof THREE.Color ? scene.background.clone() : null;
            const prevFogColor = scene.fog instanceof THREE.Fog ? scene.fog.color.clone() : null;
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

            // Optional PiP preview boost: gently lifts dark scenes inside the small monitor without touching exports or Director View.
            if (stateRef.current.pipBoost) {
              ambient.intensity = prevAmb * 1.6 + 0.35;
              keyLight.intensity = prevKey * 1.25;
              rimLight.intensity = prevRim * 1.2;
              fillLight.intensity = prevFill * 1.35 + 0.25;
              if (prevBg) {
                const lift = new THREE.Color(prevBg).offsetHSL(0, 0, 0.09);
                scene.background = lift;
                renderer.setClearColor(lift);
                if (scene.fog instanceof THREE.Fog) scene.fog.color.copy(lift);
              }
            }

            renderer.setScissorTest(true);
            renderer.setViewport(vx, vy, vw, vh);
            renderer.setScissor(vx, vy, vw, vh);
            renderer.clear(true, true, true);
            renderer.render(scene, pipCam);

            if (stateRef.current.pipBoost) {
              ambient.intensity = prevAmb;
              keyLight.intensity = prevKey;
              rimLight.intensity = prevRim;
              fillLight.intensity = prevFill;
              if (prevBg) {
                scene.background = prevBg;
                renderer.setClearColor(prevBg);
              }
              if (prevFogColor && scene.fog instanceof THREE.Fog) scene.fog.color.copy(prevFogColor);
            }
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
      if (isRecordingRef.current) return;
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
      const mesh = buildActorMesh(act, !!sceneData.pillMode);
      mesh.position.set(...act.position);
      mesh.rotation.y = act.rotationY;
      mesh.scale.set(...actorScaleVec(act.scale));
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

        // Curved A->B trajectory path preview inside camGroup (automatically hidden in exports/PiP).
        if (cam.poseA && cam.poseB) {
          const pts: THREE.Vector3[] = [];
          const samples = 40;
          for (let i = 0; i <= samples; i++) {
            const p = sampleCameraMovePose(cam, i / samples);
            pts.push(new THREE.Vector3(...p.position));
          }
          const pathLine = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineDashedMaterial({ color: "#38bdf8", dashSize: 0.18, gapSize: 0.1, transparent: true, opacity: 0.85 }),
          );
          pathLine.computeLineDistances();
          eng.camGroup.add(pathLine);
        }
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
      isRecordingRef.current = true;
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
      eng.shotCam.fov = focalLengthToFov(cam.focalMm, cam.aspect, cam.sensorFormat);
      eng.shotCam.position.set(...cam.position);
      eng.shotCam.lookAt(new THREE.Vector3(...cam.target));
      // Wrap full-turn rolls (barrel end at 348° ≡ -12°) into ±180° before the safety clamp.
      const wrappedRoll = ((((cam.rollDeg ?? 0) % 360) + 540) % 360) - 180;
      const rollRad = THREE.MathUtils.degToRad(clampRoll(wrappedRoll));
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
      isRecordingRef.current = false;
      eng.renderNow();
      return dataUrl;
    },

    async previewMove(cam, durationSec) {
      const eng = engineRef.current;
      if (!eng || !cam.poseA || !cam.poseB || isRecordingRef.current) return;
      const dur = Math.max(0.8, durationSec ?? cam.moveDurationSec ?? 2.4);
      const prevCamVis = eng.camGroup.visible;
      const prevHelperVis = eng.transformHelper.visible;
      const prevGridVis = eng.grid.visible;
      const helperToggled: THREE.Object3D[] = [];
      const prevSize = new THREE.Vector2();
      eng.renderer.getSize(prevSize);

      isRecordingRef.current = true;
      eng.camGroup.visible = false;
      eng.transformHelper.visible = false;
      eng.grid.visible = false;
      eng.contentGroup.traverse((o) => {
        if (o.userData?.isHelper && o.visible) {
          o.visible = false;
          helperToggled.push(o);
        }
      });

      const start = performance.now();
      const totalMs = dur * 1000;
      try {
        while (true) {
          const t = Math.min(1, (performance.now() - start) / totalMs);
          const pose = sampleCameraMovePose(cam, t);
          eng.shotCam.aspect = aspectRatioValue(cam.aspect);
          eng.shotCam.fov = focalLengthToFov(pose.focalMm, cam.aspect, cam.sensorFormat);
          eng.shotCam.position.set(...pose.position);
          eng.shotCam.lookAt(new THREE.Vector3(...pose.target));
          // Authored pose rolls carry the panel's Dutch base through template swings — never re-clamp.
          const rollDeg = pose.rollDeg ?? 0;
          const rollRad = THREE.MathUtils.degToRad(rollDeg);
          if (rollRad !== 0) eng.shotCam.rotateZ(rollRad);
          eng.shotCam.updateProjectionMatrix();
          eng.renderer.setViewport(0, 0, prevSize.x, prevSize.y);
          eng.renderer.setScissorTest(false);
          eng.renderer.render(eng.scene, eng.shotCam);
          if (rollRad !== 0) eng.shotCam.rotateZ(-rollRad);
          if (t >= 1) break;
          await new Promise((r) => requestAnimationFrame(r));
        }
      } finally {
        helperToggled.forEach((o) => { o.visible = true; });
        eng.camGroup.visible = prevCamVis;
        eng.transformHelper.visible = prevHelperVis;
        eng.grid.visible = prevGridVis;
        isRecordingRef.current = false;
        eng.renderNow();
      }
    },

    async recordABWebm(cam, durationSec, onProgress) {
      const eng = engineRef.current;
      if (!eng) throw new Error("3D viewport not ready");
      if (!cam.poseA || !cam.poseB) throw new Error("Set Start A and End B poses on this camera first.");
      if (typeof MediaRecorder === "undefined") throw new Error("Browser MediaRecorder is unavailable.");

      const dur = Math.max(0.8, durationSec ?? cam.moveDurationSec ?? 2.4);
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

      // Pause rAF renderNow() for the entire recording so other cameras/target/sight-line NEVER flash into frames!
      isRecordingRef.current = true;
      eng.camGroup.visible = false;
      eng.transformHelper.visible = false;
      eng.grid.visible = false;
      eng.contentGroup.traverse((o) => {
        if (o.userData?.isHelper && o.visible) {
          o.visible = false;
          helperToggled.push(o);
        }
      });
      eng.renderer.setScissorTest(false);
      eng.renderer.setViewport(0, 0, w, h);
      eng.renderer.setSize(w, h, false);

      rec.start();
      const frames = Math.max(24, Math.round(dur * 30));
      try {
        for (let i = 0; i <= frames; i++) {
          const t = i / frames;
          const pose = sampleCameraMovePose(cam, t);
          eng.camGroup.visible = false;
          eng.transformHelper.visible = false;
          eng.grid.visible = false;
          eng.shotCam.aspect = aspectRatioValue(cam.aspect);
          eng.shotCam.fov = focalLengthToFov(pose.focalMm, cam.aspect, cam.sensorFormat);
          eng.shotCam.position.set(...pose.position);
          eng.shotCam.lookAt(new THREE.Vector3(...pose.target));
          // Authored pose rolls carry the panel's Dutch base through template swings — never re-clamp.
          const rollDeg = pose.rollDeg ?? 0;
          const rollRad = THREE.MathUtils.degToRad(rollDeg);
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
        eng.renderer.setViewport(0, 0, prevSize.x, prevSize.y);
        isRecordingRef.current = false;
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
            className="absolute z-20 overflow-hidden rounded-lg border border-amber-400/75 bg-transparent shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
          >
            <div
              onPointerDown={onPipHeaderDown}
              className="flex h-6 cursor-grab select-none items-center gap-1 border-b border-white/15 bg-[#121624] px-1.5 text-[9px] text-white/95 active:cursor-grabbing"
              title="Drag to reposition live camera monitor"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.9)]" />
              <span className="min-w-0 flex-1 truncate font-semibold">{activeCam.label}</span>
              <span className="shrink-0 font-mono text-[8px] text-white/65">
                {activeCam.focalMm}mm · {activeCam.aspect}{clampRoll(activeCam.rollDeg) ? ` · ${clampRoll(activeCam.rollDeg)}°` : ""}
              </span>
              {sceneData.cameras.length > 1 && onCycleCamera && (
                <div className="flex items-center">
                  <button type="button" onClick={() => onCycleCamera(-1)} className="rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white" title="Previous camera"><ChevronLeft size={10} /></button>
                  <button type="button" onClick={() => onCycleCamera(1)} className="rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white" title="Next camera"><ChevronRight size={10} /></button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setPipBoost((v) => !v)}
                className={pipBoost ? "rounded bg-amber-500/30 p-0.5 text-amber-200" : "rounded p-0.5 text-white/55 hover:bg-white/10 hover:text-white"}
                title={pipBoost ? "PiP brightness lift ON (does not affect exports)" : "PiP brightness lift OFF"}
              >
                <Sun size={9} />
              </button>
              <button
                type="button"
                onClick={() => setPipSize((s) => (s === "sm" ? "md" : s === "md" ? "lg" : "sm"))}
                className="rounded px-1 font-mono text-[8px] uppercase text-white/70 hover:bg-white/10 hover:text-white"
                title="Cycle monitor size (S / M / L)"
              >
                {pipSize === "sm" ? "S" : pipSize === "md" ? "M" : "L"}
              </button>
              {onEnterCameraView && (
                <button type="button" onClick={onEnterCameraView} aria-label="Expand to full Camera View" className="rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white" title="Expand to full Camera View"><Maximize2 size={9} /></button>
              )}
              {onToggleCamPip && (
                <button type="button" onClick={onToggleCamPip} aria-label="Hide camera monitor" className="rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white" title="Hide camera monitor"><X size={10} /></button>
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
