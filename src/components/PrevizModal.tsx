"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Camera,
  Copy,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Film,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  Loader2,
  Magnet,
  Move,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Scale,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  ASPECT_OPTIONS,
  FOCAL_MAX,
  FOCAL_MIN,
  LENS_PRESETS,
  LIGHT_PRESETS,
  ROLL_MAX,
  ROLL_MIN,
  buildSceneFromPrompt,
  clampRoll,
  createStarterScene,
  describeCameraMove,
  describeCameraShot,
  previzId,
  type ActorPose,
  type LightPreset,
  type PrevizActor,
  type PrevizCamera,
  type PrevizProp,
  type PrevizScene,
  type PropShape,
  type SetPreset,
  type Vec3,
} from "../lib/previz";
import { PrevizViewport, type GizmoMode, type PrevizViewportHandle, type SelectKind, type ViewAxis } from "./PrevizViewport";
import { useStore } from "../lib/store";
import { cx } from "./ui";

type RailTab = "scene" | "actors" | "cams" | "props" | "light" | "snaps";

const COLORS = ["#38bdf8", "#fb7185", "#f59e0b", "#34d399", "#a78bfa", "#f97316", "#475569", "#94a3b8"];
const POSES: ActorPose[] = ["idle", "walk", "point", "confront", "sit"];
const SHAPES: PropShape[] = ["box", "crate", "cylinder", "wall", "arch", "table"];

