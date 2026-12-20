import { useMemo, useState } from "react";
import { Copy, Download, ExternalLink, Maximize2, Music } from "lucide-react";
import type { Media, Result } from "../lib/types";
import { imageSeatTargets, nodeLabel, useStore } from "../lib/store";
import { requestedRatio } from "../lib/fit";
import { outputsOf } from "../lib/engine";
import { apiGatewayLabel, auth, uploadFile } from "../lib/api";
import { IconBtn, cx } from "./ui";
import { MediaFrame } from "./MediaFrame";

export function useOutputs(id: string): Result[] {
  const key = useStore((_s) => JSON.stringify(outputsOf(id)));
  return useMemo(() => JSON.parse(key) as Result[], [key]);
}

const MEDIA_EXTENSIONS: Record<Media, Set<string>> = {
  image: new Set(["png", "jpg", "jpeg", "webp", "gif", "avif", "bmp", "tif", "tiff"]),
  video: new Set(["mp4", "webm", "mov", "m4v", "mkv", "avi"]),
  audio: new Set(["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac", "opus"]),
  text: new Set(["txt"]),
};
const DEFAULT_EXTENSION: Record<Media, string> = { image: "png", video: "mp4", audio: "mp3", text: "txt" };
const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif",
  "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/x-m4v": "m4v",
  "audio/mpeg": "mp3", "audio/wav": "wav", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/aac": "aac", "audio/flac": "flac", "audio/opus": "opus",
  "text/plain": "txt",
};

/** Keep downloads' file extension aligned with the real media URL or data-URL MIME type. */
export function mediaFileExtension(url: string, type: Media): string {
  let candidate = "";
  if (url.startsWith("data:")) {
    const mime = /^data:([^;,]+)/i.exec(url)?.[1]?.toLowerCase();
    candidate = mime ? MIME_EXTENSIONS[mime] ?? "" : "";
  } else {
    try {
      const pathname = new URL(url, "https://media.invalid").pathname;
      candidate = /\.([a-z0-9]{2,5})$/i.exec(pathname)?.[1]?.toLowerCase() ?? "";
    } catch { /* fall back to the default extension for this media kind */ }
  }
  return MEDIA_EXTENSIONS[type].has(candidate) ? candidate : DEFAULT_EXTENSION[type];
}

