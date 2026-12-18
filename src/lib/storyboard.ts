import type { Edge } from "@xyflow/react";
import type { FlowNode, RuntimeState } from "./types";
import { getDef } from "./registry";
import { membersOfFrame } from "./layout";

export interface StoryboardClip {
  id: string;
  nodeId: string;
  title: string;
  caption: string;
  kind: "video" | "image";
  url: string;
  cover?: string;
  durationSec: number;
  audioUrl?: string;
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

/** Generate valid SRT subtitles timed sequentially across `clips`. */
export function formatSrt(clips: StoryboardClip[]): string {
  let cursor = 0;
  return clips
    .map((clip, idx) => {
      const start = cursor;
      const end = cursor + Math.max(0.5, clip.durationSec);
      cursor = end;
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
    lines.push(`duration ${c.durationSec.toFixed(2)}`);
  });
  return lines.join("\n") + "\n";
}

/** Build a portable JSON EDL describing the cut sequence. */
export function buildEdlJson(clips: StoryboardClip[], title = "Storyboard Cut"): string {
  let cursor = 0;
  const items = clips.map((c, idx) => {
    const startSec = Number(cursor.toFixed(2));
    cursor += c.durationSec;
    return { index: idx + 1, nodeId: c.nodeId, title: c.title, kind: c.kind, url: c.url, startSec, endSec: Number(cursor.toFixed(2)), durationSec: c.durationSec, caption: c.caption };
  });
  return JSON.stringify({ title, totalDurationSec: Number(cursor.toFixed(2)), clips: items }, null, 2);
}

/**
 * Zero-install browser WebM exporter using `<canvas>.captureStream()` + `MediaRecorder`.
 * Falls back cleanly with a descriptive error if a remote host blocks CORS canvas capture.
 */
export async function exportStoryboardWebm(
  clips: StoryboardClip[],
  opts: { width?: number; height?: number; burnCaptions?: boolean; onProgress?: (pct: number, label: string) => void } = {},
): Promise<Blob> {
  if (!clips.length) throw new Error("No completed clips to export.");
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error("In-browser video export requires a modern browser with MediaRecorder.");
  }
  const width = opts.width ?? 1280;
  const height = opts.height ?? 720;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not initialize 2D canvas.");

  const stream = canvas.captureStream(30);
  const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
    ? "video/webm;codecs=vp9"
    : MediaRecorder.isTypeSupported("video/webm")
      ? "video/webm"
      : "";
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || "video/webm" }));
    recorder.onerror = () => reject(new Error("MediaRecorder failed while capturing storyboard."));
  });

  const drawFrame = (source: CanvasImageSource, sw: number, sh: number, caption?: string) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, width, height);
    const scale = Math.min(width / Math.max(1, sw), height / Math.max(1, sh));
    const dw = sw * scale;
    const dh = sh * scale;
    ctx.drawImage(source, (width - dw) / 2, (height - dh) / 2, dw, dh);
    if (opts.burnCaptions && caption) {
      const text = caption.replace(/\s+/g, " ").trim().slice(0, 96);
      ctx.font = `600 ${Math.round(height * 0.036)}px system-ui, sans-serif`;
      const padX = 22;
      const tw = Math.min(width - 80, ctx.measureText(text).width + padX * 2);
      const bx = (width - tw) / 2;
      const by = height - Math.round(height * 0.14);
      ctx.fillStyle = "rgba(0,0,0,0.68)";
      ctx.fillRect(bx, by, tw, Math.round(height * 0.075));
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, width / 2, by + Math.round(height * 0.038), width - 100);
    }
  };

  recorder.start();
  try {
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      opts.onProgress?.(Math.round((i / clips.length) * 100), `Rendering ${clip.title} (${i + 1}/${clips.length})`);
      if (clip.kind === "image") {
        const img = new Image();
        img.crossOrigin = "anonymous";
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = () => rej(new Error(`Could not load "${clip.title}" with CORS for browser export. Download SRT + FFmpeg manifest instead.`));
          img.src = clip.url;
        });
        const end = performance.now() + clip.durationSec * 1000;
        while (performance.now() < end) {
          drawFrame(img, img.naturalWidth, img.naturalHeight, clip.caption || clip.title);
          await new Promise((r) => setTimeout(r, 33));
        }
      } else {
        const video = document.createElement("video");
        video.crossOrigin = "anonymous";
        video.muted = true;
        video.playsInline = true;
        video.src = clip.url;
        await new Promise<void>((res, rej) => {
          video.onloadeddata = () => res();
          video.onerror = () => rej(new Error(`Could not load "${clip.title}" with CORS for browser export. Download SRT + FFmpeg manifest instead.`));
        });
        await video.play();
        const maxMs = Math.min(clip.durationSec, Number.isFinite(video.duration) && video.duration > 0 ? video.duration : clip.durationSec) * 1000;
        const start = performance.now();
        while (!video.ended && performance.now() - start < maxMs) {
          drawFrame(video, video.videoWidth, video.videoHeight, clip.caption || clip.title);
          await new Promise((r) => setTimeout(r, 33));
        }
        video.pause();
      }
    }
    opts.onProgress?.(100, "Finalizing WebM…");
  } finally {
    recorder.stop();
  }
  return done;
}
