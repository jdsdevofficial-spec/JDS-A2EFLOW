"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Box,
  Camera,
  Clapperboard,
  Copy,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FileImage,
  Film,
  Fingerprint,
  Grid3x3,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Lightbulb,
  Loader2,
  Lock,
  Magnet,
  Move,
  Orbit,
  Play,
  Package,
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
  Unlock,
  Users,
  Video,
  X,
} from "lucide-react";
import {
  ACTOR_SCALE_MAX,
  ACTOR_SCALE_MIN,
  ASPECT_OPTIONS,
  CAMERA_MOVE_CATEGORIES,
  CAMERA_MOVE_TEMPLATES,
  DEFAULT_PROP_LIGHT,
  FOCAL_MAX,
  FOCAL_MIN,
  LENS_PRESETS,
  LIGHT_PRESETS,
  SENSOR_FORMATS,
  estimateDepthOfField,
  focalLengthToFov,
  PROP_GALLERY,
  PROP_GALLERY_CATEGORIES,
  PROP_LIGHT_COLORS,
  ROLL_MAX,
  ROLL_MIN,
  SPECIES_META,
  SPECIES_OPTIONS,
  actorScaleVec,
  applyCameraMoveTemplate,
  buildSceneFromPrompt,
  clampRoll,
  createGalleryProp,
  createStarterScene,
  describeCameraMove,
  describeCameraShot,
  exportSnapsContactSheetDataUrl,
  exportDimensions,
  isLightShape,
  previzId,
  sampleCameraMovePose,
  snapshotPrevizScene,
  reviseApprovedPrevizShot,
  duplicatePrevizShot,
  setCameraFocalMm,
  setCameraRollDeg,
  soulBrief,
  type ActorSpecies,
  type CameraMoveCategory,
  type LightPreset,
  type PrevizActor,
  type PrevizCamera,
  type PrevizProp,
  type PrevizScene,
  type PrevizSnap,
  type PrevizSequenceSettings,
  type PrevizSequenceAudioTrack,
  type PrevizShotTransition,
  type PropGalleryCategory,
  type PropGalleryItem,
  type SetPreset,
  type Vec3,
} from "../lib/previz";
import { PrevizViewport, type GizmoMode, type PrevizViewportHandle, type SelectKind, type ViewAxis } from "./PrevizViewport";
import { previzSendTargets, previzVideoReferenceTargets, useStore } from "../lib/store";
import { MODELS, defaultParams, getDef } from "../lib/registry";
import { buildPrevizShotNode, buildPrevizVideoReferenceNode, inspectPrevizShot, previzShotImagePortId } from "../lib/previzShot";
import { cx } from "./ui";
import { analyzeShotContinuity, shotGenerationPrompt, totalPlannedDuration } from "../lib/previzProduction";
import { exportStoryboardWebm } from "../lib/storyboard";
import {
  analyzeCameraStitching,
  buildSequenceClips,
  buildSequenceTimeline,
  resolveSequenceSettings,
  sequenceManifest,
  sequenceSourceSummary,
  stitchCameraPaths,
  suggestShotTransition,
  totalSequenceDuration,
  validateSequenceSources,
  type SequenceClipSource,
} from "../lib/previzStitching";

type RailTab = "scene" | "actors" | "soul" | "cams" | "moves" | "props" | "light" | "snaps" | "sequence";

const COLORS = ["#38bdf8", "#fb7185", "#f59e0b", "#34d399", "#a78bfa", "#f97316", "#475569", "#94a3b8"];