export async function downloadUrl(url: string, type: Media, filename?: string) {
  const ext = mediaFileExtension(url, type);
  const name = filename || `a2e-${type}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "")}.${ext}`;
  try {
    const r = await fetch(url);
    const b = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch {
    window.open(url, "_blank");
  }
}

export function ResultView({ results, color, compact, box, deferVideo, nodeId }: { results: Result[]; color: string; compact?: boolean; box?: { w: number; h: number }; deferVideo?: boolean; nodeId?: string }) {
  const deferSetting = useStore((s) => s.settings.deferCanvasVideo ?? true);
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  // "Frame → node" targets for this result's node: only picture inputs a frame can legally land in.
  const frameTargets = useMemo(() => (nodeId ? imageSeatTargets(nodes, edges) : []), [nodeId, nodes, edges]);
  // The aspect this node asked for — passed down so MediaFrame can flag a rendered mismatch.
  const want = useMemo(() => {
    if (!nodeId) return null;
    const n = nodes.find((x) => x.id === nodeId);
    return n?.type === "model" ? requestedRatio(n.data.params) : null;
  }, [nodeId, nodes]);
  const [frameBusy, setFrameBusy] = useState(false);
  // In canvas nodes, defer for decoder/memory pressure; standalone result panels mount player controls immediately.
  const useDeferredVideo = deferVideo ?? (nodeId ? deferSetting : false);
  const view = (url: string, type: Media) => useStore.getState().set({ viewer: { url, type } });
  const toast = useStore((s) => s.toast);
  const uploadLocal = async (r: Result) => {
    if (!r.url) return;
    const S = useStore.getState();
    if (!S.apiKeySet) { S.set({ modal: "key" }); return; }
    S.toast(`Uploading local file through ${apiGatewayLabel(auth.baseUrl)}…`, "info");
    try {
      const blob = await (await fetch(r.url)).blob();
      const url = await uploadFile(new File([blob], `local-${Date.now()}.${blob.type.includes("video") ? "mp4" : blob.type.includes("audio") ? "mp3" : "png"}`, { type: blob.type || "application/octet-stream" }));
      // replace the blob with the hosted URL so downstream API nodes can use it
      const data = r.type === "video" ? "join" : undefined;
      void data;
      const rt = S.runtime;
      for (const [nid, state] of Object.entries(rt)) {
        if (!state.results?.some((x) => x.url === r.url)) continue;
        S.setRuntime(nid, { results: state.results.map((x) => (x.url === r.url ? { ...x, url, local: false } : x)) });
      }
      navigator.clipboard?.writeText(url);
      toast("Uploaded — hosted URL copied to your clipboard", "ok");
    } catch (e: any) {
      S.toast(e?.message ?? "Upload failed", "err");
    }
  };
  const media = results.filter((r) => r.url);
  const imgs = media.filter((r) => r.type === "image");
  return (
    <div className="space-y-2" style={{ ["--nc" as any]: color }}>
      {imgs.length > 0 && (
        <div className={cx("grid gap-1.5", imgs.length === 1 ? "grid-cols-1" : "grid-cols-2")}>
          {imgs.map((r, i) => (
            <div key={i} className="group/img relative">
              <MediaFrame
                src={r.url!}
                kind="image"
                {...(box
                  ? { box: imgs.length === 1 ? box : { w: Math.floor((box.w - 6) / 2), h: Math.floor((box.w - 6) / 2) * 2 } }
                  : { max: imgs.length === 1 ? (compact ? 150 : 260) : 160 })}
                className="cursor-zoom-in"
                onClick={() => view(r.url!, "image")}
                expectRatio={want?.value ?? null}
                expectLabel={want?.label}
              />
              {r.label && (
                <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[9px] font-medium text-white/90 backdrop-blur">{r.label}</span>
              )}
              <div className="absolute right-1 top-1 flex gap-0.5 rounded-md bg-black/60 p-0.5 opacity-0 backdrop-blur transition group-hover/img:opacity-100">
                <Actions url={r.url!} type="image" onExpand={() => view(r.url!, "image")} onDark toast={toast} />
              </div>
            </div>
          ))}
        </div>
      )}
      {media.filter((r) => r.type === "video").map((r, i) => (
        <div key={i} className="overflow-hidden rounded-lg border border-line bg-black">
          <MediaFrame
            src={r.url!}
            kind="video"
            deferVideo={useDeferredVideo}
            {...(box ? { box } : { max: compact ? 150 : 320 })}
            className="rounded-none border-0 bg-black"
            /*
              A generated clip is a shot to judge, not a decoration: it plays once and stops on its
              last frame. Looping these meant a 5-second render restarted forever in a grid of
              twelve, which hides the ending — the part you look at to decide whether to keep it.
            */
            videoProps={{ controls: true, playsInline: true, poster: r.cover }}
            expectRatio={want?.value ?? null}
            expectLabel={want?.label}
          />
          <div className="flex items-center justify-end gap-0.5 border-t border-line bg-panel px-1 py-0.5">
            {r.label && <span className="mr-auto rounded bg-black/60 px-1.5 py-0.5 text-[9px] font-medium text-white/90">{r.label}</span>}
            {r.local && (
              <span className="mr-auto flex items-center gap-1 px-1 font-mono text-[9px] text-sky-300" title="Generated in this browser — not hosted, so API nodes cannot use it until uploaded">
                local file
                <button className="nodrag rounded border border-line px-1 py-0.5 text-[9px] text-mute hover:text-ink" onClick={() => void uploadLocal(r)}>Upload</button>
              </span>
            )}
            {nodeId && frameTargets.length > 0 && (
              <select
                aria-label="Send last frame to a node"
                className="nodrag mr-1 max-w-[170px] cursor-pointer rounded border border-line bg-panel px-1 py-0.5 text-[9px] text-mute hover:text-ink"
                value=""
                disabled={frameBusy}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v || !nodeId) return;
                  const [kind, targetId] = v.split(":");
                  const S = useStore.getState();
                  setFrameBusy(true);
                  const run =
                    kind === "bridge"
                      ? S.createVideoBridge({ sourceId: nodeId, targetId })
                      : S.sendVideoLastFrameToNode({ sourceId: nodeId, targetId });
                  void run.finally(() => setFrameBusy(false));
                }}
              >
                <option value="">Frame → node…</option>
                <optgroup label="Send this last frame">
                  {frameTargets.map((t) => (
                    <option key={t.id} value={`frame:${t.id}`}>
                      {nodeLabel(t)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Bridge clip, then continue">
                  {frameTargets.map((t) => (
                    <option key={t.id} value={`bridge:${t.id}`}>
                      {nodeLabel(t)}
                    </option>
                  ))}
                </optgroup>
              </select>
            )}
            <Actions url={r.url!} type="video" onExpand={() => view(r.url!, "video")} toast={toast} />
          </div>
        </div>
      ))}
      {media.filter((r) => r.type === "audio").map((r, i) => (
        <div key={i} className="rounded-lg border border-line bg-field p-1.5">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] text-mute"><Music size={11} style={{ color }} /> Audio</div>
          <audio src={r.url} controls className="nodrag h-8 w-full" />
          <div className="mt-0.5 flex justify-end gap-0.5"><Actions url={r.url!} type="audio" toast={toast} /></div>
        </div>
      ))}
      {results.filter((r) => r.type === "text" && r.text).map((r, i) => (
        <pre key={i} className="nodrag nowheel max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-field p-2 font-mono text-[11px] text-ink">{r.text}</pre>
      ))}
    </div>
  );
}

function Actions({ url, type, onExpand, onDark, toast }: { url: string; type: Media; onExpand?: () => void; onDark?: boolean; toast: (m: string, k?: any) => void }) {
  return (
    <>
      {onExpand && <IconBtn className={cx("!h-6 !w-6", onDark && "text-white/80 hover:text-white")} onClick={onExpand} title="View"><Maximize2 size={12} /></IconBtn>}
      <IconBtn className="!h-6 !w-6" onClick={() => { navigator.clipboard?.writeText(url); toast("URL copied", "ok"); }} title="Copy URL"><Copy size={12} /></IconBtn>
      <IconBtn className="!h-6 !w-6" onClick={() => downloadUrl(url, type)} title="Download"><Download size={12} /></IconBtn>
      <IconBtn className="!h-6 !w-6" onClick={() => window.open(url, "_blank")} title="Open in new tab"><ExternalLink size={12} /></IconBtn>
    </>
  );
}
