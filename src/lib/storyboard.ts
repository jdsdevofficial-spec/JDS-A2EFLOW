import type { Edge } from "@xyflow/react";
import type { FlowNode, RuntimeState } from "./types";
import { getDef } from "./registry";
import { membersOfFrame } from "./layout";
import type { PrevizShotTransition } from "./previz";

export interface StoryboardAudioTrack {
  id: string;
  url: string;
  label: string;
  startSec: number;
  gain: number;
}

export interface StoryboardPlan {
  frameId?: string;
  order: string[];
  durations: Record<string, number>;
  sourceInSec?: Record<string, number>;
  audioTracks?: StoryboardAudioTrack[];
  aspect: "9:16" | "16:9";
  burnCaptions: boolean;
}

export interface StoryboardClip {
  id: string;
  nodeId: string;
  title: string;
  caption: string;
  kind: "video" | "image";
  url: string;
  cover?: string;
  durationSec: number;
  sourceInSec?: number;
  sourceDurationSec?: number;
  audioUrl?: string;
  transition?: PrevizShotTransition;
  transitionDurationSec?: number;
  sourceModelId?: string;
  sourceProviderId?: string;
}

function defaultDuration(node: FlowNode): number {
  const raw = Number(node.data.params?.duration ?? node.data.params?.video_time ?? 0);
  if (Number.isFinite(raw) && raw > 0) return Math.min(30, raw);
  return 5;
}

function promptCaption(node: FlowNode, nodes: FlowNode[], edges: Edge[]): string {
  const inline = String(node.data.params?.prompt ?? "").trim();
  if (inline) return inline;
  const inPrompt = edges.find((e) => e.target === node.id && e.targetHandle === "prompt");
  if (inPrompt) {
    const src = nodes.find((n) => n.id === inPrompt.source);
    if (src?.data.text) return String(src.data.text).trim();
    if (src?.data.description) return String(src.data.description).trim();
  }
  return String(node.data.title || getDef(node.data.modelId)?.name || "");
}

/** Collect completed video/image outputs in reading order for timeline playback & export. */
export function collectStoryboardClips(
  nodes: FlowNode[],
  edges: Edge[],
  runtime: Record<string, RuntimeState>,
  frameId?: string,
): StoryboardClip[] {
  const scope = frameId
    ? (() => {
        const frame = nodes.find((n) => n.id === frameId && n.type === "frame");
        return frame ? membersOfFrame(nodes, frame) : [];
      })()
    : nodes.filter((n) => n.type === "model" || (n.type === "media" && n.data.previzSnap));

  const sorted = [...scope].sort((a, b) => {
    const rowDiff = Math.round(a.position.y / 120) - Math.round(b.position.y / 120);
    return rowDiff !== 0 ? rowDiff : a.position.x - b.position.x;
  });

  const clips: StoryboardClip[] = [];
  for (const node of sorted) {
    // Include exported 3D Previz storyboard snapshot nodes inside a frame (or tagged previzSnap).
    if (node.type === "media" && node.data.media === "image" && (node.data.previzSnap || frameId)) {
      const first = Array.isArray(node.data.items) ? (node.data.items as { id?: string; url?: string }[]).find((i) => i?.url) : undefined;
      if (first?.url) {
        const dur = Number(node.data.durationSec);
        clips.push({
          id: `${node.id}:${first.id ?? clips.length}`,
          nodeId: node.id,
          title: String(node.data.label || `Shot ${clips.length + 1}`),
          caption: String(node.data.note || node.data.label || ""),
          kind: "image",
          url: first.url,
          durationSec: Number.isFinite(dur) && dur > 0 ? Math.min(30, dur) : 3,
        });
      }
      continue;
    }
    const rt = runtime[node.id];
    const results = rt?.results ?? [];
    const media = results.find((r) => (r.type === "video" || r.type === "image") && r.url);
    if (!media?.url) continue;
    const def = getDef(node.data.modelId);
    const kind = media.type === "video" ? "video" : "image";
    clips.push({
      id: `${node.id}:${media.assetId ?? clips.length}`,
      nodeId: node.id,
      title: String(node.data.title || def?.name || `Shot ${clips.length + 1}`),
      caption: promptCaption(node, nodes, edges),
      kind,
      url: media.url,
      cover: media.cover,
      durationSec: kind === "video" ? defaultDuration(node) : 3,
    });
  }
  return clips;
}