/** FileReader → data URL, for packaging a recorded WebM blob into a canvas media node. */
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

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
  const canvasNodes = useStore((s) => s.nodes);
  const canvasEdges = useStore((s) => s.edges);
  const canvasRuntime = useStore((s) => s.runtime);
  // Where "Capture → Node" sends the frame: model nodes with a free picture input, kept in sync
  // with the canvas so a seat that fills up drops its node out of the list immediately.
  const sendTargets = previzSendTargets(canvasNodes, canvasEdges);
  const videoReferenceTargets = previzVideoReferenceTargets(canvasNodes, canvasEdges);
  const [sendTargetId, setSendTargetId] = useState("");
  const [videoReferenceTargetKey, setVideoReferenceTargetKey] = useState("");
  const sendTarget = sendTargets.find((n) => n.id === sendTargetId) ?? sendTargets[0] ?? null;
  const videoReferenceTarget = videoReferenceTargets.find((target) => target.key === videoReferenceTargetKey) ?? videoReferenceTargets[0] ?? null;
  const vpRef = useRef<PrevizViewportHandle>(null);

  const [scene, setSceneState] = useState<PrevizScene>(() => {
    const initial = savedScene ?? createStarterScene("orbital");
    return { ...initial, id: initial.id ?? previzId("scene") };
  });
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
  const [lockScale, setLockScale] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [prompt, setPrompt] = useState("Three people meet at the airlock. Push in from a wide shot.");
  const [recording, setRecording] = useState<string | null>(null);
  const [packaging, setPackaging] = useState<string | null>(null);
  const [exportingSheet, setExportingSheet] = useState(false);
  const [sequenceExport, setSequenceExport] = useState<string | null>(null);
  const [sequencePreviewUrl, setSequencePreviewUrl] = useState<string | null>(null);
  const [sequenceAudioUrl, setSequenceAudioUrl] = useState("");
  const [sequenceAudioLabel, setSequenceAudioLabel] = useState("Score");
  const [moveCategory, setMoveCategory] = useState<CameraMoveCategory>("all");
  const [previewing, setPreviewing] = useState(false);
  const [galleryMode, setGalleryMode] = useState<null | "add" | "replace">(null);
  const [galleryCat, setGalleryCat] = useState<PropGalleryCategory | "all">("all");
  const [galleryQuery, setGalleryQuery] = useState("");
  const [referenceDrafts, setReferenceDrafts] = useState<Record<string, string>>({});
  const [settingsDrafts, setSettingsDrafts] = useState<Record<string, string>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [reviewMode, setReviewMode] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [reviewPlaying, setReviewPlaying] = useState(false);
  const [movePresetLabel, setMovePresetLabel] = useState("");
  const [movePresetId, setMovePresetId] = useState("");
  useEffect(() => () => { if (sequencePreviewUrl) URL.revokeObjectURL(sequencePreviewUrl); }, [sequencePreviewUrl]);
  const continuityFindings = useMemo(() => analyzeShotContinuity(scene.snaps), [scene.snaps]);
  const sequenceSettings = useMemo(() => resolveSequenceSettings(scene.sequenceSettings), [scene.sequenceSettings]);
  const cameraStitchFindings = useMemo(() => analyzeCameraStitching(scene.snaps), [scene.snaps]);
  const sequenceContinuityFindings = useMemo(() => continuityFindings.filter((finding) => {
    if (finding.category === "cast" || finding.category === "screen-direction") return sequenceSettings.preserveCharacterContinuity;
    return sequenceSettings.preserveEnvironmentContinuity;
  }), [continuityFindings, sequenceSettings.preserveCharacterContinuity, sequenceSettings.preserveEnvironmentContinuity]);
  const sequenceSources = useMemo(() => Object.fromEntries(scene.snaps.map((shot) => {
    const linkedCandidates = (shot.linkedNodeIds ?? []).flatMap((nodeId) => {
      const node = canvasNodes.find((candidate) => candidate.id === nodeId);
      return (canvasRuntime[nodeId]?.results ?? []).filter((result) => result.type === "video" && result.url).map((result) => ({ ...result, modelId: typeof node?.data.modelId === "string" ? node.data.modelId : undefined, providerId: canvasRuntime[nodeId]?.runGateway, nodeId }));
    });
    const linked = linkedCandidates.find((result) => result.nodeId === shot.runNodeId) ?? linkedCandidates[0];
    const direct = shot.generatedResults?.find((result) => result.type === "video" && result.url);
    const result = linked ?? direct;
    return [shot.id, result ? { url: result.url, kind: "video" as const, modelId: result.modelId, providerId: result.providerId } : undefined];
  })) as Record<string, SequenceClipSource | undefined>, [scene.snaps, canvasNodes, canvasRuntime]);
  const sequenceClips = useMemo(() => buildSequenceClips(scene.snaps, sequenceSources, sequenceSettings), [scene.snaps, sequenceSources, sequenceSettings]);
  const sequenceTimeline = useMemo(() => buildSequenceTimeline(scene.snaps, sequenceSettings), [scene.snaps, sequenceSettings]);
  const sequenceSummary = useMemo(() => sequenceSourceSummary(sequenceClips), [sequenceClips]);
  const sequenceRunSummary = useMemo(() => scene.snaps.reduce((summary, shot) => {
    if (!shot.runNodeId) return summary;
    const runtime = canvasRuntime[shot.runNodeId];
    if (runtime?.results?.some((result) => result.type === "video")) summary.complete++;
    else if (runtime?.status === "error") summary.failed++;
    else if (["queued", "uploading", "submitting", "processing", "resuming"].includes(runtime?.status ?? "")) summary.running++;
    else summary.staged++;
    return summary;
  }, { staged: 0, running: 0, complete: 0, failed: 0 }), [scene.snaps, canvasRuntime]);
  const sequenceSourceWarnings = useMemo(() => validateSequenceSources(sequenceClips), [sequenceClips]);

  const commit = (updater: (prev: PrevizScene) => PrevizScene) => {
    setSceneState((prev) => {
      const updated = updater(prev);
      const next = { ...updated, id: updated.id ?? prev.id ?? previzId("scene") };
      setPast((p) => [...p.slice(-29), prev]);
      setFuture([]);
      S().setPrevizScene(next);
      return next;
    });
  };
  const updateShot = (shotId: string, patch: Partial<PrevizSnap>) => commit((s) => ({
    ...s, snaps: s.snaps.map((shot) => shot.id === shotId ? {
      ...shot,
      ...patch,
      workflowState: patch.workflowState ?? (patch.approvalState === "approved" ? "approved" : shot.approvalState === "approved" ? shot.workflowState : "ready-for-review"),
    } : shot),
  }));
  const prepareShotGeneration = (shot: PrevizSnap) => {
    if (shot.approvalState !== "approved") {
      S().toast("Approve this exact shot revision before preparing generation.", "err");
      return;
    }
    try {
      const mediaNodeId = S().capturePrevizToCanvas(shot.dataUrl, shot.label, shot.prompt);
      const mediaPosition = S().nodes.find((candidate) => candidate.id === mediaNodeId)?.position ?? { x: 80, y: 120 };
      const node = buildPrevizShotNode(shot, { x: mediaPosition.x + 380, y: mediaPosition.y });
      const imagePort = previzShotImagePortId(shot);
      S().addNode(node);
      if (imagePort) S().connect({ source: mediaNodeId, sourceHandle: "out", target: node.id, targetHandle: imagePort });
      updateShot(shot.id, { runNodeId: node.id, linkedNodeIds: [...new Set([...(shot.linkedNodeIds ?? []), node.id])], workflowState: "approved" });
      S().toast("Generation node prepared from the approved shot. Review its live quote, then use the canvas Run approval gate to submit.", "ok");
    } catch (error) {
      S().toast(error instanceof Error ? error.message : "Could not prepare shot generation.", "err");
    }
  };
  const sendRenderedShotAsVideoReference = (shot: PrevizSnap) => {
    const source = sequenceSources[shot.id];
    if (!source || source.kind !== "video") {
      S().toast("This shot has no generated video output yet. Generate and link a video result first; the previz still is not a video reference.", "info");
      return;
    }
    if (!videoReferenceTarget) {
      S().toast("No canvas model currently has a free video input. Choose or prepare a model with a video-reference port.", "info");
      return;
    }
    try {
      const target = videoReferenceTarget;
      const sourceNode = buildPrevizVideoReferenceNode(shot, source.url, {
        x: target.node.position.x - 380,
        y: target.node.position.y + 220,
      });
      S().addNode(sourceNode);
      S().connect({ source: sourceNode.id, sourceHandle: "out", target: target.node.id, targetHandle: target.port.id });
      updateShot(shot.id, { videoReferenceNodeIds: [...new Set([...(shot.videoReferenceNodeIds ?? []), sourceNode.id])] });
      S().toast(`Linked the rendered video for “${shot.label}” to ${target.node.data.title || target.node.data.modelId} · ${target.port.label}. Inspect this video input before running.`, "ok");
    } catch (error) {
      S().toast(error instanceof Error ? error.message : "Could not link this rendered video reference.", "err");
    }
  };

  const prepareApprovedSequence = () => {
    const eligible = scene.snaps.filter((shot) => shot.approvalState === "approved" && !shot.runNodeId && inspectPrevizShot(shot).ready);
    if (!eligible.length) {
      S().toast("No approved, unprepared shots have a valid video model and required inputs. Review each shot’s readiness notes.", "info");
      return;
    }
    eligible.forEach(prepareShotGeneration);
    S().toast(`Prepared ${eligible.length} approved shot${eligible.length === 1 ? "" : "s"} as canvas nodes. Review per-shot inputs and quotes; generation is not submitted automatically.`, "ok");
  };

  const addShotComment = (shot: PrevizSnap) => {
    const text = (commentDrafts[shot.id] ?? "").trim();
    if (!text) return;
    const comment = { id: previzId("comment"), revision: shot.revision ?? 1, author: "Director", text, createdAt: Date.now() };
    updateShot(shot.id, { comments: [...(shot.comments ?? []), comment] });
    setCommentDrafts((drafts) => ({ ...drafts, [shot.id]: "" }));
  };
  const duplicateShot = (shotId: string) => commit((s) => {
    const index = s.snaps.findIndex((shot) => shot.id === shotId);
    if (index < 0) return s;
    const copy = duplicatePrevizShot(s.snaps[index], previzId("snap"));
    const snaps = [...s.snaps];
    snaps.splice(index + 1, 0, copy);
    return { ...s, snaps };
  });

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
  // Canvas Character profiles ("souls") — shown in their own rail tab and resolved live
  // into shot prompts for any actor linked to them.
  const soulNodes = useMemo(() => canvasNodes.filter((n) => n.type === "character"), [canvasNodes]);
  const soulTexts = useMemo(
    () => Object.fromEntries(soulNodes.map((n) => [n.id, String(n.data.description ?? "")])),
    [soulNodes],
  );
  const filteredMoves = useMemo(
    () =>
      CAMERA_MOVE_TEMPLATES.filter((m) => {
        if (moveCategory !== "all" && m.category !== moveCategory) return false;
        if (!q) return true;
        return m.label.toLowerCase().includes(q) || m.code.toLowerCase().includes(q) || m.summary.toLowerCase().includes(q);
      }),
    [moveCategory, q],
  );
  const totalCount = scene.actors.length + scene.props.length + scene.cameras.length;

  const handleApplyMove = (templateId: string) => {
    const targetCam = selCam ?? activeCam;
    if (!targetCam) return;
    const tpl = CAMERA_MOVE_TEMPLATES.find((m) => m.id === templateId);
    commit((s) => ({
      ...s,
      cameras: s.cameras.map((c) => (c.id === targetCam.id ? applyCameraMoveTemplate(c, templateId) : c)),
    }));
    selectItem("camera", targetCam.id);
    if (tpl) S().toast(`Applied ${tpl.code} · ${tpl.label} to ${targetCam.label}`, "ok");
  };

  const saveCustomMove = () => {
    const cam = selCam ?? activeCam;
    if (!cam?.poseA || !cam.poseB) { S().toast("Set Start A and End B before saving a custom move.", "err"); return; }
    const id = previzId("move");
    const preset = { id, label: movePresetLabel.trim() || `Custom move ${(scene.movePresets?.length ?? 0) + 1}`, path: cam.movePath ?? "linear", durationSec: cam.moveDurationSec ?? 2.4, easing: cam.moveEasing ?? "ease-in-out", poseA: structuredClone(cam.poseA), poseB: structuredClone(cam.poseB), waypoints: structuredClone(cam.waypoints ?? []) };
    commit((s) => ({ ...s, movePresets: [...(s.movePresets ?? []), preset] }));
    setMovePresetId(id);
    setMovePresetLabel("");
    S().toast(`Saved “${preset.label}” to this scene's move library.`, "ok");
  };

  const applyCustomMove = () => {
    const cam = selCam ?? activeCam;
    const preset = scene.movePresets?.find((item) => item.id === movePresetId);
    if (!cam || !preset) return;
    commit((s) => ({ ...s, cameras: s.cameras.map((item) => item.id === cam.id ? { ...item, position: [...preset.poseA.position], target: [...preset.poseA.target], focalMm: preset.poseA.focalMm, poseA: structuredClone(preset.poseA), poseB: structuredClone(preset.poseB), waypoints: structuredClone(preset.waypoints ?? []), movePath: preset.path, moveTemplateId: undefined, moveDurationSec: preset.durationSec, moveEasing: preset.easing } : item) }));
    S().toast(`Applied saved move “${preset.label}”.`, "ok");
  };

  const handlePreviewMove = async (camOverride?: PrevizCamera) => {
    const cam = camOverride ?? selCam ?? activeCam;
    if (!cam || !vpRef.current || !cam.poseA || !cam.poseB || previewing) return;
    setPreviewing(true);
    try {
      await vpRef.current.previewMove(cam, cam.moveDurationSec ?? 2.4);
    } finally {
      setPreviewing(false);
    }
  };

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

  const addActor = (species: ActorSpecies = "human") => {
    const idx = scene.actors.length + 1;
    const meta = SPECIES_META[species];
    const act: PrevizActor = {
      id: previzId("act"),
      label: species === "human" ? `Actor ${idx}` : `${meta.label} ${idx}`,
      species,
      color: species === "human" ? COLORS[(idx - 1) % 6] : meta.defaultColor,
      position: [((idx % 3) - 1) * 1.3, species === "bird" ? 1.0 : 0, 0.4],
      rotationY: 0,
      scale: [1, 1, 1],
      pose: meta.poses[0],
      visible: true,
    };
    commit((s) => ({ ...s, actors: [...s.actors, act] }));
    selectItem("actor", act.id);
  };

  /** Stage a canvas Character profile as a previz actor carrying its soul link. */
  const addSoulActor = (profile: { id: string; data: { title?: unknown; description?: unknown } }) => {
    if (scene.actors.some((a) => a.soulId === profile.id)) return;
    const idx = scene.actors.length + 1;
    const title = String(profile.data.title ?? "").trim();
    const act: PrevizActor = {
      id: previzId("act"),
      label: title || "Character",
      species: "human",
      color: COLORS[(idx - 1) % 6],
      position: [((idx % 3) - 1) * 1.3, 0, 0.4],
      rotationY: 0,
      scale: [1, 1, 1],
      pose: SPECIES_META.human.poses[0],
      visible: true,
      soulId: profile.id,
    };
    commit((s) => ({ ...s, actors: [...s.actors, act] }));
    selectItem("actor", act.id);
  };

  const moveSnap = (idx: number, dir: -1 | 1) => {
    commit((s) => {
      const next = [...s.snaps];
      const to = idx + dir;
      if (to < 0 || to >= next.length) return s;
      [next[idx], next[to]] = [next[to], next[idx]];
      return { ...s, snaps: next };
    });
  };

  const updateSequenceSettings = (patch: Partial<PrevizSequenceSettings>) => commit((s) => ({
    ...s,
    sequenceSettings: { ...resolveSequenceSettings(s.sequenceSettings), ...patch },
  }));

  const updateEdgeTransition = (shotId: string, transition: PrevizShotTransition, durationSec?: number) => {
    const prior = sequenceSettings.transitions[shotId] ?? { type: transition, durationSec: 0.5 };
    updateSequenceSettings({ transitions: { ...sequenceSettings.transitions, [shotId]: { ...prior, type: transition, ...(durationSec == null ? {} : { durationSec }) } } });
  };

  const autoSuggestSequenceTransitions = () => {
    const transitions = { ...sequenceSettings.transitions };
    for (let i = 0; i < scene.snaps.length - 1; i++) {
      const shot = scene.snaps[i];
      transitions[shot.id] = suggestShotTransition(shot, scene.snaps[i + 1]);
    }
    updateSequenceSettings({ transitions });
    S().toast("Transition suggestions applied. Review every cut; these are advisory editorial choices.", "ok");
  };

  const applyContinuousCameraStitch = () => {
    const stitched = stitchCameraPaths(scene.snaps, { preserveApproved: true, matchMotion: sequenceSettings.matchMotion });
    const protectedCount = scene.snaps.filter((shot) => shot.approvalState === "approved").length;
    commit((s) => ({ ...s, snaps: stitched, sequenceSettings: { ...resolveSequenceSettings(s.sequenceSettings), cameraMode: "continuous-camera" } }));
    S().toast(protectedCount ? `Matched draft camera endpoints. ${protectedCount} approved shot${protectedCount === 1 ? " was" : "s were"} preserved unchanged; start a new revision to stitch those.` : "Camera path endpoints matched across the sequence.", protectedCount ? "info" : "ok");
  };

  const addSequenceAudioTrack = () => {
    const url = sequenceAudioUrl.trim();
    if (!url) return;
    if (!/^https:\/\//i.test(url) && !/^data:audio\//i.test(url)) {
      S().toast("Use an HTTPS audio URL or an audio data URL.", "err");
      return;
    }
    const track: PrevizSequenceAudioTrack = { id: previzId("audio"), url, label: sequenceAudioLabel.trim() || "Score", startSec: 0, gain: 1 };
    updateSequenceSettings({ audioTracks: [...sequenceSettings.audioTracks, track] });
    setSequenceAudioUrl("");
  };

  const downloadSequenceManifest = () => {
    const payload = JSON.stringify(sequenceManifest(scene.snaps, sequenceSettings, sequenceSources), null, 2);
    const url = URL.createObjectURL(new Blob([payload], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${(sequenceSettings.title || scene.name).toLowerCase().replace(/[^a-z0-9]+/g, "-") || "previz-sequence"}-edl.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const renderSequenceVideo = async (mode: "preview" | "download") => {
    if (!sequenceClips.length) {
      S().toast("Capture at least one shot before rendering a sequence.", "info");
      return;
    }
    setSequenceExport(mode === "preview" ? "Rendering preview…" : "Preparing export…");
    try {
      const dimensions = exportDimensions(sequenceSettings.outputAspect, sequenceSettings.outputLongSide);
      const blob = await exportStoryboardWebm(sequenceClips, {
        width: dimensions.w,
        height: dimensions.h,
        frameRate: sequenceSettings.frameRate,
        audioTracks: sequenceSettings.syncAudio ? sequenceSettings.audioTracks : [],
        includeClipAudio: sequenceSettings.syncAudio,
        burnCaptions: false,
        onProgress: (_pct, label) => setSequenceExport(label),
      });
      const url = URL.createObjectURL(blob);
      if (mode === "preview") {
        if (sequencePreviewUrl) URL.revokeObjectURL(sequencePreviewUrl);
        setSequencePreviewUrl(url);
        return;
      }
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${(sequenceSettings.title || scene.name).toLowerCase().replace(/[^a-z0-9]+/g, "-") || "previz-sequence"}.webm`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      S().toast("Sequence WebM exported with normalized framing, transitions, and enabled audio.", "ok");
    } catch (error) {
      S().toast(error instanceof Error ? error.message : "Sequence render failed.", "err");
    } finally {
      setSequenceExport(null);
    }
  };

  const handlePreviewSequence = () => void renderSequenceVideo("preview");
  const handleExportSequenceVideo = () => void renderSequenceVideo("download");
  const closeSequencePreview = () => {
    if (sequencePreviewUrl) URL.revokeObjectURL(sequencePreviewUrl);
    setSequencePreviewUrl(null);
  };

  const handleExportStoryboard = () => {
    if (!scene.snaps.length) {
      S().toast("Capture at least one snapshot first", "info");
      return;
    }
    S().exportPrevizSnapsToStoryboard(
      scene.snaps.map((sn) => ({ label: sn.label, dataUrl: sn.dataUrl, prompt: shotGenerationPrompt(sn), durationSec: sn.durationSec ?? 3 })),
      `Storyboard · ${scene.name}`,
    );
  };

  const handleDownloadContactSheet = async () => {
    if (!scene.snaps.length) return;
    setExportingSheet(true);
    try {
      const pngUrl = await exportSnapsContactSheetDataUrl(scene.snaps, `Storyboard · ${scene.name}`);
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = `${scene.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "previz"}-storyboard.png`;
      a.click();
      S().toast("Downloaded storyboard contact sheet PNG", "ok");
    } catch (e: any) {
      S().toast(e?.message ?? "Contact sheet export failed", "err");
    } finally {
      setExportingSheet(false);
    }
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

  const addLightProp = () => {
    const idx = scene.props.filter((p) => isLightShape(p.shape)).length + 1;
    const prop: PrevizProp = {
      id: previzId("prop"),
      label: `Light ${String(idx).padStart(2, "0")}`,
      shape: "lamp",
      color: DEFAULT_PROP_LIGHT.color,
      position: [2.4, 0.85, -1.4],
      rotationY: -0.5,
      scale: [0.7, 1.7, 0.7],
      visible: true,
      emissive: DEFAULT_PROP_LIGHT.color,
      light: { ...DEFAULT_PROP_LIGHT },
    };
    commit((s) => ({ ...s, props: [...s.props, prop] }));
    selectItem("prop", prop.id);
  };

  const openGallery = (mode: "add" | "replace") => {
    setGalleryMode(mode);
    setGalleryCat("all");
    setGalleryQuery("");
  };

  const handleGalleryPick = (item: PropGalleryItem) => {
    if (galleryMode === "replace" && selProp) {
      const targetId = selProp.id;
      commit((s) => ({
        ...s,
        props: s.props.map((p) => {
          if (p.id !== targetId) return p;
          const next: PrevizProp = {
            ...p,
            shape: item.shape,
            color: item.color,
            scale: [...item.scale],
            position: [p.position[0], Number((item.scale[1] / 2).toFixed(2)), p.position[2]],
            emissive: undefined,
            light: undefined,
          };
          if (isLightShape(item.shape)) {
            next.emissive = item.color;
            next.light = { ...DEFAULT_PROP_LIGHT, color: item.color };
          }
          return next;
        }),
      }));
    } else {
      const prop = createGalleryProp(item, scene.props.length);
      commit((s) => ({ ...s, props: [...s.props, prop] }));
      selectItem("prop", prop.id);
    }
    setGalleryMode(null);
    setGalleryQuery("");
  };

  const galleryItems = PROP_GALLERY.filter(
    (i) =>
      (galleryCat === "all" || i.category === galleryCat) &&
      (!galleryQuery ||
        i.label.toLowerCase().includes(galleryQuery) ||
        i.shape.includes(galleryQuery) ||
        i.hint.toLowerCase().includes(galleryQuery)),
  );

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
    const desc = describeCameraShot(scene, activeCam, soulTexts);
    const capturedAt = Date.now();
    S().capturePrevizToCanvas(url, activeCam.label, desc);
    const shot: PrevizSnap = {
      id: previzId("snap"), label: activeCam.label, cameraId: activeCam.id, dataUrl: url, prompt: desc,
      previewCapturedAt: capturedAt, createdAt: Date.now(), sceneId: scene.id ?? previzId("scene"),
      sceneSnapshot: snapshotPrevizScene(scene), cameraSnapshot: structuredClone(activeCam),
      approvalState: "draft", workflowState: "ready-for-review", revision: 1, references: [], generatedResults: [], linkedNodeIds: [],
    };
    commit((s) => ({ ...s, snaps: [shot, ...s.snaps.slice(0, 19)] }));
  };

  /** Capture this camera and land it straight on the chosen node — frame + blocking prompt, wired. */
  const handleCaptureToNode = () => {
    if (!activeCam || !vpRef.current || !sendTarget) return;
    const url = vpRef.current.captureCamera(activeCam, { longSide: 960 });
    if (!url) return;
    const desc = describeCameraShot(scene, activeCam, soulTexts);
    const mediaId = S().sendPrevizCaptureToNode({ dataUrl: url, label: activeCam.label, prompt: desc, targetId: sendTarget.id });
    if (!mediaId) return;
    const shot = {
      id: previzId("snap"), label: activeCam.label, cameraId: activeCam.id, dataUrl: url, prompt: desc,
      previewCapturedAt: Date.now(), createdAt: Date.now(), sceneId: scene.id ?? previzId("scene"), sceneSnapshot: snapshotPrevizScene(scene),
      cameraSnapshot: structuredClone(activeCam), approvalState: "draft" as const, workflowState: "ready-for-review" as const, revision: 1, references: [], generatedResults: [], linkedNodeIds: [sendTarget.id],
    };
    commit((s) => ({ ...s, snaps: [shot, ...s.snaps] }));
  };

  const handleSaveSnap = () => {
    if (!activeCam || !vpRef.current) return;
    const url = vpRef.current.captureCamera(activeCam, { longSide: 720 });
    if (!url) return;
    const desc = describeCameraShot(scene, activeCam, soulTexts);
    const shot = {
      id: previzId("snap"), label: `${activeCam.label} snap`, cameraId: activeCam.id, dataUrl: url, prompt: desc,
      createdAt: Date.now(), sceneId: scene.id ?? previzId("scene"), sceneSnapshot: snapshotPrevizScene(scene),
      cameraSnapshot: structuredClone(activeCam), approvalState: "draft" as const, workflowState: "previsualizing" as const, revision: 1, references: [], generatedResults: [],
    };
    commit((s) => ({ ...s, snaps: [shot, ...s.snaps] }));
    S().toast("Saved shot to the shot list", "ok");
  };

  const handleSyncAllCams = () => {
    if (!vpRef.current || !scene.cameras.length) return;
    const shots = scene.cameras
      .map((cam) => {
        const dataUrl = vpRef.current!.captureCamera(cam, { longSide: 800 });
        return dataUrl ? { label: cam.label, dataUrl, prompt: describeCameraShot(scene, cam, soulTexts) } : null;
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
      const startPose = sampleCameraMovePose(withPoses, 0);
      const endPose = sampleCameraMovePose(withPoses, 1);
      const startUrl = vpRef.current.captureCamera({ ...cam, ...startPose }, { longSide: 960 });
      const endUrl = vpRef.current.captureCamera({ ...cam, ...endPose }, { longSide: 960 });
      if (startUrl && endUrl) {
        const blob = await vpRef.current.recordABWebm(withPoses, withPoses.moveDurationSec ?? 2.4, (pct) => setRecording(`Recording WebM ${pct}%…`));
        const webmUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = webmUrl;
        a.download = `${cam.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-previz.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(webmUrl), 5000);
        // describeCameraShot already embeds "Camera move: …" when poses exist — appending the
        // move again sent the same instruction twice and ate prompt budget.
        S().createPrevizABWorkflow(startUrl, endUrl, cam.label, describeCameraShot(scene, withPoses, soulTexts));
        // Persist the WebM itself on the canvas as a video reference node.
        const webmdata = await new Promise<string>((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(String(fr.result));
          fr.onerror = () => reject(fr.error);
          fr.readAsDataURL(blob);
        });
        S().createPrevizVideoReference(webmdata, cam.label);
        S().toast("Exported clean A→B WebM & wired First/Last-Frame flow + Video Reference node", "ok");
      }
    } catch (e: any) {
      S().toast(e?.message ?? "Record A→B failed", "err");
    } finally {
      setRecording(null);
    }
  };

  /**
   * Reference package (frames and reference assets are mode-exclusive on every gateway model):
   * record the camera move as a WebM, gather the shot's character photos (linked souls first,
   * else every canvas profile), and wire prompt + refs + move into one A2E Reference-mode node.
   */
  const handleRefPackage = async () => {
    const cam = selCam ?? activeCam;
    if (!cam || !vpRef.current) return;
    const poseA = cam.poseA ?? { position: cam.position, target: cam.target, focalMm: cam.focalMm, rollDeg: clampRoll(cam.rollDeg) };
    const poseB = cam.poseB ?? { position: [cam.position[0] * 0.6, cam.position[1] + 0.15, cam.position[2] - 1.5], target: cam.target, focalMm: Math.min(FOCAL_MAX, cam.focalMm + 7), rollDeg: clampRoll(cam.rollDeg) };
    const withPoses = { ...cam, poseA, poseB };
    setPackaging("Recording move…");
    try {
      const blob = await vpRef.current.recordABWebm(withPoses, withPoses.moveDurationSec ?? 2.4, (pct) => setPackaging(`Recording WebM ${pct}%…`));
      setPackaging("Packaging refs…");
      const webmUrl = await blobToDataUrl(blob);
      // The shot's cast: actors linked to a soul; fall back to every canvas Character profile.
      const linked = new Set(scene.actors.flatMap((a) => (a.soulId ? [a.soulId] : [])));
      const cast = soulNodes.filter((n) => linked.has(n.id));
      const source = cast.length ? cast : soulNodes;
      const refs = source
        .map((n) => {
          const items: { url?: string; preview?: string }[] = Array.isArray(n.data.items) ? n.data.items : [];
          const img = items.find((it) => it.url || it.preview);
          const url = img?.url || img?.preview;
          const title = String(n.data.title ?? "").trim() || "character";
          return url ? { url, name: `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-ref.png` } : null;
        })
        .filter((x): x is { url: string; name: string } => !!x)
        .slice(0, 9);
      // describeCameraShot already embeds the move (see handleRecordAB) — no second copy.
      const prompt = describeCameraShot(scene, withPoses, soulTexts);
      S().createPrevizReferencePackage({ label: cam.label, prompt, webmUrl, refs });
      S().toast(
        refs.length
          ? `Reference package: ${refs.length} character ref${refs.length === 1 ? "" : "s"} + move WebM + shot prompt → A2E Reference node`
          : "Reference package created — add photos to a Character profile to include identity refs",
        "ok",
      );
    } catch (e: any) {
      S().toast(e?.message ?? "Ref Package failed", "err");
    } finally {
      setPackaging(null);
    }
  };

  const handleBuildFromPrompt = () => {
    if (!prompt.trim()) return;
    const next = buildSceneFromPrompt(prompt, scene);
    commit(() => next);
    setActiveCamId(next.cameras[0]?.id ?? "");
    selectItem("camera", next.cameras[0]?.id ?? "");
    S().toast("Drafted a local shot setup from your brief — no external AI request was made.", "ok");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && /input|textarea|select/i.test(el.tagName)) return;
      const k = e.key.toLowerCase();
      if (e.key === "Escape") { e.preventDefault(); if (reviewMode) { setReviewMode(false); setReviewPlaying(false); } else S().set({ modal: null }); return; }
      if (reviewMode && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        e.preventDefault();
        setReviewIndex((index) => Math.max(0, Math.min(scene.snaps.length - 1, index + (e.key === "ArrowRight" ? 1 : -1))));
        return;
      }
      if (reviewMode) return;
      // In Camera View, WASD/Q/E fly the shot camera freely; keep W/E/R gizmo switches for Director View.
      if (viewMode === "camera") return;
      if (k === "w") setGizmoMode("translate");
      else if (k === "e") setGizmoMode("rotate");
      else if (k === "r") setGizmoMode("scale");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [S, viewMode, reviewMode, scene.snaps.length]);

  useEffect(() => {
    if (!reviewMode || !reviewPlaying || scene.snaps.length < 2) return;
    const active = scene.snaps[reviewIndex];
    const timer = window.setTimeout(() => {
      if (reviewIndex >= scene.snaps.length - 1) setReviewPlaying(false);
      else setReviewIndex((index) => index + 1);
    }, Math.max(500, (active?.durationSec ?? 3) * 1000));
    return () => window.clearTimeout(timer);
  }, [reviewMode, reviewPlaying, reviewIndex, scene.snaps]);

  const railTabs: [RailTab, typeof Layers, string][] = [
    ["scene", Layers, "Scene"],
    ["actors", Users, "Actors"],
    ["soul", Fingerprint, "Souls"],
    ["cams", Camera, "Cams"],
    ["moves", Orbit, "Moves"],
    ["props", Box, "Props"],
    ["light", Sun, "Light"],
    ["snaps", ImageIcon, "Shots"],
    ["sequence", Film, "Sequence"],
  ];

  const showActors = tab === "scene" || tab === "actors";
  const showProps = tab === "scene" || tab === "props";
  const showCams = tab === "scene" || tab === "cams";

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-[#0c0e16] text-ink">
      {/* Top Bar */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-[#11131d] px-3">
        <button type="button" onClick={() => S().set({ modal: null })} className="grid h-7 w-7 place-items-center rounded-lg text-mute hover:bg-panel2 hover:text-ink" title="Close Director Studio">
          <X size={16} />
        </button>
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent/20 text-accent"><Clapperboard size={15} /></span>
          <span className="text-xs font-bold tracking-tight">Director Studio</span>
          <select
            value={scene.setPreset}
            onChange={(e) => {
              const next = createStarterScene(e.target.value as SetPreset);
              commit((current) => ({ ...next, id: previzId("scene"), snaps: current.snaps }));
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
          <button type="button" onClick={undo} disabled={!past.length} aria-label="Undo" className="grid h-7 w-7 place-items-center rounded-lg text-mute hover:bg-panel2 hover:text-ink disabled:opacity-30" title="Undo"><Undo2 size={14} /></button>
          <button type="button" onClick={redo} disabled={!future.length} aria-label="Redo" className="grid h-7 w-7 place-items-center rounded-lg text-mute hover:bg-panel2 hover:text-ink disabled:opacity-30" title="Redo"><Redo2 size={14} /></button>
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
          <button type="button" onClick={() => void handleRecordAB()} disabled={!!recording || !!packaging} className="flex h-7 items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2.5 text-[11px] font-medium hover:border-accent/50 disabled:opacity-50" title="Record A→B WebM animatic and create a wired First/Last-Frame workflow">
            {recording ? <Loader2 size={12} className="animate-spin" /> : <Film size={12} />} {recording ?? "Record A→B"}
          </button>
          <button type="button" onClick={() => void handleRefPackage()} disabled={!!recording || !!packaging} className="flex h-7 items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2.5 text-[11px] font-medium hover:border-accent/50 disabled:opacity-50" title="Record the camera move and wire character photos + move WebM + shot prompt into an A2E Reference-mode workflow (frames and reference assets can't share one request)">
            {packaging ? <Loader2 size={12} className="animate-spin" /> : <Package size={12} />} {packaging ?? "Ref Package"}
          </button>
          <select
            aria-label="Capture target node"
            value={sendTarget?.id ?? ""}
            onChange={(e) => setSendTargetId(e.target.value)}
            disabled={!sendTargets.length}
            title={sendTargets.length ? "Send the captured frame straight into this node's picture input" : "No model node has a free picture input"}
            className="h-7 max-w-[150px] rounded-lg border border-line bg-panel2 px-2 text-[11px] text-ink disabled:opacity-50"
          >
            {sendTargets.length ? (
              sendTargets.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.data.title || n.data.label || "Model node"}
                </option>
              ))
            ) : (
              <option value="">No target node</option>
            )}
          </select>
          <button
            type="button"
            onClick={handleCaptureToNode}
            disabled={!sendTarget}
            className="flex h-7 items-center gap-1.5 rounded-lg border border-line bg-panel2 px-2.5 text-[11px] font-medium hover:border-accent/50 disabled:opacity-50"
            title="Capture this camera's frame and wire it — with the shot prompt — into the selected node, ready to generate"
          >
            <Camera size={12} /> Capture → Node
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
        <aside className="flex w-52 shrink-0 flex-col border-r border-line bg-[#131520] p-2.5 xl:w-60 xl:p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold">{tab === "moves" ? "Camera Moves" : tab === "soul" ? "Character Souls" : tab === "sequence" ? "Sequence Director" : "Scene Hierarchy"}</span>
            <span className="font-mono text-[10px] text-mute">{tab === "moves" ? filteredMoves.length : tab === "soul" ? soulNodes.length : tab === "sequence" ? `${scene.snaps.length} shots` : totalCount}</span>
          </div>

          {tab !== "light" && tab !== "snaps" && tab !== "soul" && tab !== "sequence" && (
            <div className="relative mb-3">
              <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === "moves" ? "Search orbit, dolly, drone…" : "Search actors, props, cameras…"}
                className="a2e-field !h-8 !pl-7 text-[11px]"
              />
            </div>
          )}

          <div className="flex-1 space-y-4 overflow-y-auto pr-0.5">
            {tab === "soul" && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-mute">
                  <span>Character Souls ({soulNodes.length})</span>
                </div>
                {!soulNodes.length && (
                  <p className="rounded-lg border border-dashed border-line px-2.5 py-3 text-[10px] leading-relaxed text-mute">
                    No Character profiles on the canvas yet. Add one from the sidebar — it appears here with its
                    reference image and a brief description, ready to stage as an actor.
                  </p>
                )}
                <div className="space-y-1">
                  {soulNodes.map((n) => {
                    const items: { url?: string; preview?: string }[] = Array.isArray(n.data.items) ? n.data.items : [];
                    const withImage = items.filter((it) => it.url || it.preview);
                    const thumb = withImage[0];
                    const brief = soulBrief(String(n.data.description ?? ""));
                    const linked = scene.actors.find((a) => a.soulId === n.id);
                    const title = String(n.data.title ?? "").trim() || "Character profile";
                    return (
                      <div key={n.id} className="flex items-start gap-2 rounded-lg border border-line bg-field px-2 py-1.5">
                        {thumb?.url || thumb?.preview ? (
                          <img src={thumb.url || thumb.preview} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" />
                        ) : (
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-pink-500/10 text-pink-400">
                            <Fingerprint size={14} />
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate text-[11px] font-medium text-ink">{title}</span>
                            {linked ? (
                              <button
                                type="button"
                                onClick={() => selectItem("actor", linked.id)}
                                className="shrink-0 rounded bg-panel2 px-1.5 py-0.5 text-[9px] text-ok hover:text-white"
                                title="Select the staged actor in the scene"
                              >
                                ✓ {linked.label}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => addSoulActor(n)}
                                className="shrink-0 rounded border border-line bg-panel2 px-1.5 py-0.5 text-[9px] text-mute hover:border-accent hover:text-white"
                                title="Stage this soul as a previz actor"
                              >
                                + Actor
                              </button>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-mute">
                            {brief || "No identity description yet."}
                          </p>
                          {withImage.length > 0 && (
                            <div className="mt-0.5 text-[9px] text-mute/80">
                              {withImage.length} reference image{withImage.length === 1 ? "" : "s"}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {soulNodes.length > 0 && (
                  <p className="mt-2 text-[9.5px] leading-snug text-mute/80">
                    A linked soul stages as an actor with the profile&apos;s name; its brief (≤200 characters) rides
                    along in every exported shot prompt.
                  </p>
                )}
              </div>
            )}
            {showActors && (
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-mute">
                  <span>Actors ({scene.actors.length})</span>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => addActor("human")} className="rounded px-1 py-0.5 text-[9px] hover:bg-panel2 hover:text-ink" title="Add human actor">+ Human</button>
                    <button type="button" onClick={() => addActor("dog")} className="rounded px-1 py-0.5 text-[9px] hover:bg-panel2 hover:text-ink" title="Add animal actor">+ Animal</button>
                  </div>
                </div>
                {tab === "actors" && (
                  <div className="mb-1.5 flex flex-wrap gap-1">
                    {SPECIES_OPTIONS.map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => addActor(sp)}
                        className="rounded border border-line bg-field px-1.5 py-0.5 text-[9px] text-mute hover:border-accent hover:text-white"
                      >
                        + {SPECIES_META[sp].label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="space-y-0.5">
                  {actors.map((a) => (
                    <div
                      key={a.id}
                      onClick={() => selectItem("actor", a.id)}
                      className={cx("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] transition", selKind === "actor" && selId === a.id ? "bg-panel2 text-white" : "text-mute hover:bg-panel2/50 hover:text-ink")}
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: a.color }} />
                      <span className="flex-1 truncate">{a.label}</span>
                      {a.soulId && (
                        <span title="Linked Character soul" className="shrink-0 text-pink-400">
                          <Fingerprint size={10} />
                        </span>
                      )}
                      <button type="button" onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, actors: s.actors.map((x) => (x.id === a.id ? { ...x, visible: !x.visible } : x)) })); }} aria-label={`${a.visible ? "Hide" : "Show"} ${a.label}`} className="hover:text-white">
                        {a.visible ? <Eye size={11} /> : <EyeOff size={11} className="opacity-50" />}
                      </button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, actors: s.actors.filter((x) => x.id !== a.id) })); }} aria-label={`Delete ${a.label}`} className="hover:text-danger">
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
                  <div className="flex items-center gap-0.5">
                    <button type="button" onClick={() => openGallery("add")} aria-label="Open prop gallery" className="rounded p-0.5 text-sky-300 hover:bg-panel2 hover:text-sky-200" title="Open prop gallery (trees, cars, houses, bridges…)"><LayoutGrid size={12} /></button>
                    <button type="button" onClick={addLightProp} aria-label="Add light source prop" className="rounded p-0.5 text-amber-300 hover:bg-panel2 hover:text-amber-200" title="Add light source prop (lamp with practical light)"><Lightbulb size={12} /></button>
                    <button type="button" onClick={addProp} aria-label="Add prop" className="rounded p-0.5 hover:bg-panel2 hover:text-ink" title="Add prop"><Plus size={12} /></button>
                  </div>
                </div>
                <div className="space-y-0.5">
                  {props.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => selectItem("prop", p.id)}
                      className={cx("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] transition", selKind === "prop" && selId === p.id ? "bg-panel2 text-white" : "text-mute hover:bg-panel2/50 hover:text-ink")}
                    >
                      {p.light || isLightShape(p.shape) ? (
                        <Lightbulb size={11} className="shrink-0 text-amber-300" />
                      ) : (
                        <Box size={11} className="shrink-0" />
                      )}
                      <span className="flex-1 truncate">{p.label}</span>
                      <button type="button" onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, props: s.props.map((x) => (x.id === p.id ? { ...x, visible: !x.visible } : x)) })); }} aria-label={`${p.visible ? "Hide" : "Show"} ${p.label}`} className="hover:text-white">
                        {p.visible ? <Eye size={11} /> : <EyeOff size={11} className="opacity-50" />}
                      </button>
                      <button type="button" onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, props: s.props.filter((x) => x.id !== p.id) })); }} aria-label={`Delete ${p.label}`} className="hover:text-danger">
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
                  <button type="button" onClick={addCamera} aria-label="Add camera" className="rounded p-0.5 hover:bg-panel2 hover:text-ink" title="Add camera"><Plus size={12} /></button>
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
                        <button type="button" aria-label={`Delete camera ${c.label}`} onClick={(e) => { e.stopPropagation(); commit((s) => ({ ...s, cameras: s.cameras.filter((x) => x.id !== c.id) })); }} className="hover:text-danger">
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === "moves" && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap gap-1">
                  {CAMERA_MOVE_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setMoveCategory(cat.id)}
                      className={cx(
                        "rounded-full border px-2 py-0.5 text-[9px] font-medium transition",
                        moveCategory === cat.id ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink",
                      )}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-1 rounded-lg border border-line bg-field px-2 py-1.5 text-[9px] text-mute">
                  <span className="truncate">Target: <span className="font-semibold text-white">{(selCam ?? activeCam)?.label ?? "None"}</span></span>
                  <button
                    type="button"
                    onClick={() => void handlePreviewMove()}
                    disabled={previewing || !(selCam ?? activeCam)?.poseA || !(selCam ?? activeCam)?.poseB}
                    className="flex shrink-0 items-center gap-1 rounded bg-panel2 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
                    title="Preview active camera move live"
                  >
                    {previewing ? <Loader2 size={9} className="animate-spin" /> : <Play size={9} />} Preview
                  </button>
                </div>
                <div className="space-y-1.5">
                  {filteredMoves.map((m) => {
                    const isActiveMove = (selCam ?? activeCam)?.moveTemplateId === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleApplyMove(m.id)}
                        className={cx(
                          "w-full rounded-lg border p-2 text-left transition",
                          isActiveMove ? "border-amber-400/70 bg-amber-500/10" : "border-line bg-field hover:border-accent/60 hover:bg-panel2",
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[10px] font-semibold text-white">{m.label}</span>
                          <span className="shrink-0 rounded bg-panel2 px-1 py-0.5 font-mono text-[8px] text-sky-300">{m.code}</span>
                        </div>
                        <div className="mt-0.5 line-clamp-2 text-[9px] leading-snug text-mute">{m.summary}</div>
                        <div className="mt-1 flex items-center justify-between font-mono text-[8px] text-white/45">
                          <span className="uppercase">{m.path === "linear" ? "dolly/pan" : m.path}</span>
                          <span>{m.durationSec.toFixed(1)}s</span>
                        </div>
                      </button>
                    );
                  })}
                  {filteredMoves.length === 0 && (
                    <div className="rounded-lg border border-dashed border-line py-4 text-center text-[10px] text-mute">
                      No templates match &quot;{search}&quot;.
                    </div>
                  )}
                </div>
                <div className="pt-1 text-[8px] leading-relaxed text-mute">
                  Taxonomy adapted from <span className="text-white/70">ai-filmmaking-camera-control-seedance-2-5</span>. Toggle <span className="text-white/70">Pills</span> below for clean motion transfer clips.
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

            {tab === "sequence" && (
              <div className="space-y-2.5 pb-4">
                <section className="rounded-lg border border-line bg-field p-2">
                  <label className="block text-[9px] font-semibold uppercase tracking-wide text-mute">Sequence name<input value={sequenceSettings.title ?? scene.name} onChange={(e) => updateSequenceSettings({ title: e.target.value })} className="a2e-field mt-1 !h-7 text-[10px]" /></label>
                  <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-panel p-1">
                    {([["hard-cut", "Hard cut"], ["continuous-camera", "Continuous cam"]] as const).map(([mode, label]) => <button key={mode} type="button" onClick={() => updateSequenceSettings({ cameraMode: mode })} className={cx("rounded-md px-1 py-1.5 text-[9px] font-semibold", sequenceSettings.cameraMode === mode ? "bg-accent text-white" : "text-mute hover:text-white")}>{label}</button>)}
                  </div>
                  <div className="mt-1.5 text-[8px] leading-relaxed text-mute">Hard cut keeps shot cameras independent. Continuous camera aligns each draft shot’s start pose to the preceding endpoint; approved revisions are protected.</div>
                  <div className="mt-2 grid grid-cols-2 gap-1">
                    <button type="button" disabled={scene.snaps.length < 2} onClick={applyContinuousCameraStitch} className="rounded border border-accent/40 bg-accent/10 px-1 py-1.5 text-[8px] font-semibold text-accent disabled:opacity-40">Stitch draft camera paths</button>
                    <button type="button" disabled={scene.snaps.length < 2 || !sequenceSettings.suggestTransitions} onClick={autoSuggestSequenceTransitions} className="rounded border border-line bg-panel2 px-1 py-1.5 text-[8px] font-semibold text-mute hover:text-white disabled:opacity-40">Suggest transitions</button>
                  </div>
                </section>

                <section className="rounded-lg border border-line bg-field p-2">
                  <div className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-mute">Sequence checks</div>
                  {[["matchMotion", "Match movement direction / speed"], ["preserveCharacterContinuity", "Check character continuity"], ["preserveEnvironmentContinuity", "Check set & lighting continuity"], ["suggestTransitions", "Enable transition suggestions"], ["syncAudio", "Mix clip + sequence audio"]].map(([key, label]) => <label key={key} className="flex items-center gap-1.5 py-0.5 text-[8px] text-mute"><input type="checkbox" checked={!!sequenceSettings[key as keyof PrevizSequenceSettings]} onChange={(e) => updateSequenceSettings({ [key]: e.target.checked } as Partial<PrevizSequenceSettings>)} className="accent-sky-500" />{label}</label>)}
                  <div className="mt-2 grid grid-cols-2 gap-1">
                    <label className="text-[8px] text-mute">Output ratio<select value={sequenceSettings.outputAspect} onChange={(e) => updateSequenceSettings({ outputAspect: e.target.value as PrevizSequenceSettings["outputAspect"] })} className="a2e-field mt-0.5 !h-7 text-[9px]">{["16:9", "9:16", "1:1", "2.39:1"].map((aspect) => <option key={aspect}>{aspect}</option>)}</select></label>
                    <label className="text-[8px] text-mute">Frame rate<select value={sequenceSettings.frameRate} onChange={(e) => updateSequenceSettings({ frameRate: Number(e.target.value) as 24 | 25 | 30 | 60 })} className="a2e-field mt-0.5 !h-7 text-[9px]">{[24, 25, 30, 60].map((fps) => <option key={fps} value={fps}>{fps} fps</option>)}</select></label>
                    <label className="col-span-2 text-[8px] text-mute">Long-side resolution<select value={sequenceSettings.outputLongSide} onChange={(e) => updateSequenceSettings({ outputLongSide: Number(e.target.value) })} className="a2e-field mt-0.5 !h-7 text-[9px]">{[720, 960, 1280, 1920].map((size) => <option key={size} value={size}>{size}px</option>)}</select></label>
                  </div>
                </section>

                <section className="space-y-1.5">
                  <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wide text-mute"><span>Camera & continuity</span><span>{cameraStitchFindings.length + sequenceContinuityFindings.length} notes</span></div>
                  {scene.snaps.length < 2 ? <p className="rounded border border-dashed border-line p-2 text-[8px] text-mute">Capture two or more shots to compare camera endpoints, movement, and scene continuity.</p> : <div className="max-h-40 space-y-1 overflow-y-auto">{[...cameraStitchFindings, ...sequenceContinuityFindings].slice(0, 24).map((finding, index) => <button key={`${finding.shotId}-${finding.category}-${index}`} type="button" onClick={() => { const shotIndex = scene.snaps.findIndex((shot) => shot.id === finding.shotId); if (shotIndex >= 0) { setReviewIndex(shotIndex); setReviewMode(true); } }} className="block w-full rounded border border-amber-500/15 bg-amber-500/5 px-1.5 py-1 text-left text-[8px] leading-relaxed text-mute"><span className={finding.severity === "review" ? "text-amber-200" : "text-sky-200"}>{finding.category}</span> · {finding.message}</button>)}{!cameraStitchFindings.length && !sequenceContinuityFindings.length && <p className="rounded border border-emerald-500/20 bg-emerald-500/5 p-2 text-[8px] text-emerald-200">No continuity flags in the current shot snapshots.</p>}</div>}
                </section>

                <section className="space-y-1.5">
                  <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wide text-mute"><span>Shot edges</span><button type="button" onClick={prepareApprovedSequence} className="rounded border border-accent/30 px-1.5 py-0.5 text-[8px] normal-case text-accent hover:bg-accent/10">Prepare approved shots for canvas</button></div>
                  <p className="text-[8px] leading-relaxed text-mute">This stages one reviewed model node per eligible shot. Nothing is submitted until you inspect inputs, quotes, and use the canvas run controls.</p>
                  {!scene.snaps.length && <p className="rounded border border-dashed border-line p-2 text-[8px] text-mute">Capture shots first; each row becomes an editable sequence segment.</p>}
                  {scene.snaps.map((shot, index) => {
                    const edge = sequenceSettings.transitions[shot.id] ?? { type: shot.transition ?? "cut", durationSec: shot.transitionDurationSec ?? 0.5 };
                    const item = sequenceTimeline[index];
                    const readiness = inspectPrevizShot(shot);
                    const isLast = index === scene.snaps.length - 1;
                    return <div key={shot.id} className="rounded-lg border border-line bg-field p-1.5">
                      <div className="flex items-center justify-between gap-1"><button type="button" onClick={() => { setReviewIndex(index); setReviewMode(true); }} className="min-w-0 truncate text-left text-[9px] font-semibold text-ink">{String(index + 1).padStart(2, "0")} · {shot.label}</button><span className="shrink-0 font-mono text-[8px] text-mute">{item?.startSec.toFixed(1)}–{item?.endSec.toFixed(1)}s</span><div className="flex shrink-0"><button type="button" onClick={() => moveSnap(index, -1)} disabled={index === 0} aria-label="Move sequence shot earlier" className="px-0.5 text-mute hover:text-white disabled:opacity-25">↑</button><button type="button" onClick={() => moveSnap(index, 1)} disabled={index === scene.snaps.length - 1} aria-label="Move sequence shot later" className="px-0.5 text-mute hover:text-white disabled:opacity-25">↓</button></div></div>
                      <div className="mt-1 grid grid-cols-[1fr_52px] gap-1">
                        <select disabled={isLast} aria-label={`Transition after ${shot.label}`} value={edge.type} onChange={(e) => updateEdgeTransition(shot.id, e.target.value as PrevizShotTransition)} className="a2e-field !h-6 text-[8px] disabled:opacity-40">{[["cut", "Hard cut"], ["match-cut", "Match cut"], ["cutaway", "Cutaway"], ["cross-dissolve", "Cross dissolve"], ["whip-pan", "Whip pan"], ["push", "Push"], ["object-match", "Object match"], ["continuous-move", "Movement continuation"], ["fade-through-black", "Fade through black"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                        <input disabled={isLast || !["cross-dissolve", "whip-pan", "push", "continuous-move", "fade-through-black"].includes(edge.type)} aria-label={`Transition duration after ${shot.label}`} type="number" min={0} max={4} step={0.1} value={edge.durationSec} onChange={(e) => updateEdgeTransition(shot.id, edge.type, Math.max(0, Math.min(4, Number(e.target.value) || 0)))} className="a2e-field !h-6 !px-1 text-center font-mono text-[8px] disabled:opacity-40" title="Transition duration seconds" />
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[7px] text-mute"><span>{sequenceSources[shot.id]?.kind === "video" ? `Generated · ${sequenceSources[shot.id]?.providerId ?? "provider unknown"} / ${sequenceSources[shot.id]?.modelId ?? "model unknown"}` : "Captured still fallback"}</span><span>{shot.cameraSnapshot ? `${shot.cameraSnapshot.focalMm}mm` : "No camera snapshot"}</span></div>
                      {sequenceSources[shot.id]?.kind === "video" && <><button type="button" disabled={!videoReferenceTarget || !/^https:\/\//i.test(sequenceSources[shot.id]?.url ?? "")} onClick={() => sendRenderedShotAsVideoReference(shot)} className="mt-1 w-full rounded border border-violet-400/35 bg-violet-500/10 px-1.5 py-1 text-left text-[7px] font-semibold text-violet-200 hover:bg-violet-500/20 disabled:opacity-40" title="Connect the hosted generated video to a model's explicit video input">Use rendered video as Canvas reference → {videoReferenceTarget?.port.label ?? "No video input"}</button>{!/^https:\/\//i.test(sequenceSources[shot.id]?.url ?? "") && <p className="mt-0.5 text-[7px] text-amber-200">This result uses a local/temporary URL. Upload it to a hosted HTTPS URL before it can be referenced by a canvas run.</p>}</>}
                      <div className="mt-1 border-t border-line/70 pt-1"><div className={cx("text-[7px] font-semibold", readiness.ready ? "text-emerald-300" : "text-amber-300")}>{shot.modelId ? `${readiness.ready ? "Canvas-ready" : "Needs setup"} · ${readiness.modelName}` : readiness.modelName}</div><div className="mt-0.5 text-[7px] leading-relaxed text-mute">{readiness.inputs.join(" · ") || "No input compatibility checked"}</div>{readiness.warnings.map((warning) => <div key={warning} className="mt-0.5 text-[7px] leading-relaxed text-amber-200/80">{warning}</div>)}</div>
                    </div>;
                  })}
                </section>

                <section className="rounded-lg border border-line bg-field p-2">
                  <div className="mb-1 text-[9px] font-semibold uppercase tracking-wide text-mute">Sequence audio</div>
                  {sequenceSettings.audioTracks.map((track) => <div key={track.id} className="mb-1 rounded border border-line bg-panel2 p-1.5">
                    <div className="flex items-center gap-1"><input aria-label="Sequence audio label" value={track.label} onChange={(e) => updateSequenceSettings({ audioTracks: sequenceSettings.audioTracks.map((audio) => audio.id === track.id ? { ...audio, label: e.target.value } : audio) })} className="a2e-field !h-6 min-w-0 flex-1 text-[8px]" /><button type="button" onClick={() => updateSequenceSettings({ audioTracks: sequenceSettings.audioTracks.filter((audio) => audio.id !== track.id) })} className="text-[8px] text-danger">Remove</button></div>
                    <div className="mt-1 flex gap-1"><label className="flex flex-1 items-center gap-1 text-[7px] text-mute">Start<input type="number" min={0} step={0.5} value={track.startSec} onChange={(e) => updateSequenceSettings({ audioTracks: sequenceSettings.audioTracks.map((audio) => audio.id === track.id ? { ...audio, startSec: Math.max(0, Number(e.target.value) || 0) } : audio) })} className="a2e-field !h-5 min-w-0 w-full text-[8px]" /></label><label className="flex flex-1 items-center gap-1 text-[7px] text-mute">Gain<input type="number" min={0} max={2} step={0.1} value={track.gain} onChange={(e) => updateSequenceSettings({ audioTracks: sequenceSettings.audioTracks.map((audio) => audio.id === track.id ? { ...audio, gain: Math.max(0, Math.min(2, Number(e.target.value) || 0)) } : audio) })} className="a2e-field !h-5 min-w-0 w-full text-[8px]" /></label></div>
                  </div>)}
                  <input value={sequenceAudioLabel} onChange={(e) => setSequenceAudioLabel(e.target.value)} placeholder="Track name" className="a2e-field mb-1 !h-6 text-[8px]" />
                  <input value={sequenceAudioUrl} onChange={(e) => setSequenceAudioUrl(e.target.value)} placeholder="HTTPS audio URL · CORS enabled" className="a2e-field !h-6 text-[8px]" />
                  <button type="button" onClick={addSequenceAudioTrack} disabled={!sequenceAudioUrl.trim()} className="mt-1 w-full rounded border border-line bg-panel2 py-1 text-[8px] font-semibold text-mute hover:text-white disabled:opacity-40">+ Add audio track</button>
                </section>

                <section className="space-y-1 rounded-lg border border-line bg-field p-2">
                  <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wide text-mute"><span>Assembly compatibility</span><span>{sequenceSummary.videoCount}/{sequenceSummary.total} video</span></div>
                  <label className="block text-[8px] text-mute">Canvas video-reference input<select value={videoReferenceTarget?.key ?? ""} onChange={(e) => setVideoReferenceTargetKey(e.target.value)} disabled={!videoReferenceTargets.length} className="a2e-field mt-0.5 !h-7 text-[9px]">{videoReferenceTargets.length ? videoReferenceTargets.map((target) => <option key={target.key} value={target.key}>{target.node.data.title || target.node.data.modelId} · {target.port.label}</option>) : <option value="">No free compatible video input</option>}</select></label>
                  <p className="text-[7px] leading-relaxed text-mute">Only model inputs explicitly typed as video are offered. The hosted generated clip becomes a typed Canvas video media node and a wire; a poster/still or temporary preview URL is never substituted silently.</p>
                  {sequenceSourceWarnings.map((warning) => <p key={warning} className="text-[8px] leading-relaxed text-mute">• {warning}</p>)}
                  <p className="text-[8px] text-mute">Per-shot sources: {sequenceClips.map((clip) => `${clip.title} → ${clip.sourceModelId || (clip.kind === "video" ? "unknown model" : "previz still")}`).join(" · ") || "none"}</p>
                </section>

                <div className="grid grid-cols-2 gap-1">
                  <button type="button" disabled={!scene.snaps.length} onClick={downloadSequenceManifest} className="rounded border border-line bg-panel2 py-1.5 text-[8px] font-semibold text-mute hover:text-white disabled:opacity-40">Download sequence EDL</button>
                  <button type="button" disabled={!scene.snaps.length || !!sequenceExport} onClick={() => void handleExportSequenceVideo()} className="rounded bg-accent py-1.5 text-[8px] font-semibold text-white disabled:opacity-40">{sequenceExport ?? "Export stitched WebM"}</button>
                </div>
                <p className="text-[8px] leading-relaxed text-mute">Duration {totalSequenceDuration(scene.snaps, sequenceSettings).toFixed(1)}s · {sequenceSettings.outputAspect} · {sequenceSettings.frameRate} fps. Browser export uses CORS-accessible media and may fall back to the saved previz still per shot.</p>
              </div>
            )}

            {tab === "snaps" && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px] font-semibold text-mute">
                  <span>Shot plan · {scene.snaps.length} shots · {totalPlannedDuration(scene.snaps).toFixed(1)}s</span>
                  <div className="flex items-center gap-1"><button type="button" disabled={!scene.snaps.length} onClick={() => { setReviewIndex(0); setReviewMode(true); }} className="rounded border border-line bg-panel2 px-1.5 py-0.5 text-[9px] text-ink hover:border-accent disabled:opacity-40">Director Review</button><button type="button" onClick={handleSaveSnap} className="rounded bg-panel2 px-1.5 py-0.5 text-[9px] text-ink hover:bg-accent hover:text-white">+ Snap</button></div>
                </div>
                {continuityFindings.length > 0 && <details className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2" open={false}><summary className="cursor-pointer text-[9px] font-semibold text-amber-200">Continuity review · {continuityFindings.filter((finding) => finding.severity === "review").length} review · {continuityFindings.filter((finding) => finding.severity === "info").length} notes</summary><div className="mt-1 space-y-1">{continuityFindings.map((finding, index) => <div key={`${finding.shotId}-${finding.category}-${index}`} className="text-[8px] leading-relaxed text-mute"><span className={finding.severity === "review" ? "text-amber-200" : "text-sky-200"}>{finding.category}</span> · {scene.snaps.findIndex((shot) => shot.id === finding.shotId) + 1}. {finding.message}</div>)}</div><div className="mt-1 text-[8px] text-mute">Advisory only. Creative reverses and continuity breaks may be intentional.</div></details>}
                {scene.snaps.length > 0 && <div className="text-[8px] text-mute">Timeline order is the shot order. Set scene/shot labels, duration, dialogue, sound and transition on each card.</div>}
                {scene.snaps.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportStoryboard}
                      className="flex items-center justify-center gap-1 rounded-lg bg-accent py-1.5 text-[10px] font-semibold text-white hover:brightness-110"
                      title="Export ordered shots into Storyboard Studio (WebM / SRT / EDL / FFmpeg)"
                    >
                      <Clapperboard size={11} /> Storyboard
                    </button>
                    <button
                      type="button"
                      disabled={exportingSheet}
                      onClick={() => void handleDownloadContactSheet()}
                      className="flex items-center justify-center gap-1 rounded-lg border border-line bg-panel2 py-1.5 text-[10px] font-medium hover:border-accent disabled:opacity-50"
                      title="Download numbered PNG storyboard contact sheet"
                    >
                      {exportingSheet ? <Loader2 size={11} className="animate-spin" /> : <FileImage size={11} />} Sheet PNG
                    </button>
                  </div>
                )}
                {scene.snaps.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-line py-6 text-center text-[10px] text-mute">No shots yet. Capture a camera preview or click + Snap.</div>
                ) : (
                  scene.snaps.map((sn, idx) => {
                    const approved = sn.approvalState === "approved";
                    const model = sn.modelId ? getDef(sn.modelId) : undefined;
                    const savedSettings = sn.modelParams ?? (model ? defaultParams(model) : {});
                    const runRuntime = sn.runNodeId ? canvasRuntime[sn.runNodeId] : undefined;
                    const shotState = runRuntime?.results?.length ? "complete" : ["queued", "uploading", "submitting", "processing", "resuming"].includes(runRuntime?.status ?? "") ? "generating" : sn.workflowState ?? (approved ? "approved" : "ready-for-review");
                    const linkedResults = (sn.linkedNodeIds ?? []).flatMap((nodeId) => (canvasRuntime[nodeId]?.results ?? []).map((result) => ({ ...result, nodeId })));
                    return (
                      <div key={sn.id} className="overflow-hidden rounded-lg border border-line bg-field">
                        <div className="relative">
                          {/* eslint-disable-next-line @next/next/no-img-element -- local captured WebGL data URL snapshot */}
                          <img src={sn.dataUrl} alt="" className="h-24 w-full object-cover" />
                          <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">#{String(idx + 1).padStart(2, "0")}</span>
                          <span className={`absolute right-1.5 top-1.5 rounded px-1.5 py-0.5 text-[8px] font-bold uppercase ${approved ? "bg-emerald-600/90 text-white" : "bg-black/75 text-amber-200"}`}>{shotState} · v{sn.revision ?? 1}</span>
                        </div>
                        <div className="space-y-1.5 p-1.5 text-[10px]">
                          <div className="flex items-center gap-1">
                            <input value={sn.label} disabled={approved} onChange={(e) => updateShot(sn.id, { label: e.target.value })} className="min-w-0 flex-1 rounded border border-line bg-panel2 px-1.5 py-0.5 text-[10px] text-ink outline-none disabled:opacity-60" aria-label="Shot name" />
                            <input type="number" min={1} max={15} step={0.5} value={sn.durationSec ?? 3} disabled={approved} onChange={(e) => updateShot(sn.id, { durationSec: Math.max(0.5, Math.min(15, Number(e.target.value) || 3)) })} title="Shot duration (seconds)" className="w-11 rounded border border-line bg-panel2 px-1 py-0.5 text-center font-mono text-[9px] text-ink outline-none disabled:opacity-60" />
                            <span className="text-[8px] text-mute">s</span>
                          </div>
                          <textarea value={sn.prompt} disabled={approved} onChange={(e) => updateShot(sn.id, { prompt: e.target.value })} placeholder="Shot prompt / blocking…" rows={3} className="w-full resize-y rounded border border-line bg-panel2 px-1.5 py-1 text-[9px] text-mute outline-none focus:text-ink disabled:opacity-60" aria-label="Shot prompt" />
                          <div className="rounded border border-line bg-panel2 p-1.5">
                            <div className="mb-1 text-[8px] font-semibold uppercase tracking-wide text-mute">Scene & camera</div>
                            <div className="truncate text-[9px] text-ink" title={`${sn.sceneSnapshot?.name ?? scene.name} · ${sn.cameraSnapshot?.label ?? sn.cameraId}`}>
                              {sn.sceneSnapshot?.name ?? scene.name} · {sn.cameraSnapshot?.label ?? sn.cameraId}{sn.cameraSnapshot?.moveTemplateId ? ` · ${sn.cameraSnapshot.moveTemplateId}` : ""}
                            </div>
                          </div>
                          <details className="rounded border border-line bg-panel2 p-1.5" open={false}>
                            <summary className="cursor-pointer text-[8px] font-semibold uppercase tracking-wide text-mute">Production breakdown · shot {String(sn.shotNumber ?? idx + 1).padStart(2, "0")}</summary>
                            <div className="mt-1 grid grid-cols-2 gap-1">
                              <label className="text-[8px] text-mute">Scene #<input type="number" min={1} max={999} disabled={approved} value={sn.sceneNumber ?? 1} onChange={(e) => updateShot(sn.id, { sceneNumber: Math.max(1, Number(e.target.value) || 1) })} className="a2e-field mt-0.5 !h-6 text-[9px] disabled:opacity-60" /></label>
                              <label className="text-[8px] text-mute">Shot #<input type="number" min={1} max={999} disabled={approved} value={sn.shotNumber ?? idx + 1} onChange={(e) => updateShot(sn.id, { shotNumber: Math.max(1, Number(e.target.value) || 1) })} className="a2e-field mt-0.5 !h-6 text-[9px] disabled:opacity-60" /></label>
                              <label className="text-[8px] text-mute">Shot size<select disabled={approved} value={sn.shotSize ?? "medium"} onChange={(e) => updateShot(sn.id, { shotSize: e.target.value as PrevizSnap["shotSize"] })} className="a2e-field mt-0.5 !h-6 text-[8px] disabled:opacity-60">{["establishing", "wide", "full", "medium", "close-up", "extreme-close-up", "insert"].map((size) => <option key={size}>{size}</option>)}</select></label>
                              <label className="text-[8px] text-mute">Camera angle<select disabled={approved} value={sn.cameraAngle ?? "eye-level"} onChange={(e) => updateShot(sn.id, { cameraAngle: e.target.value as PrevizSnap["cameraAngle"] })} className="a2e-field mt-0.5 !h-6 text-[8px] disabled:opacity-60">{["eye-level", "low", "high", "overhead", "dutch", "point-of-view"].map((angle) => <option key={angle}>{angle}</option>)}</select></label>
                              <label className="col-span-2 text-[8px] text-mute">Subject / blocking<input disabled={approved} value={sn.subject ?? ""} onChange={(e) => updateShot(sn.id, { subject: e.target.value })} placeholder="Who or what is the focus?" className="a2e-field mt-0.5 !h-6 text-[9px] disabled:opacity-60" /></label>
                              <label className="col-span-2 text-[8px] text-mute">Dialogue<textarea disabled={approved} value={sn.dialogue ?? ""} onChange={(e) => updateShot(sn.id, { dialogue: e.target.value })} rows={2} className="a2e-field mt-0.5 !h-auto text-[9px] disabled:opacity-60" /></label>
                              <label className="col-span-2 text-[8px] text-mute">Sound effects<textarea disabled={approved} value={sn.soundEffects ?? ""} onChange={(e) => updateShot(sn.id, { soundEffects: e.target.value })} rows={2} className="a2e-field mt-0.5 !h-auto text-[9px] disabled:opacity-60" /></label>
                              <label className="text-[8px] text-mute">Time of day<input disabled={approved} value={sn.timeOfDay ?? ""} onChange={(e) => updateShot(sn.id, { timeOfDay: e.target.value })} placeholder="Dawn, night…" className="a2e-field mt-0.5 !h-6 text-[8px] disabled:opacity-60" /></label>
                              <label className="text-[8px] text-mute">Atmosphere<input disabled={approved} value={sn.atmosphere ?? ""} onChange={(e) => updateShot(sn.id, { atmosphere: e.target.value })} placeholder="Foggy, tense…" className="a2e-field mt-0.5 !h-6 text-[8px] disabled:opacity-60" /></label>
                              <label className="text-[8px] text-mute">Screen direction<select disabled={approved} value={sn.screenDirection ?? "static"} onChange={(e) => updateShot(sn.id, { screenDirection: e.target.value as PrevizSnap["screenDirection"] })} className="a2e-field mt-0.5 !h-6 text-[8px] disabled:opacity-60">{[["static", "Static / not set"], ["left-to-right", "Left → right"], ["right-to-left", "Right → left"], ["intentional-reverse", "Intentional reverse"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                              <label className="text-[8px] text-mute">Transition<select disabled={approved} value={sn.transition ?? "cut"} onChange={(e) => updateShot(sn.id, { transition: e.target.value as PrevizSnap["transition"] })} className="a2e-field mt-0.5 !h-6 text-[8px] disabled:opacity-60">{[["cut", "Cut"], ["match-cut", "Match cut"], ["cutaway", "Cutaway"], ["cross-dissolve", "Cross dissolve"], ["whip-pan", "Whip pan"], ["push", "Push"], ["object-match", "Object match"], ["continuous-move", "Continuous move"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                              <label className="text-[8px] text-mute">Lighting notes<input disabled={approved} value={sn.lightingNotes ?? ""} onChange={(e) => updateShot(sn.id, { lightingNotes: e.target.value })} placeholder="Key, fill, color…" className="a2e-field mt-0.5 !h-6 text-[8px] disabled:opacity-60" /></label>
                            </div>
                          </details>
                          <label className="block">
                            <span className="mb-0.5 block text-[8px] font-semibold uppercase tracking-wide text-mute">Intended model</span>
                            <select disabled={approved} value={sn.modelId ?? ""} onChange={(e) => { const selected = getDef(e.target.value); updateShot(sn.id, { modelId: selected?.id || undefined, modelParams: selected ? defaultParams(selected) : undefined }); setSettingsDrafts((old) => ({ ...old, [sn.id]: selected ? JSON.stringify(defaultParams(selected), null, 2) : "{}" })); }} className="w-full rounded border border-line bg-panel2 px-1.5 py-1 text-[9px] text-ink disabled:opacity-60">
                              <option value="">Choose model later</option>
                              {MODELS.filter((entry) => entry.kind === "image" || entry.kind === "video").map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                            </select>
                          </label>
                          <details className="rounded border border-line bg-panel2 p-1.5" open={!!sn.modelId}>
                            <summary className="cursor-pointer text-[8px] font-semibold uppercase tracking-wide text-mute">Model settings (JSON)</summary>
                            <textarea disabled={approved} value={settingsDrafts[sn.id] ?? JSON.stringify(savedSettings, null, 2)} onChange={(e) => setSettingsDrafts((old) => ({ ...old, [sn.id]: e.target.value }))} onBlur={() => { try { const parsed = JSON.parse(settingsDrafts[sn.id] ?? "{}"); if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) updateShot(sn.id, { modelParams: parsed }); } catch { S().toast("Settings JSON is invalid; saved shot settings were not changed.", "err"); } }} rows={4} spellCheck={false} className="mt-1 w-full rounded border border-line bg-field p-1 font-mono text-[8px] text-ink outline-none disabled:opacity-60" aria-label="Intended model settings as JSON" />
                          </details>
                          <label className="block">
                            <span className="mb-0.5 block text-[8px] font-semibold uppercase tracking-wide text-mute">Reference URLs · one per line</span>
                            <textarea disabled={approved} value={referenceDrafts[sn.id] ?? (sn.references ?? []).join("\n")} onChange={(e) => { setReferenceDrafts((old) => ({ ...old, [sn.id]: e.target.value })); updateShot(sn.id, { references: e.target.value.split(/\n/).map((url) => url.trim()).filter(Boolean) }); }} rows={2} placeholder="https://…" className="w-full rounded border border-line bg-panel2 px-1.5 py-1 text-[8px] text-ink outline-none disabled:opacity-60" aria-label="Shot reference URLs" />
                          </label>
                          <label className="block">
                            <span className="mb-0.5 block text-[8px] font-semibold uppercase tracking-wide text-mute">Reference provenance · URL | source / rights note</span>
                            <textarea disabled={approved} value={(sn.references ?? []).map((url) => `${url} | ${sn.referenceProvenance?.[url] ?? ""}`).join("\n")} onChange={(e) => {
                              const provenance: Record<string, string> = {};
                              for (const line of e.target.value.split(/\n/)) { const splitAt = line.indexOf("|"); if (splitAt > 0) { const url = line.slice(0, splitAt).trim(); const note = line.slice(splitAt + 1).trim(); if (url && note) provenance[url] = note; } }
                              updateShot(sn.id, { referenceProvenance: provenance });
                            }} rows={2} placeholder="https://… | licensed by studio, source: ..." className="w-full rounded border border-line bg-panel2 px-1.5 py-1 text-[8px] text-ink outline-none disabled:opacity-60" aria-label="Shot reference provenance notes" />
                          </label>
                          {(!!sn.generatedResults?.length || !!linkedResults.length) && <div className="rounded border border-line bg-panel2 p-1.5 text-[8px]"><div className="mb-1 font-semibold uppercase tracking-wide text-mute">Linked generated results</div><div className="space-y-0.5">{sn.generatedResults?.map((result, resultIndex) => <a key={`shot-${resultIndex}`} href={result.url} target="_blank" rel="noreferrer" className="block truncate text-accent hover:underline">Shot result {resultIndex + 1}</a>)}{linkedResults.map((result, resultIndex) => result.url && <a key={`${result.nodeId}-${resultIndex}`} href={result.url} target="_blank" rel="noreferrer" className="block truncate text-accent hover:underline">{canvasNodes.find((node) => node.id === result.nodeId)?.data.title || canvasNodes.find((node) => node.id === result.nodeId)?.data.modelId || "Canvas result"} · {result.type ?? "output"} {resultIndex + 1}</a>)}</div></div>}
                          {!!sn.revisionHistory?.length && <details className="rounded border border-line bg-panel2 p-1.5"><summary className="cursor-pointer text-[8px] font-semibold text-mute">Version history ({sn.revisionHistory.length})</summary><div className="mt-1 space-y-1">{sn.revisionHistory.map((version) => <div key={version.revision} className="text-[8px] text-mute">v{version.revision} · {version.approvalState} · {new Date(version.approvedAt ?? version.createdAt).toLocaleString()}{version.comments?.length ? ` · ${version.comments.length} comment(s)` : ""}</div>)}</div></details>}
                          <details className="rounded border border-line bg-panel2 p-1.5">
                            <summary className="cursor-pointer text-[8px] font-semibold uppercase tracking-wide text-mute">Review notes · v{sn.revision ?? 1} ({(sn.comments ?? []).filter((comment) => comment.revision === (sn.revision ?? 1)).length})</summary>
                            <div className="mt-1 space-y-1">{(sn.comments ?? []).filter((comment) => comment.revision === (sn.revision ?? 1)).map((comment) => <div key={comment.id} className="rounded bg-field px-1.5 py-1 text-[8px] text-mute">{comment.text}<div className="mt-0.5 text-[7px]">{new Date(comment.createdAt).toLocaleString()}</div></div>)}
                              <div className="mt-1 flex gap-1"><input value={commentDrafts[sn.id] ?? ""} onChange={(e) => setCommentDrafts((drafts) => ({ ...drafts, [sn.id]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") addShotComment(sn); }} placeholder="Add revision note…" className="min-w-0 flex-1 rounded border border-line bg-field px-1.5 py-1 text-[8px] text-ink outline-none" /><button type="button" onClick={() => addShotComment(sn)} className="rounded bg-panel2 px-1.5 text-[8px] text-accent">Add</button></div>
                            </div>
                          </details>
                          {sn.runNodeId && (() => { const runtime = canvasRuntime[sn.runNodeId]; const unit = runtime?.quoteUnit === "credits" ? "credits" : "USD"; const quote = runtime?.quote; const status = runtime?.status ?? "queued"; return <div className="rounded border border-line bg-panel2 p-1.5 text-[8px] text-mute">Run node · {status} · {quote == null ? runtime?.quoteError ?? "Waiting for exact live estimate" : `${quote} ${unit} estimated`}{runtime?.coins != null ? ` · reported ${runtime.coins} provider coins` : ""}</div>; })()}
                          <div className="flex items-center justify-between gap-1 pt-0.5">
                            <div className="flex gap-0.5">
                              <button type="button" onClick={() => moveSnap(idx, -1)} disabled={idx === 0} className="rounded p-0.5 text-mute hover:bg-panel2 hover:text-white disabled:opacity-25" title="Move shot earlier"><ArrowUp size={10} /></button>
                              <button type="button" onClick={() => moveSnap(idx, 1)} disabled={idx === scene.snaps.length - 1} className="rounded p-0.5 text-mute hover:bg-panel2 hover:text-white disabled:opacity-25" title="Move shot later"><ArrowDown size={10} /></button>
                              <button type="button" onClick={() => duplicateShot(sn.id)} className="rounded p-0.5 text-mute hover:bg-panel2 hover:text-white" title="Duplicate as a new draft"><Copy size={10} /></button>
                            </div>
                            <div className="flex items-center gap-1">
                              {approved
                                ? <>
                                  {model?.kind === "video" && <button type="button" disabled={!!sn.runNodeId} onClick={() => prepareShotGeneration(sn)} className="rounded bg-accent/20 px-1.5 py-1 text-[8px] font-semibold text-accent hover:bg-accent/30 disabled:cursor-not-allowed disabled:opacity-45" title={sn.runNodeId ? "This revision already has a linked run node; create a new revision for another generation" : "Prepare this approved revision as a canvas run node"}>{sn.runNodeId ? "Run linked" : "Prepare run"}</button>}
                                  <button type="button" onClick={() => updateShot(sn.id, reviseApprovedPrevizShot(sn))} className="rounded bg-amber-600/20 px-1.5 py-1 text-[8px] font-semibold text-amber-200 hover:bg-amber-600/35">New revision</button>
                                </>
                                : <button type="button" onClick={() => updateShot(sn.id, { approvalState: "approved", workflowState: "approved", approvedAt: Date.now() })} className="rounded bg-emerald-600/20 px-1.5 py-1 text-[8px] font-semibold text-emerald-200 hover:bg-emerald-600/35">Approve</button>}
                              <button type="button" disabled={approved || !activeCam || !vpRef.current} onClick={() => { if (!activeCam || !vpRef.current) return; const dataUrl = vpRef.current.captureCamera(activeCam, { longSide: 720 }); if (dataUrl) { const capturedAt = Date.now(); updateShot(sn.id, { dataUrl, previewCapturedAt: capturedAt, cameraId: activeCam.id, cameraSnapshot: structuredClone(activeCam), sceneId: scene.id, sceneSnapshot: snapshotPrevizScene(scene) }); } }} className="text-mute hover:text-accent disabled:opacity-30" title={approved ? "Start a new revision before changing the preview" : "Recapture this shot from the active camera and scene"}><Camera size={11} /></button>
                              <a href={sn.dataUrl} download={`${sn.label.replace(/\s+/g, "-")}.jpg`} className="text-mute hover:text-white" title="Download preview JPG"><Download size={11} /></a>
                              <button type="button" onClick={() => S().capturePrevizToCanvas(sn.dataUrl, sn.label, sn.prompt)} className="text-mute hover:text-accent" title="Send preview to canvas"><Plus size={11} /></button>
                              <button type="button" onClick={() => commit((s) => ({ ...s, snaps: s.snaps.filter((x) => x.id !== sn.id) }))} className="text-mute hover:text-danger" title="Delete shot"><Trash2 size={11} /></button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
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
                if (kind === "actor") {
                  const clamped: Vec3 = [
                    Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, scale[0])),
                    Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, scale[1])),
                    Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, scale[2])),
                  ];
                  return { ...s, actors: s.actors.map((a) => (a.id === id ? { ...a, position: pos, rotationY: rotY, scale: clamped } : a)) };
                }
                if (kind === "prop") return { ...s, props: s.props.map((p) => (p.id === id ? { ...p, position: pos, rotationY: rotY, scale } : p)) };
                if (kind === "target") return { ...s, cameras: s.cameras.map((c) => (c.id === id ? { ...c, target: pos } : c)) };
                // Look Target intentionally stays pinned when moving camera (unless Rotate (E) projects nextTarget).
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

          {tab === "sequence" && (
            <div className="absolute inset-x-2 bottom-2 z-20 rounded-xl border border-white/15 bg-[#0b0d15]/95 p-2 shadow-2xl backdrop-blur-md">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0"><div className="truncate text-[11px] font-semibold text-white">Sequence Director · {sequenceSettings.title || scene.name}</div><div className="text-[8px] text-white/55">{scene.snaps.length} shots · {totalSequenceDuration(scene.snaps, sequenceSettings).toFixed(1)}s · {sequenceRunSummary.complete} generated · {sequenceRunSummary.running} running · {sequenceRunSummary.staged} staged · {sequenceRunSummary.failed} failed · {sequenceSettings.cameraMode === "continuous-camera" ? "continuous camera" : "independent cameras"} · {sequenceSettings.outputAspect} / {sequenceSettings.frameRate} fps</div></div>
                <div className="flex items-center gap-1"><button type="button" disabled={!scene.snaps.length || !!sequenceExport} onClick={handlePreviewSequence} className="rounded border border-white/15 px-2 py-1 text-[8px] font-semibold text-white hover:border-accent disabled:opacity-40">{sequenceExport ?? "Preview rendered cut"}</button><button type="button" disabled={!scene.snaps.length} onClick={downloadSequenceManifest} className="rounded border border-white/15 px-2 py-1 text-[8px] font-semibold text-white hover:border-accent disabled:opacity-40">EDL</button><button type="button" disabled={!scene.snaps.length || !!sequenceExport} onClick={() => void handleExportSequenceVideo()} className="rounded bg-accent px-2 py-1 text-[8px] font-semibold text-white disabled:opacity-40">{sequenceExport ?? "Export WebM"}</button></div>
              </div>
              {scene.snaps.length ? <div className="flex gap-1.5 overflow-x-auto pb-1">{scene.snaps.map((shot, index) => {
                const item = sequenceTimeline[index];
                const transition = item?.transition;
                const width = Math.max(126, Math.min(260, (item?.durationSec ?? 3) * 40));
                return <button key={shot.id} type="button" onClick={() => { setReviewIndex(index); setReviewMode(true); }} className="group relative shrink-0 overflow-hidden rounded-lg border border-white/15 bg-white/5 text-left hover:border-accent" style={{ width }} title={`${shot.label} · ${(shot.durationSec ?? 3).toFixed(1)}s`}>
                  <div className="relative h-[70px] bg-black">{/* eslint-disable-next-line @next/next/no-img-element -- local sequence timeline frame */}<img src={shot.dataUrl} alt="" className="h-full w-full object-cover opacity-85 transition group-hover:opacity-100"/><span className="absolute left-1 top-1 rounded bg-black/75 px-1 py-0.5 font-mono text-[8px] text-white">{String(index + 1).padStart(2, "0")} · {shot.durationSec ?? 3}s</span><span className="absolute right-1 top-1 rounded bg-black/75 px-1 py-0.5 text-[7px] text-white/80">{shot.shotSize ?? "medium"}</span></div>
                  <div className="flex items-center justify-between gap-1 px-1.5 py-1"><span className="truncate text-[8px] font-medium text-white">{shot.label}</span>{index < scene.snaps.length - 1 && <span className="shrink-0 truncate text-[7px] text-sky-200">{transition?.type ?? "cut"}</span>}</div>
                </button>;
              })}</div> : <div className="rounded border border-dashed border-white/15 py-7 text-center text-[9px] text-white/50">Capture shots in the Shots tab to build the sequence timeline.</div>}
            </div>
          )}

          {/* Axis Quick-Snap Bar + One-Click Match Director View */}
          {viewMode === "director" && tab !== "sequence" && (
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
          {viewMode === "camera" && tab !== "sequence" && (
            <div className="pointer-events-none absolute right-3 top-3 rounded-full border border-white/15 bg-black/70 px-2.5 py-1 font-mono text-[9px] text-white/80 backdrop-blur">
              Drag orbit · Right-drag pan · Scroll zoom · WASD/Q·E fly · Shift fast
            </div>
          )}

          {/* Floating Gizmo / View Toolbar */}
          <div className={cx("absolute bottom-16 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-line bg-black/70 px-2 py-1 backdrop-blur", tab === "sequence" && "hidden")}>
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
            <button
              type="button"
              onClick={() => commit((s) => ({ ...s, pillMode: !s.pillMode }))}
              className={cx("rounded-full px-2 py-1 text-[10px]", scene.pillMode ? "bg-sky-500/25 text-sky-200" : "text-white/60 hover:text-white")}
              title="Toggle Seedance-style striped pill actors (no limbs) for clean AI camera-motion transfer"
            >
              Pills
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

          {/* Scene-Setting Generator Bar */}
          <div className="absolute bottom-3 left-1/2 flex w-[min(560px,92%)] -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-black/75 py-1 pl-3 pr-1 shadow-xl backdrop-blur">
            <Sparkles size={13} className="shrink-0 text-accent" />
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleBuildFromPrompt(); }}
              placeholder="Draft a shot: 'low-angle 85mm APS-C, f/1.4, focus 3m, slow dolly, film noir'"
              className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/40"
            />
            <button type="button" onClick={handleBuildFromPrompt} className="shrink-0 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-black hover:bg-slate-200">
              Draft setup
            </button>
          </div>
        </main>

        {/* Right Inspector */}
        <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto border-l border-line bg-[#131520] p-3 text-xs xl:w-72 xl:p-3.5">
          {selKind === "actor" && selActor ? (() => {
            const sp: ActorSpecies = selActor.species ?? "human";
            const meta = SPECIES_META[sp];
            const sv = actorScaleVec(selActor.scale);
            const setActorScale = (next: Vec3) => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, scale: next } : a)) }));
            return (
            <>
              <div className="flex items-center justify-between">
                <span className="font-semibold">{selActor.label}</span>
                <span className="text-[10px] text-mute">{meta.label}</span>
              </div>
              <label className="block">
                <div className="mb-1 text-[10px] text-mute">Label</div>
                <input className="a2e-field !h-8" value={selActor.label} onChange={(e) => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, label: e.target.value } : a)) }))} />
              </label>
              <div>
                <div className="mb-1 text-[10px] text-mute">Species</div>
                <div className="grid grid-cols-4 gap-1">
                  {SPECIES_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => commit((s) => ({
                        ...s,
                        actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, species: opt, pose: SPECIES_META[opt].poses.includes(a.pose) ? a.pose : SPECIES_META[opt].poses[0] } : a)),
                      }))}
                      className={cx("rounded-md border py-1 text-[9px] font-medium", sp === opt ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink")}
                    >
                      {SPECIES_META[opt].label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 text-[10px] text-mute">Color</div>
                <div className="flex flex-wrap gap-1.5">
                  {COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, color: c } : a)) }))} className={cx("h-5 w-5 rounded-full border-2", selActor.color === c ? "border-white" : "border-transparent")} style={{ background: c }} />
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 text-[10px] text-mute">Pose</div>
                <div className="grid grid-cols-3 gap-1">
                  {meta.poses.map((pose) => (
                    <button key={pose} type="button" onClick={() => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, pose } : a)) }))} className={cx("rounded-md border py-1 text-[10px] capitalize", selActor.pose === pose ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink")}>
                      {pose}
                    </button>
                  ))}
                </div>
              </div>
              <details className="rounded-lg border border-line bg-field p-2" open={!!(selActor.costume || selActor.expression || selActor.appearanceNotes)}><summary className="cursor-pointer text-[10px] font-semibold text-mute">Character continuity</summary><div className="mt-2 space-y-1.5"><label className="block text-[9px] text-mute">Costume<input value={selActor.costume ?? ""} onChange={(e) => commit((s) => ({ ...s, actors: s.actors.map((a) => a.id === selActor.id ? { ...a, costume: e.target.value } : a) }))} placeholder="e.g. red raincoat, worn boots" className="a2e-field mt-0.5 !h-7 text-[10px]" /></label><label className="block text-[9px] text-mute">Expression / emotion<input value={selActor.expression ?? ""} onChange={(e) => commit((s) => ({ ...s, actors: s.actors.map((a) => a.id === selActor.id ? { ...a, expression: e.target.value } : a) }))} placeholder="e.g. guarded, amused" className="a2e-field mt-0.5 !h-7 text-[10px]" /></label><label className="block text-[9px] text-mute">Appearance notes<input value={selActor.appearanceNotes ?? ""} onChange={(e) => commit((s) => ({ ...s, actors: s.actors.map((a) => a.id === selActor.id ? { ...a, appearanceNotes: e.target.value } : a) }))} placeholder="Hair, features, distinguishing marks" className="a2e-field mt-0.5 !h-7 text-[10px]" /></label></div></details>
              <VecInput label="Position" value={selActor.position} onChange={(v) => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, position: v } : a)) }))} />
              <label className="block">
                <div className="mb-1 flex justify-between text-[10px] text-mute"><span>Rotation Y</span><span className="font-mono">{Math.round((selActor.rotationY * 180) / Math.PI)}°</span></div>
                <input type="range" min={-Math.PI} max={Math.PI} step={0.05} value={selActor.rotationY} onChange={(e) => commit((s) => ({ ...s, actors: s.actors.map((a) => (a.id === selActor.id ? { ...a, rotationY: Number(e.target.value) } : a)) }))} className="a2e-range w-full" />
              </label>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-mute">
                  <span>Size ({sv[0].toFixed(2)}×)</span>
                  <button
                    type="button"
                    onClick={() => setLockScale((v) => !v)}
                    className="flex items-center gap-1 rounded border border-line bg-field px-1.5 py-0.5 text-[9px] text-mute hover:text-white"
                    title="Lock uniform X/Y/Z scaling"
                  >
                    {lockScale ? <Lock size={9} /> : <Unlock size={9} />} {lockScale ? "Locked" : "Free XYZ"}
                  </button>
                </div>
                <input
                  type="range"
                  min={ACTOR_SCALE_MIN}
                  max={ACTOR_SCALE_MAX}
                  step={0.05}
                  value={sv[0]}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setActorScale(lockScale ? [n, n, n] : [n, sv[1], sv[2]]);
                  }}
                  className="a2e-range w-full"
                />
                <VecInput
                  label="Scale (X / Y / Z)"
                  value={sv}
                  step={0.05}
                  onChange={(v) => {
                    if (lockScale) {
                      const changed = v[0] !== sv[0] ? v[0] : v[1] !== sv[1] ? v[1] : v[2];
                      const c = Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, changed));
                      setActorScale([c, c, c]);
                    } else {
                      setActorScale([
                        Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, v[0])),
                        Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, v[1])),
                        Math.max(ACTOR_SCALE_MIN, Math.min(ACTOR_SCALE_MAX, v[2])),
                      ]);
                    }
                  }}
                />
              </div>
              <div className="mt-auto flex gap-2">
                <button type="button" onClick={() => { const copy = { ...selActor, id: previzId("act"), position: [selActor.position[0] + 0.8, selActor.position[1], selActor.position[2]] as Vec3 }; commit((s) => ({ ...s, actors: [...s.actors, copy] })); selectItem("actor", copy.id); }} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-line bg-panel2 py-1.5 text-[11px] hover:border-accent">
                  <Copy size={12} /> Duplicate
                </button>
                <button type="button" onClick={() => { commit((s) => ({ ...s, actors: s.actors.filter((a) => a.id !== selActor.id) })); setSelKind("camera"); }} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-danger py-1.5 text-[11px] font-semibold text-white">
                  <Trash2 size={12} /> Delete
                </button>
              </div>
            </>
            );
          })() : selKind === "prop" && selProp ? (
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
                <button
                  type="button"
                  onClick={() => openGallery("replace")}
                  className="flex w-full items-center justify-between rounded-md border border-line bg-field px-2 py-1.5 text-[10px] hover:border-accent hover:bg-panel2"
                  title="Browse the full prop gallery (trees, cars, houses, bridges…)"
                >
                  <span className="flex items-center gap-1.5 capitalize">
                    <span
                      className="inline-block h-3 w-3 rounded-sm border border-white/20"
                      style={{ background: selProp.color }}
                    />
                    {selProp.shape}
                  </span>
                  <span className="flex items-center gap-1 text-mute">
                    <LayoutGrid size={10} /> Gallery…
                  </span>
                </button>
              </div>
              <div>
                <div className="mb-1 text-[10px] text-mute">Color</div>
                <div className="flex flex-wrap gap-1.5">
                  {COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, color: c } : p)) }))} className={cx("h-5 w-5 rounded-full border-2", selProp.color === c ? "border-white" : "border-transparent")} style={{ background: c }} />
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] text-mute">
                  <span className="flex items-center gap-1"><Lightbulb size={10} /> Light Source</span>
                  <button
                    type="button"
                    onClick={() =>
                      commit((s) => ({
                        ...s,
                        props: s.props.map((p) =>
                          p.id === selProp.id
                            ? p.light
                              ? { ...p, light: undefined }
                              : { ...p, light: { ...DEFAULT_PROP_LIGHT, color: p.emissive ?? DEFAULT_PROP_LIGHT.color } }
                            : p,
                        ),
                      }))
                    }
                    className={cx("rounded border px-1.5 py-0.5 text-[9px] font-semibold", selProp.light ? "border-amber-400/60 bg-amber-500/20 text-amber-200" : "border-line bg-field text-mute hover:text-ink")}
                  >
                    {selProp.light ? "On" : "Off"}
                  </button>
                </div>
                {selProp.light && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {PROP_LIGHT_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id && p.light ? { ...p, emissive: c, light: { ...p.light, color: c } } : p)) }))}
                          className={cx("h-5 w-5 rounded-full border-2", selProp.light?.color === c ? "border-white" : "border-transparent")}
                          style={{ background: c }}
                        />
                      ))}
                    </div>
                    <label className="block">
                      <div className="mb-0.5 flex justify-between text-[9px] text-mute">
                        <span>Intensity</span>
                        <span className="font-mono text-white">{selProp.light.intensity.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={0.5}
                        value={selProp.light.intensity}
                        onChange={(e) => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id && p.light ? { ...p, light: { ...p.light, intensity: Number(e.target.value) } } : p)) }))}
                        className="a2e-range w-full"
                      />
                    </label>
                    <label className="block">
                      <div className="mb-0.5 flex justify-between text-[9px] text-mute">
                        <span>Reach</span>
                        <span className="font-mono text-white">{selProp.light.distance.toFixed(0)}m</span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={40}
                        step={1}
                        value={selProp.light.distance}
                        onChange={(e) => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id && p.light ? { ...p, light: { ...p.light, distance: Number(e.target.value) } } : p)) }))}
                        className="a2e-range w-full"
                      />
                    </label>
                  </div>
                )}
              </div>
              <VecInput label="Position" value={selProp.position} onChange={(v) => commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, position: v } : p)) }))} />
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-mute">
                  <span>Resize</span>
                  <button
                    type="button"
                    onClick={() => setLockScale((v) => !v)}
                    className="flex items-center gap-1 rounded border border-line bg-field px-1.5 py-0.5 text-[9px] text-mute hover:text-white"
                  >
                    {lockScale ? <Lock size={9} /> : <Unlock size={9} />} {lockScale ? "Locked" : "Free XYZ"}
                  </button>
                </div>
                <VecInput
                  label="Scale (X / Y / Z)"
                  value={selProp.scale}
                  step={0.05}
                  onChange={(v) => {
                    const prev = selProp.scale;
                    if (lockScale) {
                      const ratio = v[0] !== prev[0] ? v[0] / Math.max(0.1, prev[0]) : v[1] !== prev[1] ? v[1] / Math.max(0.1, prev[1]) : v[2] / Math.max(0.1, prev[2]);
                      const next: Vec3 = [
                        Math.max(0.1, Number((prev[0] * ratio).toFixed(2))),
                        Math.max(0.1, Number((prev[1] * ratio).toFixed(2))),
                        Math.max(0.1, Number((prev[2] * ratio).toFixed(2))),
                      ];
                      commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, scale: next } : p)) }));
                    } else {
                      commit((s) => ({ ...s, props: s.props.map((p) => (p.id === selProp.id ? { ...p, scale: [Math.max(0.1, v[0]), Math.max(0.1, v[1]), Math.max(0.1, v[2])] } : p)) }));
                    }
                  }}
                />
              </div>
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
                <input type="range" min={FOCAL_MIN} max={FOCAL_MAX} step={1} value={selCam.focalMm} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? setCameraFocalMm(c, Number(e.target.value)) : c)) }))} className="a2e-range w-full" />
                <div className="flex flex-wrap gap-1">
                  {LENS_PRESETS.map((mm) => (
                    <button key={mm} type="button" onClick={() => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? setCameraFocalMm(c, mm) : c)) }))} className={cx("rounded border px-1.5 py-0.5 font-mono text-[9px] transition", selCam.focalMm === mm ? "border-accent bg-accent text-white" : "border-line bg-field text-mute hover:text-ink")}>
                      {mm}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2 rounded-lg border border-line bg-field p-2">
                <div className="text-[9px] font-semibold uppercase tracking-wide text-mute">Optics &amp; focus · approximate DOF guide</div>
                <label className="block text-[10px] text-mute">Sensor format
                  <select value={selCam.sensorFormat ?? "full-frame"} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, sensorFormat: e.target.value as keyof typeof SENSOR_FORMATS } : c) }))} className="a2e-field mt-1 !h-7 text-[10px]">
                    {Object.entries(SENSOR_FORMATS).map(([key, sensor]) => <option key={key} value={key}>{sensor.label}</option>)}
                  </select>
                </label>
                <div className="text-[9px] text-mute">Vertical FOV <span className="font-mono text-ink">{focalLengthToFov(selCam.focalMm, selCam.aspect, selCam.sensorFormat).toFixed(1)}°</span> · sensor changes framing for the same lens</div>
                <label className="block text-[10px] text-mute">Aperture
                  <select value={selCam.apertureF ?? 2.8} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, apertureF: Number(e.target.value) } : c) }))} className="a2e-field mt-1 !h-7 text-[10px]">
                    {[1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22].map((stop) => <option key={stop} value={stop}>f/{stop}</option>)}
                  </select>
                </label>
                <label className="block text-[10px] text-mute">Focus distance <span className="font-mono text-ink">{(selCam.focusDistanceM ?? 5).toFixed(1)}m</span>
                  <input type="range" min={0.3} max={30} step={0.1} value={selCam.focusDistanceM ?? 5} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, focusDistanceM: Number(e.target.value) } : c) }))} className="a2e-range w-full" />
                </label>
                {(() => { const dof = estimateDepthOfField(selCam.focalMm, selCam.apertureF ?? 2.8, selCam.focusDistanceM ?? 5, selCam.sensorFormat); return <div className="rounded bg-panel2 px-2 py-1 text-[9px] text-mute">Estimated sharp range <span className="font-mono text-ink">{dof.nearM.toFixed(2)}m–{dof.farM == null ? "∞" : `${dof.farM.toFixed(2)}m`}</span>{dof.totalM != null && <span> · {dof.totalM.toFixed(2)}m DOF</span>}</div>; })()}
                <div className="text-[8px] leading-relaxed text-mute">Planning estimate only; the current viewport does not render optical blur.</div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-mute">
                  <span>Dutch Angle (Roll)</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-white">{clampRoll(selCam.rollDeg)}°</span>
                    {clampRoll(selCam.rollDeg) !== 0 && (
                      <button type="button" onClick={() => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? setCameraRollDeg(c, 0) : c)) }))} className="text-[9px] text-accent hover:underline">Reset</button>
                    )}
                  </div>
                </div>
                <input type="range" min={ROLL_MIN} max={ROLL_MAX} step={1} value={clampRoll(selCam.rollDeg)} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? setCameraRollDeg(c, Number(e.target.value)) : c)) }))} className="a2e-range w-full" />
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
                    commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, moveTemplateId: undefined, movePath: "linear", waypoints: [], poseA: { position: [...c.position], target: [...c.target], focalMm: c.focalMm, rollDeg: clampRoll(c.rollDeg), apertureF: c.apertureF ?? 2.8, focusDistanceM: c.focusDistanceM ?? 5 } } : c)) }));
                    S().toast("Saved Start Pose A", "ok");
                  }}
                  className={cx("rounded-lg border py-1.5 text-[10px] font-medium", selCam.poseA ? "border-ok/40 bg-ok-soft text-ok" : "border-line bg-field text-mute hover:text-ink")}
                >
                  {selCam.poseA ? "✓ Start A Set" : "Set Start A"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, moveTemplateId: undefined, movePath: "linear", waypoints: [], poseB: { position: [...c.position], target: [...c.target], focalMm: c.focalMm, rollDeg: clampRoll(c.rollDeg), apertureF: c.apertureF ?? 2.8, focusDistanceM: c.focusDistanceM ?? 5 } } : c)) }));
                    S().toast("Saved End Pose B", "ok");
                  }}
                  className={cx("rounded-lg border py-1.5 text-[10px] font-medium", selCam.poseB ? "border-ok/40 bg-ok-soft text-ok" : "border-line bg-field text-mute hover:text-ink")}
                >
                  {selCam.poseB ? "✓ End B Set" : "Set End B"}
                </button>
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab("moves")}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/10 py-1.5 text-[10px] font-medium text-sky-200 hover:bg-sky-500/20"
                >
                  <Orbit size={11} /> Move Templates
                </button>
                <button
                  type="button"
                  disabled={previewing || !selCam.poseA || !selCam.poseB}
                  onClick={() => void handlePreviewMove(selCam)}
                  className="flex items-center justify-center gap-1 rounded-lg border border-line bg-panel2 px-3 py-1.5 text-[10px] font-medium text-amber-200 hover:border-amber-400/60 disabled:opacity-40"
                >
                  {previewing ? <Loader2 size={10} className="animate-spin" /> : <Play size={10} />} Play
                </button>
              </div>

              {selCam.poseA && selCam.poseB && (
                <div className="space-y-1.5 rounded-lg border border-line bg-field px-2.5 py-2 text-[10px] text-mute">
                <div>
                  Move: <span className="text-ink">{describeCameraMove(selCam)}</span>
                </div>
                <label className="block text-[9px]">Speed curve
                  <select value={selCam.moveEasing ?? "ease-in-out"} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, moveEasing: e.target.value as PrevizCamera["moveEasing"] } : c) }))} className="a2e-field mt-1 !h-7 text-[10px]">
                    <option value="ease-in-out">Ease in + out</option><option value="linear">Constant speed</option><option value="ease-in">Ease in</option><option value="ease-out">Ease out</option>
                  </select>
                </label>
                <div className="rounded border border-line bg-panel2 p-1.5">
                  <div className="mb-1 flex items-center justify-between"><span>Path keyframes · {2 + (selCam.waypoints?.length ?? 0)}</span><button type="button" disabled={(selCam.waypoints?.length ?? 0) >= 6} onClick={() => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, waypoints: [...(c.waypoints ?? []), { position: [...c.position], target: [...c.target], focalMm: c.focalMm, rollDeg: clampRoll(c.rollDeg), apertureF: c.apertureF ?? 2.8, focusDistanceM: c.focusDistanceM ?? 5 }] } : c) }))} className="rounded bg-accent/15 px-1.5 py-0.5 text-[8px] text-accent disabled:opacity-40">Add current pose</button></div>
                  {(selCam.waypoints ?? []).map((point, pointIndex) => <details key={`${selCam.id}-waypoint-${pointIndex}`} className="mb-1 rounded border border-line px-1.5 py-1"><summary className="cursor-pointer">Waypoint {pointIndex + 1} · {point.focalMm}mm <button type="button" onClick={(event) => { event.preventDefault(); commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, waypoints: (c.waypoints ?? []).filter((_, index) => index !== pointIndex) } : c) })); }} className="float-right text-danger">Remove</button></summary><div className="mt-1 space-y-1"><VecInput label="Position" value={point.position} onChange={(position) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, waypoints: (c.waypoints ?? []).map((p, index) => index === pointIndex ? { ...p, position } : p) } : c) }))} /><VecInput label="Look target" value={point.target} onChange={(target) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, waypoints: (c.waypoints ?? []).map((p, index) => index === pointIndex ? { ...p, target } : p) } : c) }))} /><label className="block">Focal length · {point.focalMm}mm<input type="range" min={FOCAL_MIN} max={FOCAL_MAX} value={point.focalMm} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, waypoints: (c.waypoints ?? []).map((p, index) => index === pointIndex ? { ...p, focalMm: Number(e.target.value) } : p) } : c) }))} className="a2e-range w-full" /></label><label className="block">Focus pull · {(point.focusDistanceM ?? 5).toFixed(1)}m<input type="range" min={0.3} max={30} step={0.1} value={point.focusDistanceM ?? 5} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, waypoints: (c.waypoints ?? []).map((p, index) => index === pointIndex ? { ...p, focusDistanceM: Number(e.target.value) } : p) } : c) }))} className="a2e-range w-full" /></label><label className="block">Aperture · f/{point.apertureF ?? 2.8}<input type="range" min={1.4} max={16} step={0.1} value={point.apertureF ?? 2.8} onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => c.id === selCam.id ? { ...c, waypoints: (c.waypoints ?? []).map((p, index) => index === pointIndex ? { ...p, apertureF: Number(e.target.value) } : p) } : c) }))} className="a2e-range w-full" /></label></div></details>)}
                </div>
                <label className="block">
                    <div className="mb-0.5 flex justify-between text-[9px]">
                      <span>Duration</span>
                      <span className="font-mono text-white">{(selCam.moveDurationSec ?? 2.4).toFixed(1)}s</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={6}
                      step={0.2}
                      value={selCam.moveDurationSec ?? 2.4}
                      onChange={(e) => commit((s) => ({ ...s, cameras: s.cameras.map((c) => (c.id === selCam.id ? { ...c, moveDurationSec: Number(e.target.value) } : c)) }))}
                      className="a2e-range w-full"
                    />
                  </label>
                  <div className="flex gap-1">
                    <input value={movePresetLabel} onChange={(e) => setMovePresetLabel(e.target.value)} placeholder="Name this move…" className="a2e-field !h-7 min-w-0 flex-1 text-[9px]" aria-label="Custom move preset name" />
                    <button type="button" onClick={saveCustomMove} className="rounded border border-line bg-panel2 px-2 text-[9px] text-accent">Save</button>
                  </div>
                  {!!scene.movePresets?.length && <div className="flex gap-1"><select value={movePresetId} onChange={(e) => setMovePresetId(e.target.value)} className="a2e-field !h-7 min-w-0 flex-1 text-[9px]"><option value="">Saved move presets ({scene.movePresets.length})</option>{scene.movePresets.map((preset) => <option key={preset.id} value={preset.id}>{preset.label}</option>)}</select><button type="button" disabled={!movePresetId} onClick={applyCustomMove} className="rounded border border-line bg-panel2 px-2 text-[9px] text-ink disabled:opacity-40">Apply</button><button type="button" disabled={!movePresetId} onClick={() => { commit((s) => ({ ...s, movePresets: (s.movePresets ?? []).filter((preset) => preset.id !== movePresetId) })); setMovePresetId(""); }} className="rounded border border-line px-2 text-[9px] text-danger disabled:opacity-40">×</button></div>}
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

      {/* Extensive Prop Gallery overlay */}
      {galleryMode && (
        <div
          className="absolute inset-0 z-[95] flex items-center justify-center bg-black/65 p-4"
          onPointerDown={() => setGalleryMode(null)}
        >
          <div
            className="flex max-h-[84%] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-line bg-[#131520] shadow-[0_24px_80px_rgba(0,0,0,0.7)]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <LayoutGrid size={15} className="text-sky-400" />
                {galleryMode === "replace" ? (
                  <span>
                    Replace shape <span className="text-mute">— {selProp?.label ?? ""}</span>
                  </span>
                ) : (
                  "Prop Gallery"
                )}
                <span className="font-mono text-[10px] font-normal text-mute">
                  {galleryItems.length}/{PROP_GALLERY.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGalleryMode(null)}
                className="rounded p-1 text-mute hover:bg-panel2 hover:text-white"
                title="Close gallery"
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-2">
              {[{ id: "all" as const, label: "All" }, ...PROP_GALLERY_CATEGORIES].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setGalleryCat(cat.id as PropGalleryCategory | "all")}
                  className={cx(
                    "rounded-full border px-2.5 py-0.5 text-[10px] font-medium transition",
                    galleryCat === cat.id
                      ? "border-sky-400 bg-sky-500/25 text-sky-200"
                      : "border-line bg-field text-mute hover:text-ink",
                  )}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="px-4 pt-3">
              <div className="relative">
                <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
                <input
                  value={galleryQuery}
                  onChange={(e) => setGalleryQuery(e.target.value.toLowerCase())}
                  placeholder="Search trees, cars, houses, bridges…"
                  className="a2e-field !h-8 !pl-7 text-[11px]"
                  autoFocus
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {galleryItems.length > 0 ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {galleryItems.map((item) => (
                    <button
                      key={item.shape}
                      type="button"
                      onClick={() => handleGalleryPick(item)}
                      className="group rounded-lg border border-line bg-field p-2 text-left transition hover:border-sky-400/70 hover:bg-panel2"
                      title={`${item.label} — ${item.hint}`}
                    >
                      <div
                        className="mb-1.5 h-9 rounded-md border border-white/10 transition group-hover:border-white/25"
                        style={{ background: `linear-gradient(145deg, ${item.color} 0%, ${item.color}99 55%, #0f172a 100%)` }}
                      />
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-[10px] font-semibold text-white">{item.label}</span>
                        {isLightShape(item.shape) && <Lightbulb size={9} className="shrink-0 text-amber-300" />}
                      </div>
                      <div className="truncate text-[8px] text-mute">{item.hint}</div>
                      <div className="mt-0.5 font-mono text-[8px] text-white/40">
                        {item.scale[0]}×{item.scale[1]}×{item.scale[2]}m
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center text-[11px] text-mute">No props match “{galleryQuery}”.</div>
              )}
            </div>
          </div>
        </div>
      )}
      {sequencePreviewUrl && <div className="fixed inset-0 z-[130] flex flex-col items-center justify-center bg-black/90 p-4 text-white" role="dialog" aria-modal="true" aria-label="Rendered sequence preview">
        <header className="mb-3 flex w-full max-w-6xl items-center justify-between"><div><div className="text-sm font-semibold">{sequenceSettings.title || scene.name} · rendered sequence</div><div className="text-[10px] text-white/60">{sequenceSummary.videoCount} generated video{sequenceSummary.videoCount === 1 ? "" : "s"}, {sequenceSummary.fallbackCount} previz still{sequenceSummary.fallbackCount === 1 ? "" : "s"} · {sequenceSettings.outputAspect} · {sequenceSettings.frameRate} fps</div></div><button type="button" onClick={closeSequencePreview} className="rounded border border-white/20 px-3 py-1.5 text-xs hover:bg-white/10" aria-label="Close rendered sequence preview">Close</button></header>
        <video src={sequencePreviewUrl} controls autoPlay playsInline className="max-h-[78vh] w-full max-w-6xl bg-black" />
        <p className="mt-2 max-w-4xl text-center text-[9px] text-white/50">This rendered preview uses the same normalized frames, transitions, and enabled audio as WebM export. Still-fallback shots are marked in the timeline.</p>
      </div>}
      {reviewMode && scene.snaps[reviewIndex] && (() => {
        const shot = scene.snaps[reviewIndex];
        return <div className="fixed inset-0 z-[120] flex flex-col bg-[#05060a] text-white" role="dialog" aria-modal="true" aria-label="Director review">
          <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/10 px-4"><div><div className="text-xs font-semibold">Director Review · {scene.name}</div><div className="text-[9px] text-white/55">Scene {shot.sceneNumber ?? 1} · Shot {shot.shotNumber ?? reviewIndex + 1} · {shot.durationSec ?? 3}s · {reviewIndex + 1} / {scene.snaps.length}</div></div><div className="flex items-center gap-2"><button type="button" disabled={scene.snaps.length < 2} onClick={() => setReviewPlaying((playing) => !playing)} className="rounded border border-white/20 px-3 py-1 text-[10px] disabled:opacity-40">{reviewPlaying ? "Pause" : "Play sequence"}</button><button type="button" onClick={() => { setReviewMode(false); setReviewPlaying(false); }} className="rounded p-1 text-white/65 hover:bg-white/10" aria-label="Exit Director Review"><X size={17} /></button></div></header>
          <main className="flex min-h-0 flex-1 items-center justify-center p-4"><button type="button" disabled={reviewIndex === 0} onClick={() => setReviewIndex((index) => Math.max(0, index - 1))} className="mr-3 rounded-full border border-white/15 p-2 disabled:opacity-20" aria-label="Previous shot"><ArrowUp className="-rotate-90" size={16} /></button><div className="flex h-full min-w-0 flex-1 flex-col items-center justify-center"><img src={shot.dataUrl} alt={`${shot.label} preview`} className="max-h-[calc(100vh-190px)] max-w-full object-contain"/><div className="mt-3 w-full max-w-4xl text-center"><div className="text-sm font-semibold">{shot.label}</div><div className="mt-1 text-xs text-white/65">{shot.subject || shot.prompt}</div>{shot.dialogue && <div className="mt-1 text-xs italic text-white/80">“{shot.dialogue}”</div>}<div className="mt-1 text-[10px] text-white/45">{shot.cameraSnapshot?.focalMm ?? "—"}mm · {shot.shotSize ?? "medium"} · {shot.transition ?? "cut"}</div></div></div><button type="button" disabled={reviewIndex >= scene.snaps.length - 1} onClick={() => setReviewIndex((index) => Math.min(scene.snaps.length - 1, index + 1))} className="ml-3 rounded-full border border-white/15 p-2 disabled:opacity-20" aria-label="Next shot"><ArrowUp className="rotate-90" size={16} /></button></main>
          <footer className="flex gap-2 overflow-x-auto border-t border-white/10 p-2">{scene.snaps.map((item, index) => <button key={item.id} type="button" onClick={() => setReviewIndex(index)} className={cx("relative h-16 w-28 shrink-0 overflow-hidden rounded border", index === reviewIndex ? "border-accent" : "border-white/15")}><img src={item.dataUrl} alt="" className="h-full w-full object-cover"/><span className="absolute bottom-0 left-0 right-0 truncate bg-black/75 px-1 text-left text-[8px]">{index + 1} · {item.label}</span></button>)}</footer>
        </div>;
      })()}
    </div>
  );
}
