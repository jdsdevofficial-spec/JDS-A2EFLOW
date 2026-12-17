import { useMemo } from "react";
import { Copy, Download, ExternalLink, Maximize2, Music } from "lucide-react";
import type { Media, Result } from "../lib/types";
import { useStore } from "../lib/store";
import { outputsOf } from "../lib/engine";
import { uploadFile } from "../lib/api";
import { IconBtn, cx } from "./ui";
import { MediaFrame } from "./MediaFrame";

export function useOutputs(id: string): Result[] {
  const key = useStore((_s) => JSON.stringify(outputsOf(id)));
  return useMemo(() => JSON.parse(key) as Result[], [key]);
}

export async function downloadUrl(url: string, type: Media, filename?: string) {
  const ext = type === "video" ? "mp4" : type === "audio" ? "mp3" : "png";
  const name = filename || `a2e-${type}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "")}.${(url.split("?")[0].split(".").pop() || ext).slice(0, 4)}`;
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

export function ResultView({ results, color, compact, box, deferVideo }: { results: Result[]; color: string; compact?: boolean; box?: { w: number; h: number }; deferVideo?: boolean }) {
  const deferSetting = useStore((s) => s.settings.deferCanvasVideo ?? true);
  const useDeferredVideo = deferVideo ?? deferSetting;
  const view = (url: string, type: Media) => useStore.getState().set({ viewer: { url, type } });
  const toast = useStore((s) => s.toast);
  const uploadLocal = async (r: Result) => {
    if (!r.url) return;
    const S = useStore.getState();
    if (!S.apiKeySet) { S.set({ modal: "key" }); return; }
    S.toast("Uploading local file through Cheap.dev…", "info");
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
          />
          <div className="flex items-center justify-end gap-0.5 border-t border-line bg-panel px-1 py-0.5">
            {r.label && <span className="mr-auto rounded bg-black/60 px-1.5 py-0.5 text-[9px] font-medium text-white/90">{r.label}</span>}
            {r.local && (
              <span className="mr-auto flex items-center gap-1 px-1 font-mono text-[9px] text-sky-300" title="Generated in this browser — not hosted, so API nodes cannot use it until uploaded">
                local file
                <button className="nodrag rounded border border-line px-1 py-0.5 text-[9px] text-mute hover:text-ink" onClick={() => void uploadLocal(r)}>Upload</button>
              </span>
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