function pad(n: number, len = 2): string {
  return String(n).padStart(len, "0");
}

export function srtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

const VIDEO_TRANSITIONS = new Set<PrevizShotTransition>(["cross-dissolve", "whip-pan", "push", "continuous-move", "fade-through-black"]);

function transitionOverlap(clips: StoryboardClip[], index: number): number {
  if (index >= clips.length - 1) return 0;
  const clip = clips[index];
  if (!clip.transition || !VIDEO_TRANSITIONS.has(clip.transition)) return 0;
  const own = Math.max(0.5, Number(clip.durationSec) || 0.5);
  const next = Math.max(0.5, Number(clips[index + 1].durationSec) || 0.5);
  return Math.min(Math.max(0, Number(clip.transitionDurationSec) || 0), own / 2, next / 2);
}

export function storyboardTimeline(clips: StoryboardClip[]): { startSec: number; endSec: number; durationSec: number; transitionOverlapSec: number }[] {
  let cursor = 0;
  return clips.map((clip, index) => {
    const durationSec = Math.max(0.5, Number(clip.durationSec) || 0.5);
    const startSec = cursor;
    const endSec = startSec + durationSec;
    const overlap = transitionOverlap(clips, index);
    cursor = endSec - overlap;
    return { startSec: Number(startSec.toFixed(3)), endSec: Number(endSec.toFixed(3)), durationSec, transitionOverlapSec: overlap };
  });
}

/** Generate valid SRT subtitles using the same overlap-aware timing as WebM/EDL exports. */
export function formatSrt(clips: StoryboardClip[]): string {
  const timeline = storyboardTimeline(clips);
  return clips
    .map((clip, idx) => {
      const start = timeline[idx]?.startSec ?? 0;
      const end = timeline[idx]?.endSec ?? start;
      const text = (clip.caption || clip.title).replace(/\s+/g, " ").trim().slice(0, 140);
      return `${idx + 1}\n${srtTimestamp(start)} --> ${srtTimestamp(end)}\n${text}`;
    })
    .join("\n\n") + (clips.length ? "\n" : "");
}

/** Generate an FFmpeg concat manifest referencing local filenames for optional desktop mastering. */
export function buildFfmpegConcat(clips: StoryboardClip[]): string {
  const lines = ["# Save each clip in the same folder using these filenames, then run:", "# ffmpeg -f concat -safe 0 -i storyboard.txt -c:v libx264 -pix_fmt yuv420p final.mp4"];
  clips.forEach((c, i) => {
    const ext = c.kind === "video" ? "mp4" : "png";
    lines.push(`file 'shot-${String(i + 1).padStart(2, "0")}.${ext}'`);
    if (c.sourceInSec && c.sourceInSec > 0) lines.push(`inpoint ${c.sourceInSec.toFixed(2)}`);
    if (c.sourceInSec && c.sourceInSec > 0) lines.push(`outpoint ${((c.sourceInSec ?? 0) + c.durationSec).toFixed(2)}`);
    lines.push(`duration ${c.durationSec.toFixed(2)}`);
  });
  return lines.join("\n") + "\n";
}

