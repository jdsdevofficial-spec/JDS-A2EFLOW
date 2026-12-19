"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { ArrowUpRight, AudioLines, Clapperboard, Image as ImageIcon, Layers3, Sparkles } from "lucide-react";

type FlowMode = "Video" | "Image" | "Audio" | "Workflow";

const modes: FlowMode[] = ["Video", "Image", "Audio", "Workflow"];
const modeCopy: Record<FlowMode, { eyebrow: string; title: string; action: string; href: string }> = {
  Video: { eyebrow: "IMAGE → MOTION", title: "Turn a frame into a scene.", action: "Explore video models", href: "/models?model=seedance-2.0" },
  Image: { eyebrow: "PROMPT → IMAGE", title: "Find the frame worth keeping.", action: "Explore image models", href: "/models?model=happy-wan" },
  Audio: { eyebrow: "SCRIPT → SOUND", title: "Give the idea a voice.", action: "Explore audio tools", href: "/models?model=tts" },
  Workflow: { eyebrow: "ONE IDEA → A WHOLE PIPELINE", title: "Connect the entire creative process.", action: "Open the workflow canvas", href: "/canvas" },
};

const stageNodes = [
  { id: "prompt", label: "PROMPT", title: "A story begins", detail: "Describe the moment", x: -3.25, y: 0.05, z: 0, color: "#8ab8ff", modes: ["Video", "Image", "Audio", "Workflow"] },
  { id: "image", label: "KEYFRAME", title: "Find the look", detail: "Image · references", x: -1.1, y: 0.63, z: 0.15, color: "#c09bff", modes: ["Video", "Image", "Workflow"] },
  { id: "video", label: "MOTION", title: "Bring it to life", detail: "Video generation", x: 1.1, y: -0.12, z: 0, color: "#84b7ff", modes: ["Video", "Workflow"] },
  { id: "audio", label: "SOUND", title: "Set the feeling", detail: "Voice · music · SFX", x: 3.25, y: 0.47, z: -0.1, color: "#f5a4cf", modes: ["Audio", "Workflow"] },
] as const;

type NodeVisual = {
  group: THREE.Group;
  card: THREE.MeshBasicMaterial;
  shell: THREE.MeshStandardMaterial;
  modes: readonly string[];
};

type EdgeVisual = {
  line: THREE.Mesh<THREE.TubeGeometry, THREE.MeshBasicMaterial>;
  bead: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  curve: THREE.CatmullRomCurve3;
  modes: readonly string[];
  phase: number;
};

function drawNodeTexture(node: (typeof stageNodes)[number]) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 440;
  const context = canvas.getContext("2d");
  if (!context) return new THREE.CanvasTexture(canvas);

  const width = canvas.width;
  const height = canvas.height;
  context.clearRect(0, 0, width, height);
  context.beginPath();
  context.roundRect(8, 8, width - 16, height - 16, 34);
  context.fillStyle = "rgba(16, 18, 27, .94)";
  context.fill();
  context.strokeStyle = "rgba(255,255,255,.17)";
  context.lineWidth = 3;
  context.stroke();

  const glow = context.createRadialGradient(90, 70, 4, 90, 70, 210);
  glow.addColorStop(0, `${node.color}55`);
  glow.addColorStop(1, `${node.color}00`);
  context.fillStyle = glow;
  context.fillRect(10, 10, width - 20, 220);

  context.beginPath();
  context.roundRect(34, 34, 50, 50, 16);
  context.fillStyle = `${node.color}35`;
  context.fill();
  context.beginPath();
  context.arc(59, 59, 8, 0, Math.PI * 2);
  context.fillStyle = node.color;
  context.fill();

  context.font = "700 20px ui-sans-serif, system-ui, sans-serif";
  context.letterSpacing = "2px";
  context.fillStyle = "rgba(255,255,255,.55)";
  context.fillText(node.label, 104, 67);
  context.letterSpacing = "0px";
  context.font = "600 34px ui-sans-serif, system-ui, sans-serif";
  context.fillStyle = "#ffffff";
  context.fillText(node.title, 36, 157);
  context.font = "400 22px ui-sans-serif, system-ui, sans-serif";
  context.fillStyle = "rgba(230,234,246,.64)";
  context.fillText(node.detail, 36, 198);

  context.beginPath();
  context.roundRect(36, 250, 568, 2, 1);
  context.fillStyle = "rgba(255,255,255,.12)";
  context.fill();
  context.font = "500 17px ui-sans-serif, system-ui, sans-serif";
  context.fillStyle = "rgba(255,255,255,.45)";
  context.fillText("CONNECTED TO YOUR CREATIVE FLOW", 36, 294);
  context.beginPath();
  context.roundRect(36, 328, 125, 48, 16);
  context.fillStyle = `${node.color}20`;
  context.fill();
  context.strokeStyle = `${node.color}75`;
  context.lineWidth = 2;
  context.stroke();
  context.font = "600 16px ui-sans-serif, system-ui, sans-serif";
  context.fillStyle = node.color;
  context.fillText(node.id === "prompt" ? "INPUT" : node.id === "audio" ? "OPTIONAL" : "NEXT STEP", 53, 358);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function buildNode(node: (typeof stageNodes)[number]): NodeVisual {
  const group = new THREE.Group();
  group.position.set(node.x, node.y, node.z);
  const shell = new THREE.MeshStandardMaterial({
    color: new THREE.Color(node.color).multiplyScalar(0.3),
    metalness: 0.38,
    roughness: 0.25,
    transparent: true,
    opacity: 0.86,
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.88, 1.31, 0.15), shell);
  body.position.z = -0.02;
  body.castShadow = false;
  body.receiveShadow = false;
  group.add(body);

  const card = new THREE.MeshBasicMaterial({
    map: drawNodeTexture(node),
    transparent: true,
    opacity: 1,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.88, 1.31), card);
  face.position.z = 0.065;
  group.add(face);

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(2.2, 1.62),
    new THREE.MeshBasicMaterial({ color: node.color, transparent: true, opacity: 0.09, depthWrite: false }),
  );
  halo.position.z = -0.12;
  group.add(halo);
  return { group, card, shell, modes: node.modes };
}