function VecInput({ label, value, onChange, step = 0.1 }: { label: string; value: Vec3; onChange: (v: Vec3) => void; step?: number }) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-medium text-mute">{label}</div>
      <div className="grid grid-cols-3 gap-1.5">
        {(["X", "Y", "Z"] as const).map((axis, idx) => (
          <label key={axis} className="flex items-center gap-1 rounded-lg border border-line bg-field px-2 py-1">
            <span className="text-[9px] font-bold text-mute">{axis}</span>
            <input
              type="number"
              step={step}
              value={Number(value[idx].toFixed(2))}
              onChange={(e) => {
                const next: Vec3 = [...value];
                next[idx] = Number(e.target.value) || 0;
                onChange(next);
              }}
              className="w-full min-w-0 bg-transparent font-mono text-[10px] text-ink outline-none"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

export function PrevizModal() {
  const S = useStore.getState;
  const savedScene = useStore((s) => s.previzScene);
  const vpRef = useRef<PrevizViewportHandle>(null);

  const [scene, setSceneState] = useState<PrevizScene>(() => savedScene ?? createStarterScene("orbital"));
  const [past, setPast] = useState<PrevizScene[]>([]);
  const [future, setFuture] = useState<PrevizScene[]>([]);

  const [tab, setTab] = useState<RailTab>("scene");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"director" | "camera">("director");
  const [activeCamId, setActiveCamId] = useState<string>(() => scene.cameras[2]?.id ?? scene.cameras[0]?.id ?? "");
  const [selKind, setSelKind] = useState<SelectKind | null>("camera");
  const [selId, setSelId] = useState<string | null>(() => scene.cameras[2]?.id ?? scene.cameras[0]?.id ?? null);
  const [gizmoMode, setGizmoMode] = useState<GizmoMode>("translate");
  const [showGrid, setShowGrid] = useState(true);
  const [showThirds, setShowThirds] = useState(false);
  const [showCamPip, setShowCamPip] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [prompt, setPrompt] = useState("Three people meet at the airlock. Push in from a wide shot.");
  const [recording, setRecording] = useState<string | null>(null);

  const commit = (updater: (prev: PrevizScene) => PrevizScene) => {
    setSceneState((prev) => {
      const next = updater(prev);
      setPast((p) => [...p.slice(-29), prev]);
      setFuture([]);
      S().setPrevizScene(next);
      return next;
    });
  };

  const undo = () => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [scene, ...f.slice(0, 29)]);
    setSceneState(prev);
    S().setPrevizScene(prev);
  };

  const redo = () => {
    if (!future.length) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-29), scene]);
    setSceneState(next);
    S().setPrevizScene(next);
  };

  const activeCam = useMemo(
    () => scene.cameras.find((c) => c.id === activeCamId) ?? scene.cameras[0],
    [scene.cameras, activeCamId],
  );
  const selActor = selKind === "actor" ? scene.actors.find((a) => a.id === selId) : undefined;
  const selProp = selKind === "prop" ? scene.props.find((p) => p.id === selId) : undefined;
  const selCam = selKind === "camera" || selKind === "target" ? scene.cameras.find((c) => c.id === selId) ?? activeCam : undefined;

  const q = search.trim().toLowerCase();
  const actors = scene.actors.filter((a) => !q || a.label.toLowerCase().includes(q));
  const props = scene.props.filter((p) => !q || p.label.toLowerCase().includes(q));
  const cams = scene.cameras.filter((c) => !q || c.label.toLowerCase().includes(q));
  const totalCount = scene.actors.length + scene.props.length + scene.cameras.length;

  const selectItem = (kind: SelectKind, id: string) => {
    setSelKind(kind);
    setSelId(id);
    if (kind === "camera" || kind === "target") setActiveCamId(id);
  };

  const matchDirectorView = () => {
    const pose = vpRef.current?.getDirectorPose();
    const targetCam = selCam ?? activeCam;
    if (!pose || !targetCam) return;
    commit((s) => ({
      ...s,
      cameras: s.cameras.map((c) => (c.id === targetCam.id ? { ...c, position: pose.position, target: pose.target } : c)),
    }));
    S().toast(`Snapped "${targetCam.label}" to Director View`, "ok");
  };

  const addActor = () => {
    const idx = scene.actors.length + 1;
    const act: PrevizActor = {
      id: previzId("act"),
      label: `Actor ${idx}`,
      color: COLORS[(idx - 1) % 6],
      position: [((idx % 3) - 1) * 1.3, 0, 0.4],
      rotationY: 0,
      scale: 1,
      pose: "idle",
      visible: true,
    };
    commit((s) => ({ ...s, actors: [...s.actors, act] }));
    selectItem("actor", act.id);
  };

  const addProp = () => {
    const idx = scene.props.length + 1;
    const prop: PrevizProp = {
      id: previzId("prop"),
      label: `Prop ${String(idx).padStart(2, "0")}`,
      shape: "crate",
      color: "#475569",
      position: [((idx % 4) - 1.5) * 0.9, 0.45, -0.5],
      rotationY: 0,
      scale: [0.8, 0.8, 0.8],
      visible: true,
    };
    commit((s) => ({ ...s, props: [...s.props, prop] }));
    selectItem("prop", prop.id);
  };

  const addCamera = () => {
    const idx = scene.cameras.length + 1;
    const cam: PrevizCamera = {
      id: previzId("cam"),
      label: `Cam ${idx} Angle`,
      aspect: "16:9",
      focalMm: 35,
      position: [Math.sin(idx) * 3.5, 1.8, Math.cos(idx) * 4.2],
      target: [0, 1.15, -0.4],
      visible: true,
    };
    commit((s) => ({ ...s, cameras: [...s.cameras, cam] }));
    selectItem("camera", cam.id);
  };

  const handleCapture = () => {
    if (!activeCam || !vpRef.current) return;
    const url = vpRef.current.captureCamera(activeCam, { longSide: 960 });
    if (!url) return;
    const desc = describeCameraShot(scene, activeCam);
    S().capturePrevizToCanvas(url, activeCam.label, desc);
    commit((s) => ({
      ...s,
      snaps: [{ id: previzId("snap"), label: activeCam.label, cameraId: activeCam.id, dataUrl: url, prompt: desc, createdAt: Date.now() }, ...s.snaps.slice(0, 19)],
    }));
  };

  const handleSaveSnap = () => {
    if (!activeCam || !vpRef.current) return;
    const url = vpRef.current.captureCamera(activeCam, { longSide: 720 });
    if (!url) return;
    const desc = describeCameraShot(scene, activeCam);
    commit((s) => ({
      ...s,
      snaps: [{ id: previzId("snap"), label: `${activeCam.label} snap`, cameraId: activeCam.id, dataUrl: url, prompt: desc, createdAt: Date.now() }, ...s.snaps.slice(0, 19)],
    }));
    S().toast("Saved camera snapshot", "ok");
  };

  const handleSyncAllCams = () => {
    if (!vpRef.current || !scene.cameras.length) return;
    const shots = scene.cameras
      .map((cam) => {
        const dataUrl = vpRef.current!.captureCamera(cam, { longSide: 800 });
        return dataUrl ? { label: cam.label, dataUrl, prompt: describeCameraShot(scene, cam) } : null;
      })
      .filter((x): x is { label: string; dataUrl: string; prompt: string } => !!x);
    if (!shots.length) return;
    S().syncPrevizCamsToCanvas(shots, `${scene.name} · ${shots.length} cams`);
    S().set({ modal: null });
  };

  const handleRecordAB = async () => {
    const cam = selCam ?? activeCam;
    if (!cam || !vpRef.current) return;
    const poseA = cam.poseA ?? { position: cam.position, target: cam.target, focalMm: cam.focalMm, rollDeg: clampRoll(cam.rollDeg) };
    const poseB = cam.poseB ?? { position: [cam.position[0] * 0.6, cam.position[1] + 0.15, cam.position[2] - 1.5], target: cam.target, focalMm: Math.min(FOCAL_MAX, cam.focalMm + 7), rollDeg: clampRoll(cam.rollDeg) };
    const withPoses = { ...cam, poseA, poseB };
    setRecording("Capturing A/B frames…");
    try {
      const startUrl = vpRef.current.captureCamera({ ...cam, ...poseA }, { longSide: 960 });
      const endUrl = vpRef.current.captureCamera({ ...cam, ...poseB }, { longSide: 960 });
      if (startUrl && endUrl) {
        const blob = await vpRef.current.recordABWebm(withPoses, 2.2, (pct) => setRecording(`Recording WebM ${pct}%…`));
        const webmUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = webmUrl;
        a.download = `${cam.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-previz.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(webmUrl), 5000);
        S().createPrevizABWorkflow(startUrl, endUrl, cam.label, `${describeCameraShot(scene, withPoses)} Move: ${describeCameraMove(withPoses)}.`);
        S().toast("Exported A→B WebM & created wired First/Last-Frame flow", "ok");
      }
    } catch (e: any) {
      S().toast(e?.message ?? "Record A→B failed", "err");
    } finally {
      setRecording(null);
    }
  };

  const handleBuildFromPrompt = () => {
    if (!prompt.trim()) return;
    const next = buildSceneFromPrompt(prompt, scene);
    commit(() => next);
    setActiveCamId(next.cameras[0]?.id ?? "");
    selectItem("camera", next.cameras[0]?.id ?? "");
    S().toast("Built 3D blockout from prompt ($0 local)", "ok");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && /input|textarea|select/i.test(el.tagName)) return;
      const k = e.key.toLowerCase();
      if (e.key === "Escape") { e.preventDefault(); S().set({ modal: null }); return; }
      // In Camera View, WASD/Q/E fly the shot camera freely; keep W/E/R gizmo switches for Director View.
      if (viewMode === "camera") return;
      if (k === "w") setGizmoMode("translate");
      else if (k === "e") setGizmoMode("rotate");
      else if (k === "r") setGizmoMode("scale");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [S, viewMode]);

  const railTabs: [RailTab, typeof Layers, string][] = [
    ["scene", Layers, "Scene"],
    ["actors", Users, "Actors"],
    ["cams", Camera, "Cams"],
    ["props", Box, "Props"],
    ["light", Sun, "Light"],
    ["snaps", ImageIcon, "Snaps"],
  ];

  const showActors = tab === "scene" || tab === "actors";
  const showProps = tab === "scene" || tab === "props";
  const showCams = tab === "scene" || tab === "cams";

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-[#0c0e16] text-ink">
      {/* Top Bar */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-[#11131d] px-3">
        <button type="button" onClick={() => S().set({ modal: null })} className="grid h-7 w-7 place-items-center rounded-lg text-mute hover:bg-panel2 hover:text-ink" title="Close 3D Director Desk">
          <X size={16} />
        </button>
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent/20 text-accent"><Box size={15} /></span>
          <span className="text-xs font-bold tracking-tight">3D Director Desk</span>
          <select
            value={scene.setPreset}
            onChange={(e) => {
              const next = createStarterScene(e.target.value as SetPreset);
              commit(() => next);
              setActiveCamId(next.cameras[0]?.id ?? "");
              selectItem("camera", next.cameras[0]?.id ?? "");
            }}
            className="rounded-md border border-line bg-field px-2 py-1 text-[11px] text-mute outline-none hover:text-ink"
          >
            <option value="orbital">Orbital Station</option>
            <option value="studio">White-Box Studio</option>
            <option value="alley">Neon Alley (9:16)</option>
            <option value="tabletop">Product Tabletop</option>
          </select>
        </div>

        <div className="ml-2 flex items-center gap-0.5 border-l border-line pl-2">
          <button type="button" onClick={undo} disabled={!past.length} className="grid h-7 w-7 place-items-center rounded-lg text-mute hover:bg-panel2 hover:text-ink disabled:opacity-30" title="Undo"><Undo2 size={14} /></button>
          <button type="button" onClick={redo} disabled={!future.length} className="grid h-7 w-7 place-items-center rounded-lg text-mute hover:bg-panel2 hover:text-ink disabled:opacity-30" title="Redo"><Redo2 size={14} /></button>
        </div>

        <div className="mx-auto flex rounded-full border border-line bg-field p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("director")}
            className={cx("rounded-full px-3 py-1 text-[11px] font-medium transition", viewMode === "director" ? "bg-accent text-white" : "text-mute hover:text-ink")}
          >
            Director View
          </button>
          <button
            type="button"
            onClick={() => setViewMode("camera")}
            className={cx("rounded-full px-3 py-1 text-[11px] font-medium transition", viewMode === "camera" ? "bg-accent text-white" : "text-mute hover:text-ink")}
          >
            Camera View
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button type="button" onClick={handleSyncAllCams} className="flex h-7 items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2.5 text-[11px] font-medium hover:border-accent/50" title="Render every camera angle to a canvas frame grid">
            <Layers size={12} /> Sync All Cams
          </button>
          <button type="button" onClick={() => void handleRecordAB()} disabled={!!recording} className="flex h-7 items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2.5 text-[11px] font-medium hover:border-accent/50 disabled:opacity-50" title="Record A→B WebM animatic and create a wired First/Last-Frame workflow">
            {recording ? <Loader2 size={12} className="animate-spin" /> : <Film size={12} />} {recording ?? "Record A→B"}
          </button>
          <button type="button" onClick={handleCapture} className="flex h-7 items-center gap-1.5 rounded-lg bg-white px-3 text-[11px] font-semibold text-black transition hover:bg-slate-200">
            <Camera size={12} /> Capture → Canvas
          </button>
        </div>
      </header>

      {/* Main 3-Pane Workspace */}
      <div className="flex min-h-0 flex-1">
        {/* Icon Rail */}
        <nav className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-line bg-[#0f111a] py-2.5">
          {railTabs.map(([k, Icon, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cx("flex w-11 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[9px] font-medium transition", tab === k ? "bg-panel2 text-white" : "text-mute hover:text-ink")}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        {/* Hierarchy Panel */}
        <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-[#131520] p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold">Scene Hierarchy</span>
            <span className="font-mono text-[10px] text-mute">{totalCount}</span>
          </div>

          {tab !== "light" && tab !== "snaps" && (
            <div className="relative mb-3">
              <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search actors, props, cameras…"
                className="a2e-field !h-8 !pl-7 text-[11px]"
              />
            </div>
          )}

          <div className="flex-1 space-y-4 overflow-y-auto pr-0.5">
            {showActors && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-mute">
                  <span>Actors ({scene.actors.length})</span>
                  <button type="button" onClick={addActor} className="rounded p-0.5 hover:bg-panel2 hover:text-ink" title="Add actor"><Plus size={12} /></button>
                </div>
                <div className="space-y-0.5">
                  {actors.map((a) => (
                    <div
                      key={a.id}
                      onClick={() => selectItem("actor", a.id)}
                      className={cx("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] transition", selKind === "actor" && selId === a.id ? "bg-panel2 text-white" : "text-mute hover:bg-panel2/50 hover:text-ink")}
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: a.color }} />
                      <span className="flex-1 truncate">{a.label}</span>
                      <button type="button" onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, actors: s.actors.map((x) => (x.id === a.id ? { ...x, visible: !x.visible } : x)) })); }} className="hover:text-white">
                        {a.visible ? <Eye size={11} /> : <EyeOff size={11} className="opacity-50" />}
                      </button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, actors: s.actors.filter((x) => x.id !== a.id) })); }} className="hover:text-danger">
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showProps && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-mute">
                  <span>Props &amp; Sets ({scene.props.length})</span>
                  <button type="button" onClick={addProp} className="rounded p-0.5 hover:bg-panel2 hover:text-ink" title="Add prop"><Plus size={12} /></button>
                </div>
                <div className="space-y-0.5">
                  {props.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => selectItem("prop", p.id)}
                      className={cx("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] transition", selKind === "prop" && selId === p.id ? "bg-panel2 text-white" : "text-mute hover:bg-panel2/50 hover:text-ink")}
                    >
                      <Box size={11} className="shrink-0" />
                      <span className="flex-1 truncate">{p.label}</span>
                      <button type="button" onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, props: s.props.map((x) => (x.id === p.id ? { ...x, visible: !x.visible } : x)) })); }} className="hover:text-white">
                        {p.visible ? <Eye size={11} /> : <EyeOff size={11} className="opacity-50" />}
                      </button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, props: s.props.filter((x) => x.id !== p.id) })); }} className="hover:text-danger">
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {showCams && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-mute">
                  <span>Cameras ({scene.cameras.length})</span>
                  <button type="button" onClick={addCamera} className="rounded p-0.5 hover:bg-panel2 hover:text-ink" title="Add camera"><Plus size={12} /></button>
                </div>
                <div className="space-y-0.5">
                  {cams.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => selectItem("camera", c.id)}
                      className={cx("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] transition", activeCamId === c.id ? "bg-panel2 text-white" : "text-mute hover:bg-panel2/50 hover:text-ink")}
                    >
                      <Video size={11} className={cx("shrink-0", activeCamId === c.id && "text-amber-400")} />
                      <span className="flex-1 truncate">{c.label}</span>
                      {activeCamId === c.id && <span className="rounded bg-amber-500/20 px-1 text-[8px] font-bold text-amber-300">Act</span>}
                      {scene.cameras.length > 1 && (
                        <button type="button" onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, cameras: s.cameras.filter((x) => x.id !== c.id) })); }} className="hover:text-danger">
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === "light" && (
              <div className="space-y-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-mute">Lighting presets</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(LIGHT_PRESETS) as LightPreset[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => commit((s) => ({ ...s, lightPreset: k }))}
                      className={cx("rounded-lg border px-2 py-2 text-[11px] font-medium transition", scene.lightPreset === k ? "border-accent bg-accent/15 text-white" : "border-line bg-field text-mute hover:text-ink")}
                    >
                      {LIGHT_PRESETS[k].label}
                    </button>
                  ))}
                </div>
                <label className="block pt-2">
                  <div className="mb-1 flex justify-between text-[10px] text-mute"><span>Exposure</span><span className="font-mono text-ink">{scene.exposure.toFixed(2)}×</span></div>
                  <input type="range" min={0.5} max={1.8} step={0.05} value={scene.exposure} onChange={(e) => commit((s) => ({ ...s, exposure: Number(e.target.value) }))} className="a2e-range w-full" />
                </label>
              </div>
            )}

            {tab === "snaps" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px] font-semibold text-mute">
                  <span>Snapshots ({scene.snaps.length})</span>
                  <button type="button" onClick={handleSaveSnap} className="rounded bg-panel2 px-1.5 py-0.5 text-[9px] text-ink hover:bg-accent hover:text-white">+ Snap</button>
                </div>
                {scene.snaps.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-line py-6 text-center text-[10px] text-mute">No snapshots yet. Click Capture or + Snap.</div>
                ) : (
                  scene.snaps.map((sn) => (
                    <div key={sn.id} className="overflow-hidden rounded-lg border border-line bg-field">
                      {/* eslint-disable-next-line @next/next/no-img-element -- local captured WebGL data URL snapshot */}
                      <img src={sn.dataUrl} alt="" className="h-24 w-full object-cover" />
                      <div className="flex items-center justify-between gap-1 px-2 py-1 text-[10px]">
                        <span className="truncate">{sn.label}</span>
                        <div className="flex gap-1">
                          <a href={sn.dataUrl} download={`${sn.label.replace(/\s+/g, "-")}.jpg`} className="text-mute hover:text-white" title="Download"><Download size={11} /></a>
                          <button type="button" onClick={() => S().capturePrevizToCanvas(sn.dataUrl, sn.label, sn.prompt)} className="text-mute hover:text-accent" title="Send to canvas"><Plus size={11} /></button>
                          <button type="button" onClick={() => commit((s) => ({ ...s, snaps: s.snaps.filter((x) => x.id !== sn.id) }))} className="text-mute hover:text-danger"><Trash2 size={11} /></button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Center 3D Viewport */}
        <main className="relative min-w-0 flex-1 bg-[#06070d]">
          <PrevizViewport
            ref={vpRef}
            sceneData={scene}
            viewMode={viewMode}
            activeCameraId={activeCam?.id ?? ""}
            selectedId={selId}
            selectedKind={selKind}
            gizmoMode={gizmoMode}
            showGrid={showGrid}
            showThirds={showThirds}
            showCamPip={showCamPip}
            snapEnabled={snapEnabled}
            onToggleCamPip={() => setShowCamPip((v) => !v)}
            onEnterCameraView={() => setViewMode("camera")}
            onCycleCamera={(dir) => {
              if (scene.cameras.length < 2) return;
              const i = Math.max(0, scene.cameras.findIndex((c) => c.id === activeCam?.id));
              const next = scene.cameras[(i + dir + scene.cameras.length) % scene.cameras.length];
              if (next) selectItem("camera", next.id);
            }}
            onSelect={selectItem}
            onTransformEnd={(kind, id, pos, rotY, scale, nextTarget) => {
              commit((s) => {
                if (kind === "actor") return { ...s, actors: s.actors.map((a) => (a.id === id ? { ...a, position: pos, rotationY: rotY, scale: scale[0] } : a)) };
                if (kind === "prop") return { ...s, props: s.props.map((p) => (p.id === id ? { ...p, position: pos, rotationY: rotY, scale } : p)) };
                if (kind === "target") return { ...s, cameras: s.cameras.map((c) => (c.id === id ? { ...c, target: pos } : c)) };
                return { ...s, cameras: s.cameras.map((c) => (c.id === id ? { ...c, position: pos, ...(nextTarget ? { target: nextTarget } : {}) } : c)) };
              });
            }}
            onCameraPoseChange={(camId, pos, target) => {
              commit((s) => ({
                ...s,
                cameras: s.cameras.map((c) => (c.id === camId ? { ...c, position: pos, target } : c)),
              }));
            }}
          />

          {/* Axis Quick-Snap Bar + One-Click Match Director View */}
          {viewMode === "director" && (
            <div className="absolute right-3 top-3 flex flex-col items-end gap-1.5">
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-line bg-black/65 p-1.5 backdrop-blur">
                {([["+x", "+X", "text-red-400"], ["+y", "+Y", "text-emerald-400"], ["+z", "+Z", "text-sky-400"], ["reset", "Reset", "text-white"]] as const).map(([ax, lbl, cls]) => (
                  <button key={ax} type="button" onClick={() => vpRef.current?.snapAxis(ax as ViewAxis)} className={cx("flex items-center justify-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold hover:bg-white/10", cls)}>
                    {ax === "reset" && <RotateCcw size={9} />}
                    {lbl}
                  </button>
                ))}
                {([["-x", "-X"], ["-y", "-Y"], ["-z", "-Z"]] as const).map(([ax, lbl]) => (
                  <button key={ax} type="button" onClick={() => vpRef.current?.snapAxis(ax as ViewAxis)} className="rounded px-1.5 py-0.5 font-mono text-[9px] text-white/70 hover:bg-white/10 hover:text-white">
                    {lbl}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={matchDirectorView}
                className="flex items-center gap-1 rounded-full border border-amber-400/40 bg-black/75 px-2.5 py-1 text-[10px] font-medium text-amber-200 backdrop-blur transition hover:border-amber-300 hover:bg-amber-500/20"
                title="Move active camera to match your current Director View angle"
              >
                <Crosshair size={11} /> Snap Cam to View
              </button>
            </div>
          )}

          {/* Camera View flight hint pill */}
          {viewMode === "camera" && (
            <div className="pointer-events-none absolute right-3 top-3 rounded-full border border-white/15 bg-black/70 px-2.5 py-1 font-mono text-[9px] text-white/80 backdrop-blur">
              Drag orbit · Right-drag pan · Scroll zoom · WASD/Q·E fly · Shift fast
            </div>
          )}

          {/* Floating Gizmo / View Toolbar */}
          <div className="absolute bottom-16 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-line bg-black/70 px-2 py-1 backdrop-blur">
            {viewMode === "director" && (
              <>
                {([["translate", Move, "W"], ["rotate", RotateCw, "E"], ["scale", Scale, "R"]] as const).map(([m, Icon, key]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setGizmoMode(m)}
                    className={cx("flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium transition", gizmoMode === m ? "bg-accent text-white" : "text-white/75 hover:bg-white/10")}
                  >
                    <Icon size={11} /> {key}
                  </button>
                ))}
                <div className="mx-1 h-4 w-px bg-white/20" />
              </>
            )}
            <button type="button" onClick={() => setShowGrid((v) => !v)} className={cx("flex items-center gap-1 rounded-full px-2 py-1 text-[10px]", showGrid ? "bg-white/15 text-white" : "text-white/60 hover:text-white")}>
              <Grid3x3 size={11} /> Grid
            </button>
            <button type="button" onClick={() => setShowThirds((v) => !v)} className={cx("rounded-full px-2 py-1 text-[10px]", showThirds ? "bg-white/15 text-white" : "text-white/60 hover:text-white")}>
              Thirds
            </button>
            {viewMode === "director" && (
              <button
                type="button"
                onClick={() => setShowCamPip((v) => !v)}
                className={cx("flex items-center gap-1 rounded-full px-2 py-1 text-[10px]", showCamPip ? "bg-amber-500/25 text-amber-200" : "text-white/60 hover:text-white")}
                title="Toggle live real-time camera preview window"
              >
                <Camera size={11} /> Cam PiP
              </button>
            )}
            {viewMode === "director" && (
              <button type="button" onClick={() => setSnapEnabled((v) => !v)} className={cx("flex items-center gap-1 rounded-full px-2 py-1 text-[10px]", snapEnabled ? "bg-white/15 text-white" : "text-white/60 hover:text-white")}>
                <Magnet size={11} /> Snap
              </button>
            )}
          </div>

          {/* Prompt-to-Blockout Bar */}
          <div className="absolute bottom-3 left-1/2 flex w-[min(560px,92%)] -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-black/75 py-1 pl-3 pr-1 shadow-xl backdrop-blur">
            <Sparkles size={13} className="shrink-0 text-accent" />
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleBuildFromPrompt(); }}
              placeholder="Describe scene & camera move (e.g. 'Three people meet at the airlock. Push in.')"
              className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/40"
            />
            <button type="button" onClick={handleBuildFromPrompt} className="shrink-0 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-black hover:bg-slate-200">
              + Build
            </button>
          </div>
        </main>

        {/* Right Inspector */}
        <aside className="flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-l border-line bg-[#131520] p-3.5 text-xs">
          {selKind === "actor" && selActor ? (
            <>
              <div className="flex items-center justify-between">
                <span className="font-semibold">{selActor.label}</span>
                <span className="text-[10px] text-mute">Actor</span>
              </div>
              <label className="block">
                <div className="mb-1 text-[10px] text-mute">Label</div>
                <input className="a2e-field !h-8" value={selActor.label} onChange={(e) => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, label: e.target.value } : a)) }))} />
              </label>
              <div>
                <div className="mb-1 text-[10px] text-mute">Color</div>
                <div className="flex gap-1.5">
                  {COLORS.slice(0, 6).map((c) => (
                    <button key={c} type="button" onClick={() => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, color: c } : a)) }))} className={cx("h-5 w-5 rounded-full border-2", selActor.color === c ? "border-white" : "border-transparent")} style={{ background: c }} />
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 text-[10px] text-mute">Pose</div>
                <div className="grid grid-cols-3 gap-1">
                  {POSES.map((pose) => (
                    <button key={pose} type="button" onClick={() => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, pose } : a)) }))} className={cx("rounded-md border py-1 text-[10px] capitalize", selActor.pose === pose ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink")}>
                      {pose}
                    </button>
                  ))}
                </div>
              </div>
              <VecInput label="Position" value={selActor.position} onChange={(v) => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, position: v } : a)) }))} />
              <label className="block">
                <div className="mb-1 flex justify-between text-[10px] text-mute"><span>Rotation Y</span><span className="font-mono">{Math.round((selActor.rotationY * 180) / Math.PI)}°</span></div>
                <input type="range" min={-Math.PI} max={Math.PI} step={0.05} value={selActor.rotationY} onChange={(e) => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, rotationY: Number(e.target.value) } : a)) }))} className="a2e-range w-full" />
              </label>
              <label className="block">
                <div className="mb-1 flex justify-between text-[10px] text-mute"><span>Scale</span><span className="font-mono">{selActor.scale.toFixed(2)}×</span></div>
                <input type="range" min={0.5} max={1.8} step={0.05} value={selActor.scale} onChange={(e) => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, scale: Number(e.target.value) } : a)) }))} className="a2e-range w-full" />
              </label>
              <div className="mt-auto flex gap-2">
                <button type="button" onClick={() => { const copy = { ...selActor, id: previzId("act"), position: [selActor.position[0] + 0.8, selActor.position[1], selActor.position[2]] as Vec3 }; commit((s) => ({ ...s, actors: [...s.actors, copy] })); selectItem("actor", copy.id); }} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-line bg-panel2 py-1.5 text-[11px] hover:border-accent">
                  <Copy size={12} /> Duplicate
                </button>
                <button type="button" onClick={() => { commit((s) => ({ ...s, actors: s.actors.filter((a) => a.id !== selActor.id) })); setSelKind("camera"); }} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-danger py-1.5 text-[11px] font-semibold text-white">
                  <Trash2 size={12} /> Delete
                </button>
              </div>
            </>
          ) : selKind === "prop" && selProp ? (
            <>
              <div className="flex items-center justify-between">
                <span className="font-semibold">{selProp.label}</span>
                <span className="text-[10px] text-mute">Prop</span>
              </div>
              <label className="block">
                <div className="mb-1 text-[10px] text-mute">Label</div>
                <input className="a2e-field !h-8" value={selProp.label} onChange={(e) => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, label: e.target.value } : p)) }))} />
              </label>
              <div>
                <div className="mb-1 text-[10px] text-mute">Shape</div>
                <div className="grid grid-cols-3 gap-1">
                  {SHAPES.map((shape) => (
                    <button key={shape} type="button" onClick={() => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, shape } : p)) }))} className={cx("rounded-md border py-1 text-[10px] capitalize", selProp.shape === shape ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink")}>
                      {shape}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 text-[10px] text-mute">Color</div>
                <div className="flex flex-wrap gap-1.5">
                  {COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, color: c } : p)) }))} className={cx("h-5 w-5 rounded-full border-2", selProp.color === c ? "border-white" : "border-transparent")} style={{ background: c }} />
                  ))}
                </div>
              </div>
              <VecInput label="Position" value={selProp.position} onChange={(v) => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, position: v } : p)) }))} />
              <VecInput label="Scale" value={selProp.scale} step={0.05} onChange={(v) => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, scale: [Math.max(0.1, v[0]), Math.max(0.1, v[1]), Math.max(0.1, v[2])] } : p)) }))} />
              <label className="block">
                <div className="mb-1 flex justify-between text-[10px] text-mute"><span>Rotation Y</span><span className="font-mono">{Math.round((selProp.rotationY * 180) / Math.PI)}°</span></div>
                <input type="range" min={-Math.PI} max={Math.PI} step={0.05} value={selProp.rotationY} onChange={(e) => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, rotationY: Number(e.target.value) } : p)) }))} className="a2e-range w-full" />
              </label>
              <button type="button" onClick={() => { commit((s) => ({ ...s, props: s.props.filter((p) => p.id !== selProp.id) })); setSelKind("camera"); }} className="mt-auto flex items-center justify-center gap-1 rounded-lg bg-danger py-2 text-[11px] font-semibold text-white">
                <Trash2 size={12} /> Delete Prop
              </button>
            </>
          ) : selCam ? (
            <>
              <div className="flex items-center justify-between">
                <span className="font-semibold">{selCam.label}</span>
                <span className="text-[10px] text-mute">Camera</span>
              </div>
              <label className="block">
                <div className="mb-1 text-[10px] text-mute">Camera Label</div>
                <input className="a2e-field !h-8" value={selCam.label} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, label: e.target.value } : c)) }))} />
              </label>
              <div>
                <div className="mb-1 text-[10px] text-mute">Aspect Ratio</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ASPECT_OPTIONS.map((ar) => (
                    <button key={ar} type="button" onClick={() => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, aspect: ar } : c)) }))} className={cx("rounded-full border py-1.5 text-[11px] font-medium transition", selCam.aspect === ar ? "border-white/60 bg-panel2 text-white" : "border-line bg-field text-mute hover:text-ink")}>
                      {ar}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between text-[10px] text-mute"><span>Focal Length (mm)</span><span className="font-mono text-white">{selCam.focalMm}mm</span></div>
                <input type="range" min={FOCAL_MIN} max={FOCAL_MAX} step={1} value={selCam.focalMm} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, focalMm: Number(e.target.value) } : c)) }))} className="a2e-range w-full" />
                <div className="flex flex-wrap gap-1">
                  {LENS_PRESETS.map((mm) => (
                    <button key={mm} type="button" onClick={() => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, focalMm: mm } : c)) }))} className={cx("rounded border px-1.5 py-0.5 font-mono text-[9px] transition", selCam.focalMm === mm ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink")}>
                      {mm}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-mute">
                  <span>Dutch Angle (Roll)</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-white">{clampRoll(selCam.rollDeg)}°</span>
                    {clampRoll(selCam.rollDeg) !== 0 && (
                      <button type="button" onClick={() => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, rollDeg: 0 } : c)) }))} className="text-[9px] text-accent hover:underline">Reset</button>
                    )}
                  </div>
                </div>
                <input type="range" min={ROLL_MIN} max={ROLL_MAX} step={1} value={clampRoll(selCam.rollDeg)} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, rollDeg: Number(e.target.value) } : c)) }))} className="a2e-range w-full" />
              </div>
              <VecInput label="Camera Position" value={selCam.position} onChange={(v) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, position: v } : c)) }))} />
              <VecInput label="Look Target" value={selCam.target} onChange={(v) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, target: v } : c)) }))} />

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode("director");
                    selectItem(selKind === "target" ? "camera" : "target", selCam.id);
                    setGizmoMode("translate");
                  }}
                  className={cx("flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10px] font-medium", selKind === "target" ? "border-amber-400 bg-amber-500/20 text-amber-200" : "border-line bg-field text-mute hover:text-ink")}
                >
                  <Crosshair size={11} /> {selKind === "target" ? "Dragging Target" : "Drag Look Target"}
                </button>
                <button
                  type="button"
                  onClick={matchDirectorView}
                  className="rounded-lg border border-line bg-field py-1.5 text-[10px] font-medium text-mute hover:border-amber-400/50 hover:text-amber-200"
                  title="Snap camera position and aim to the current Director View orbit"
                >
                  Match Director View
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button type="button" onClick={() => setViewMode((v) => (v === "camera" ? "director" : "camera"))} className="rounded-lg bg-white py-2 text-[11px] font-semibold text-black hover:bg-slate-200">
                  {viewMode === "camera" ? "Exit Cam View" : "Enter Cam View"}
                </button>
                <button type="button" onClick={handleSaveSnap} className="rounded-lg border border-line bg-panel2 py-2 text-[11px] font-medium hover:border-accent">
                  Save Snap
                </button>
                <button
                  type="button"
                  onClick={() => {
                    commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, poseA: { position: [...c.position], target: [...c.target], focalMm: c.focalMm, rollDeg: clampRoll(c.rollDeg) } } : c)) }));
                    S().toast("Saved Start Pose A", "ok");
                  }}
                  className={cx("rounded-lg border py-1.5 text-[10px] font-medium", selCam.poseA ? "border-ok/40 bg-ok-soft text-ok" : "border-line bg-field text-mute hover:text-ink")}
                >
                  {selCam.poseA ? "✓ Start A Set" : "Set Start A"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, poseB: { position: [...c.position], target: [...c.target], focalMm: c.focalMm, rollDeg: clampRoll(c.rollDeg) } } : c)) }));
                    S().toast("Saved End Pose B", "ok");
                  }}
                  className={cx("rounded-lg border py-1.5 text-[10px] font-medium", selCam.poseB ? "border-ok/40 bg-ok-soft text-ok" : "border-line bg-field text-mute hover:text-ink")}
                >
                  {selCam.poseB ? "✓ End B Set" : "Set End B"}
                </button>
              </div>

              {selCam.poseA && selCam.poseB && (
                <div className="rounded-lg border border-line bg-field px-2.5 py-2 text-[10px] text-mute">
                  Move: <span className="text-ink">{describeCameraMove(selCam)}</span>
                </div>
              )}

              {scene.cameras.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const remaining = scene.cameras.filter((c) => c.id !== selCam.id);
                    commit((s) => ({ ...s, cameras: remaining }));
                    setActiveCamId(remaining[0]?.id ?? "");
                    setSelId(remaining[0]?.id ?? null);
                  }}
                  className="mt-auto flex items-center justify-center gap-1.5 rounded-lg bg-[#e06a4a] py-2 text-[11px] font-semibold text-white hover:brightness-110"
                >
                  <Trash2 size={12} /> Delete Camera
                </button>
              )}
            </>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