/** Build a portable JSON EDL describing the cut sequence. */
export function buildEdlJson(clips: StoryboardClip[], title = "Storyboard Cut", audioTracks: StoryboardAudioTrack[] = []): string {
  const timeline = storyboardTimeline(clips);
  const items = clips.map((c, idx) => ({
    index: idx + 1,
    nodeId: c.nodeId,
    title: c.title,
    kind: c.kind,
    url: c.url,
    startSec: timeline[idx]?.startSec ?? 0,
    endSec: timeline[idx]?.endSec ?? 0,
    sourceInSec: c.sourceInSec ?? 0,
    sourceOutSec: Number(((c.sourceInSec ?? 0) + c.durationSec).toFixed(2)),
    durationSec: c.durationSec,
    transition: c.transition ?? "cut",
    transitionDurationSec: c.transitionDurationSec ?? 0,
    sourceModelId: c.sourceModelId,
    sourceProviderId: c.sourceProviderId,
    caption: c.caption,
  }));
  const totalDurationSec = timeline.at(-1)?.endSec ?? 0;
  return JSON.stringify({ title, totalDurationSec, clips: items, audioTracks: audioTracks.map((track) => ({ ...track, endSec: totalDurationSec })) }, null, 2);
}

async function createAudioMix(tracks: StoryboardAudioTrack[], totalDurationSec: number, includeClipAudio = false): Promise<{ context: AudioContext | null; stream?: MediaStream; destination?: MediaStreamAudioDestinationNode }> {
  if (!tracks.length && !includeClipAudio) return { context: null };
  if (typeof AudioContext === "undefined") throw new Error("Audio export requires Web Audio support in this browser.");
  const context = new AudioContext();
  try {
    await context.resume();
    const destination = context.createMediaStreamDestination();
    for (const track of tracks) {
      const startSec = Math.max(0, track.startSec);
      if (!track.url || startSec >= totalDurationSec) continue;
      const response = await fetch(track.url);
      if (!response.ok) throw new Error(`Audio track “${track.label}” could not be fetched (HTTP ${response.status}).`);
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      gain.gain.value = Math.max(0, Math.min(2, track.gain));
      source.connect(gain);
      gain.connect(destination);
      source.start(context.currentTime + startSec, 0, Math.min(buffer.duration, totalDurationSec - startSec));
    }
    await context.suspend();
    return { context, stream: destination.stream, destination };
  } catch (error) {
    await context.close();
    throw new Error(`Audio mix could not be prepared. Check the URL and remote CORS access. ${error instanceof Error ? error.message : ""}`);
  }
}

async function loadStoryboardVisual(clip: StoryboardClip): Promise<HTMLImageElement | HTMLVideoElement> {
  if (clip.kind === "image") {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error(`Could not load “${clip.title}” with CORS for browser export. Download SRT + FFmpeg manifest instead.`));
      img.src = clip.url;
    });
    return img;
  }
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = clip.url;
  await new Promise<void>((res, rej) => {
    video.onloadeddata = () => res();
    video.onerror = () => rej(new Error(`Could not load “${clip.title}” with CORS for browser export. Download SRT + FFmpeg manifest instead.`));
  });
  return video;
}

/**
 * Zero-install browser WebM exporter. It normalizes sources to one canvas size/frame rate,
 * overlaps supported transitions, and can mix external music plus each source video's audio.
 * Remote media/audio must permit browser CORS; otherwise an EDL/FFmpeg handoff is safer.
 */