function buildEdge(scene: THREE.Scene, from: (typeof stageNodes)[number], to: (typeof stageNodes)[number], modesForEdge: readonly string[], phase: number): EdgeVisual {
  const start = new THREE.Vector3(from.x + 0.86, from.y, from.z);
  const end = new THREE.Vector3(to.x - 0.86, to.y, to.z);
  const direction = end.x - start.x;
  const lift = Math.max(0.25, Math.abs(direction) * 0.14) * (phase % 2 ? -1 : 1);
  const curve = new THREE.CatmullRomCurve3([
    start,
    new THREE.Vector3(start.x + direction * 0.28, start.y + lift, 0.12),
    new THREE.Vector3(start.x + direction * 0.72, end.y + lift, 0.12),
    end,
  ]);
  const lineMaterial = new THREE.MeshBasicMaterial({ color: "#a8bfff", transparent: true, opacity: 0.42, depthWrite: false });
  const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 42, 0.012, 7, false), lineMaterial);
  scene.add(line);
  const bead = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 12, 12),
    new THREE.MeshBasicMaterial({ color: "#d8e7ff", transparent: true, opacity: 0.9 }),
  );
  scene.add(bead);
  return { line, bead, curve, modes: modesForEdge, phase: phase * 0.27 };
}

function ThreeFlowScene({ mode, className = "" }: { mode: FlowMode; className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglAvailable, setWebglAvailable] = useState(true);
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      setWebglAvailable(false);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.setAttribute("aria-hidden", "true");
    renderer.domElement.className = "absolute inset-0 h-full w-full";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, host.clientWidth / Math.max(1, host.clientHeight), 0.1, 60);
    camera.position.set(0, 0, 10.7);
    scene.add(new THREE.AmbientLight(0xcbd5ff, 1.25));
    const keyLight = new THREE.PointLight(0x8f78ff, 24, 16);
    keyLight.position.set(-3, 4, 5);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x42d9ff, 14, 14);
    rimLight.position.set(4, -2.5, 4);
    scene.add(rimLight);

    const graph = new THREE.Group();
    scene.add(graph);
    const visuals = stageNodes.map((node) => {
      const visual = buildNode(node);
      graph.add(visual.group);
      return visual;
    });
    const edgeSpecs = [
      [stageNodes[0], stageNodes[1], ["Image", "Video", "Workflow"]],
      [stageNodes[1], stageNodes[2], ["Video", "Workflow"]],
      [stageNodes[0], stageNodes[3], ["Audio", "Workflow"]],
    ] as const;
    const edges = edgeSpecs.map(([from, to, edgeModes], index) => buildEdge(scene, from, to, edgeModes, index));

    const pointPositions = new Float32Array(180 * 3);
    for (let i = 0; i < pointPositions.length; i += 3) {
      pointPositions[i] = (Math.random() - 0.5) * 11;
      pointPositions[i + 1] = (Math.random() - 0.5) * 6;
      pointPositions[i + 2] = (Math.random() - 0.5) * 3 - 1;
    }
    const pointGeometry = new THREE.BufferGeometry();
    pointGeometry.setAttribute("position", new THREE.BufferAttribute(pointPositions, 3));
    const pointMaterial = new THREE.PointsMaterial({ color: "#b5c7ff", size: 0.014, transparent: true, opacity: 0.56, depthWrite: false });
    const stars = new THREE.Points(pointGeometry, pointMaterial);
    scene.add(stars);

    let targetX = 0;
    let targetY = 0;
    const onPointerMove = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 0.17;
      targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 0.11;
    };
    const onPointerLeave = () => { targetX = 0; targetY = 0; };
    host.addEventListener("pointermove", onPointerMove, { passive: true });
    host.addEventListener("pointerleave", onPointerLeave);

    let visible = true;
    let frame = 0;
    let last = 0;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    observer.observe(host);

    const resize = new ResizeObserver(() => {
      if (!host.clientWidth || !host.clientHeight) return;
      renderer.setSize(host.clientWidth, host.clientHeight);
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
    });
    resize.observe(host);

    const render = (now: number) => {
      frame = requestAnimationFrame(render);
      if (!visible || document.visibilityState === "hidden") return;
      const elapsed = Math.min((now - last) / 1000, 0.05);
      last = now;
      const selected = modeRef.current;
      if (!reducedMotion) {
        graph.rotation.y += (targetX - graph.rotation.y) * Math.min(1, elapsed * 2.8);
        graph.rotation.x += (targetY - graph.rotation.x) * Math.min(1, elapsed * 2.8);
        graph.position.y = Math.sin(now * 0.00048) * 0.045;
        stars.rotation.z += elapsed * 0.006;
      }
      visuals.forEach((visual) => {
        const active = selected === "Workflow" || visual.modes.includes(selected);
        const targetScale = active ? 1 : 0.965;
        const scaleEase = Math.min(1, elapsed * 5);
        visual.group.scale.x += (targetScale - visual.group.scale.x) * scaleEase;
        visual.group.scale.y += (targetScale - visual.group.scale.y) * scaleEase;
        visual.group.scale.z += (targetScale - visual.group.scale.z) * scaleEase;
        visual.card.opacity += ((active ? 1 : 0.38) - visual.card.opacity) * Math.min(1, elapsed * 6);
        visual.shell.emissive.set(active ? "#18203a" : "#07090e");
        visual.shell.emissiveIntensity += ((active ? 0.58 : 0.12) - visual.shell.emissiveIntensity) * Math.min(1, elapsed * 5);
      });
      edges.forEach((edge) => {
        const active = selected === "Workflow" || edge.modes.includes(selected);
        (edge.line.material as THREE.MeshBasicMaterial).opacity += ((active ? 0.48 : 0.075) - (edge.line.material as THREE.MeshBasicMaterial).opacity) * Math.min(1, elapsed * 5);
        (edge.bead.material as THREE.MeshBasicMaterial).opacity = active ? 0.92 : 0.12;
        const progress = reducedMotion ? 0.5 : ((now * 0.00016 + edge.phase) % 1);
        edge.bead.position.copy(edge.curve.getPointAt(progress));
      });
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      host.removeEventListener("pointermove", onPointerMove);
      host.removeEventListener("pointerleave", onPointerLeave);
      visuals.forEach((visual) => {
        visual.group.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.geometry.dispose();
            const material = object.material;
            if (Array.isArray(material)) material.forEach((item) => item.dispose());
            else material.dispose();
          }
        });
        visual.card.map?.dispose();
      });
      edges.forEach((edge) => {
        edge.line.geometry.dispose();
        edge.line.material.dispose();
        edge.bead.geometry.dispose();
        edge.bead.material.dispose();
      });
      pointGeometry.dispose();
      pointMaterial.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <>
      <div ref={hostRef} className={`absolute inset-0 overflow-hidden ${className}`} aria-hidden="true" />
      {!webglAvailable && (
        <div aria-hidden="true" className="absolute inset-x-3 top-1/2 z-[1] flex -translate-y-1/2 items-center justify-center gap-1 sm:inset-x-5 sm:gap-2">
          {stageNodes.map((node, index) => (
            <div key={node.id} className="flex min-w-0 flex-1 items-center">
              <div className="min-w-0 flex-1 rounded-xl border border-white/15 bg-[#171a23]/90 px-2 py-3 text-center shadow-xl backdrop-blur sm:rounded-2xl sm:px-3 sm:py-4">
                <span className="mx-auto block h-2 w-2 rounded-full" style={{ backgroundColor: node.color, boxShadow: `0 0 18px ${node.color}` }} />
                <span className="mt-2 block truncate text-[7px] font-semibold tracking-[.1em] text-white/50 sm:text-[9px]">{node.label}</span>
                <span className="mt-1 block truncate text-[8px] font-semibold text-white sm:text-[10px]">{node.title}</span>
              </div>
              {index < stageNodes.length - 1 && <span className="mx-0.5 h-px w-2 shrink-0 bg-violet-200/50 sm:mx-1.5 sm:w-4" />}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function StudioFlowStage() {
  const [mode, setMode] = useState<FlowMode>("Video");
  const active = modeCopy[mode];
  const icons: Record<FlowMode, typeof Clapperboard> = { Video: Clapperboard, Image: ImageIcon, Audio: AudioLines, Workflow: Layers3 };
  const ActiveIcon = icons[mode];

  return (
    <div className="relative isolate flex min-h-[300px] flex-col overflow-hidden rounded-[22px] border border-white/[.10] bg-[#101218] shadow-[0_30px_80px_-42px_rgba(0,0,0,.9)] sm:min-h-[360px] lg:min-h-[450px]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_48%_46%,rgba(101,104,255,.20),transparent_46%),radial-gradient(ellipse_at_76%_82%,rgba(35,202,225,.09),transparent_35%),linear-gradient(145deg,#171821,#101218_65%,#101116)]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[.10] [background-image:linear-gradient(rgba(255,255,255,.13)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.13)_1px,transparent_1px)] [background-size:42px_42px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_78%)]" />
      <ThreeFlowScene mode={mode} />
      <div className="relative z-10 flex items-center justify-between gap-2 px-4 pt-4 sm:px-5 sm:pt-5">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-[8px] font-semibold uppercase tracking-[.15em] text-white/65 backdrop-blur-lg"><Sparkles size={11} className="text-violet-200" />Interactive flow preview</span>
        <span className="inline-flex items-center gap-1.5 text-[8px] font-medium text-white/35"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />3D scene</span>
      </div>
      <div className="relative z-10 mt-auto flex flex-col gap-3 bg-gradient-to-t from-[#0d0e12]/90 via-[#0d0e12]/65 to-transparent px-4 pb-4 pt-20 sm:px-5 sm:pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1 rounded-full border border-white/10 bg-black/30 p-1 backdrop-blur-xl" aria-label="Choose a flow preview">
            {modes.map((option) => {
              const Icon = icons[option];
              const selected = mode === option;
              return (
                <button key={option} type="button" aria-pressed={selected} onClick={() => setMode(option)} className={`inline-flex items-center gap-1.5 rounded-full px-2 py-2 text-[9px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-200 sm:px-3 ${selected ? "bg-white text-[#11131a] shadow" : "text-white/55 hover:bg-white/[.08] hover:text-white"}`}>
                  <Icon size={11} />{option}
                </button>
              );
            })}
          </div>
          <span className="hidden text-[8px] font-semibold tracking-[.16em] text-white/30 sm:block">MOVE TO EXPLORE</span>
        </div>
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[8px] font-bold tracking-[.18em] text-violet-200/80">{active.eyebrow}</p>
            <p aria-live="polite" className="mt-1 text-[12px] font-semibold text-white sm:text-[14px]">{active.title}</p>
          </div>
          <Link href={active.href} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[.08] px-3 py-2 text-[9px] font-semibold text-white/85 backdrop-blur transition hover:border-violet-200/40 hover:bg-white/[.14] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-200">
            <ActiveIcon size={12} /><span className="hidden sm:inline">{active.action}</span><span className="sm:hidden">Explore</span><ArrowUpRight size={11} />
          </Link>
        </div>
      </div>
    </div>
  );
}