export async function exportStoryboardWebm(
  clips: StoryboardClip[],
  opts: {
    width?: number;
    height?: number;
    frameRate?: 24 | 25 | 30 | 60;
    burnCaptions?: boolean;
    audioTracks?: StoryboardAudioTrack[];
    includeClipAudio?: boolean;
    onProgress?: (pct: number, label: string) => void;
  } = {},
): Promise<Blob> {
  if (!clips.length) throw new Error("No completed clips to export.");
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error("In-browser video export requires a modern browser with MediaRecorder.");
  }
  const width = Math.max(320, Math.round(opts.width ?? 1280));
  const height = Math.max(180, Math.round(opts.height ?? 720));
  const frameRate = opts.frameRate ?? 30;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize 2D canvas.");
  const visuals = await Promise.all(clips.map(loadStoryboardVisual));
  const timeline = storyboardTimeline(clips);
  const totalDurationSec = timeline.at(-1)?.endSec ?? 0;
  const stream = canvas.captureStream(frameRate);
  let audioMix: { context: AudioContext | null; stream?: MediaStream; destination?: MediaStreamAudioDestinationNode } = { context: null };
  try {
    audioMix = await createAudioMix(opts.audioTracks ?? [], totalDurationSec, !!opts.includeClipAudio);
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    throw error;
  }
  audioMix.stream?.getAudioTracks().forEach((track) => stream.addTrack(track));

  const clipAudioGains = new Map<number, GainNode>();
  if (opts.includeClipAudio && audioMix.context) {
    try {
      visuals.forEach((visual, index) => {
        if (!(visual instanceof HTMLVideoElement)) return;
        visual.muted = false;
        const source = audioMix.context!.createMediaElementSource(visual);
        const gain = audioMix.context!.createGain();
        gain.gain.value = 0;
        source.connect(gain);
        gain.connect(audioMix.destination!);
        clipAudioGains.set(index, gain);
      });
    } catch (error) {
      await audioMix.context.close().catch(() => undefined);
      stream.getTracks().forEach((track) => track.stop());
      throw new Error(`Source clip audio could not be mixed in this browser. ${error instanceof Error ? error.message : ""}`);
    }
  }
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : MediaRecorder.isTypeSupported("video/webm")
      ? "video/webm"
      : "";
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = async () => {
      await audioMix.context?.close().catch(() => undefined);
      stream.getTracks().forEach((track) => track.stop());
      resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
    };
    recorder.onerror = () => reject(new Error("MediaRecorder failed while capturing storyboard."));
  });

  const drawVisual = (source: CanvasImageSource, sw: number, sh: number, alpha = 1, offsetX = 0) => {
    const scale = Math.min(width / Math.max(1, sw), height / Math.max(1, sh));
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.drawImage(source, (width - dw) / 2 + offsetX, (height - dh) / 2, dw, dh);
    ctx.restore();
  };
  const drawCaption = (caption?: string) => {
    if (!opts.burnCaptions || !caption) return;
    const text = caption.replace(/\s+/g, " ").trim().slice(0, 96);
    ctx.font = `600 ${Math.round(height * 0.036)}px system-ui, sans-serif`;
    const tw = Math.min(width - 80, ctx.measureText(text).width + 44);
    const bx = (width - tw) / 2;
    const by = height - Math.round(height * 0.14);
    ctx.fillStyle = "rgba(0,0,0,0.68)";
    ctx.fillRect(bx, by, tw, Math.round(height * 0.075));
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, width / 2, by + Math.round(height * 0.038), width - 100);
  };
  const drawAt = (timeSec: number) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
    const active = timeline.map((item, index) => ({ item, index })).filter(({ item }) => timeSec >= item.startSec && timeSec < item.endSec);
    if (!active.length) return;
    if (active.length >= 2) {
      const outgoing = active[0];
      const incoming = active[active.length - 1];
      const transition = clips[outgoing.index].transition ?? "cross-dissolve";
      const overlap = Math.max(0.001, outgoing.item.transitionOverlapSec);
      const progress = Math.max(0, Math.min(1, (timeSec - incoming.item.startSec) / overlap));
      const oldVisual = visuals[outgoing.index];
      const nextVisual = visuals[incoming.index];
      const oldW = oldVisual instanceof HTMLVideoElement ? oldVisual.videoWidth : oldVisual.naturalWidth;
      const oldH = oldVisual instanceof HTMLVideoElement ? oldVisual.videoHeight : oldVisual.naturalHeight;
      const nextW = nextVisual instanceof HTMLVideoElement ? nextVisual.videoWidth : nextVisual.naturalWidth;
      const nextH = nextVisual instanceof HTMLVideoElement ? nextVisual.videoHeight : nextVisual.naturalHeight;
      if (transition === "fade-through-black") {
        if (progress < 0.5) drawVisual(oldVisual, oldW, oldH, 1 - progress * 2);
        else drawVisual(nextVisual, nextW, nextH, (progress - 0.5) * 2);
      } else if (transition === "push" || transition === "whip-pan") {
        const direction = transition === "push" ? 1 : -1;
        drawVisual(oldVisual, oldW, oldH, 1, -direction * progress * width);
        drawVisual(nextVisual, nextW, nextH, 1, direction * (1 - progress) * width);
      } else {
        drawVisual(oldVisual, oldW, oldH, 1 - progress);
        drawVisual(nextVisual, nextW, nextH, progress);
      }
      drawCaption(progress >= 0.5 ? clips[incoming.index].caption || clips[incoming.index].title : clips[outgoing.index].caption || clips[outgoing.index].title);
    } else {
      const { index } = active[0];
      const visual = visuals[index];
      const sw = visual instanceof HTMLVideoElement ? visual.videoWidth : visual.naturalWidth;
      const sh = visual instanceof HTMLVideoElement ? visual.videoHeight : visual.naturalHeight;
      drawVisual(visual, sw, sh);
      drawCaption(clips[index].caption || clips[index].title);
    }
  };

  recorder.start();
  void audioMix.context?.resume();
  const startedVideos = new Set<number>();
  const ensureVideoPlaying = async (index: number, elapsedSec: number) => {
    const visual = visuals[index];
    if (!(visual instanceof HTMLVideoElement) || startedVideos.has(index)) return;
    const sourceIn = Math.max(0, clips[index].sourceInSec ?? 0);
    const maxIn = Number.isFinite(visual.duration) ? Math.max(0, visual.duration - 0.05) : sourceIn;
    visual.currentTime = Math.min(sourceIn + elapsedSec, maxIn);
    try {
      await visual.play();
      startedVideos.add(index);
    } catch (error) {
      throw new Error(`Could not play generated clip “${clips[index].title}”. ${error instanceof Error ? error.message : ""}`);
    }
  };
  const updateClipAudio = (active: { item: (typeof timeline)[number]; index: number }[], timeSec: number) => {
    const context = audioMix.context;
    if (!context || !clipAudioGains.size) return;
    for (const [index, gain] of clipAudioGains) {
      const current = active.find((entry) => entry.index === index);
      let level = current ? 1 : 0;
      if (active.length >= 2) {
        const incoming = active[active.length - 1];
        const outgoing = active[0];
        const overlap = Math.max(0.001, outgoing.item.transitionOverlapSec);
        const progress = Math.max(0, Math.min(1, (timeSec - incoming.item.startSec) / overlap));
        if (index === outgoing.index) level = 1 - progress;
        if (index === incoming.index) level = progress;
      }
      gain.gain.setValueAtTime(level, context.currentTime);
    }
  };

  try {
    const wallStart = performance.now();
    let lastProgress = -1;
    while (true) {
      const elapsedSec = (performance.now() - wallStart) / 1000;
      if (elapsedSec >= totalDurationSec) break;
      const active = timeline.map((item, index) => ({ item, index })).filter(({ item }) => elapsedSec >= item.startSec && elapsedSec < item.endSec);
      await Promise.all(active.map(({ index, item }) => ensureVideoPlaying(index, Math.max(0, elapsedSec - item.startSec))));
      updateClipAudio(active, elapsedSec);
      drawAt(elapsedSec);
      const pct = Math.min(99, Math.floor((elapsedSec / Math.max(0.001, totalDurationSec)) * 100));
      if (pct !== lastProgress) {
        opts.onProgress?.(pct, `Rendering sequence · ${pct}%`);
        lastProgress = pct;
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1000 / frameRate));
    }
    drawAt(Math.max(0, totalDurationSec - 1 / frameRate));
    opts.onProgress?.(100, "Finalizing WebM…");
  } finally {
    for (const visual of visuals) if (visual instanceof HTMLVideoElement) visual.pause();
    recorder.stop();
  }
  return done;
}
