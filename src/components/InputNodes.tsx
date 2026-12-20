import { memo, useRef, useState } from "react";
import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";
import { AlertTriangle, AudioLines, Eye, Film, Image as ImageIcon, Link2, Loader2, Music, Plus, StickyNote, Type, Upload, X } from "lucide-react";
import type { FlowNode } from "../lib/types";
import { feedsPreview, KIND_COLORS, MEDIA_COLORS, useNodeData, useStore } from "../lib/store";
import { addFiles, addUrls, hasDroppedUrl, readDroppedUrl, type MediaItem } from "../lib/media";
import { NodeShell } from "./NodeShell";
import { ResultView, downloadUrl, useOutputs } from "./MediaView";
import { MediaFrame } from "./MediaFrame";
import { CaretSafeTextarea } from "./inputs";
import { cx, EmptyState } from "./ui";
import { TextInputPort } from "./TextInputPort";
import { EnhanceButton } from "./EnhanceButton";
import { enhancePromptNode } from "../lib/enhance";

/* ───────── Prompt ───────── */
export const PromptNode = memo(function PromptNode({ id, data, selected }: NodeProps<FlowNode>) {
  const upd = useStore((s) => s.updateData);
  // Text comes from the live store, not the `data` prop: ReactFlow's copy lags one render
  // (xyflow #5504), and a controlled textarea bound to it takes a caret jump every keystroke.
  const text = String(useNodeData(id)?.text ?? "");
  const color = data.color || KIND_COLORS.input;
  const len = text.length;
  return (
    <NodeShell id={id} selected={!!selected} color={color} icon={<Type size={15} />} title={data.title ?? ""} placeholderTitle="Prompt" sub="Text · connect to any prompt port" out="text" resize="both" minW={240} minH={160} noCollapse fillBody>
      <div className="relative flex h-full min-h-full flex-col">
        <TextInputPort nodeId={id} portId="in" label="Text" hint="Connected prompts are prepended" />
        <div className="flex min-h-0 flex-1 flex-col px-2.5 pb-1.5 pt-1">
          <CaretSafeTextarea className="a2e-field nodrag nowheel min-h-[78px] flex-1 resize-none leading-relaxed" placeholder="Write a prompt, script or style guide…" value={text} onValue={(v) => upd(id, { text: v }, `text:${id}`)} />
          <div className="mt-1 flex shrink-0 items-center justify-between gap-2">
            <EnhanceButton onClick={() => void enhancePromptNode(id)} />
            <span className="font-mono text-[10px] text-mute">{len} chars</span>
          </div>
        </div>
      </div>
    </NodeShell>
  );
});

/* ───────── Media set (image / video / audio) ───────── */
const MEDIA_META = {
  image: { icon: ImageIcon, label: "Image", accept: "image/*" },
  video: { icon: Film, label: "Video", accept: "video/*" },
  audio: { icon: AudioLines, label: "Audio", accept: "audio/*" },
} as const;

export const MediaNode = memo(function MediaNode({ id, data, selected }: NodeProps<FlowNode>) {
  const upd = useStore((s) => s.updateData);
  const media = data.media as "image" | "video" | "audio";
  const meta = MEDIA_META[media];
  const color = data.color || MEDIA_COLORS[media];
  const items: MediaItem[] = data.items ?? [];
  // A resized node carries its enforced width (written by the resizer); the thumbnail grid
  // reflows from it — wider nodes get a third column and larger cells. An unresized node
  // keeps the classic 340-wide two-column layout.
  const nodeW = useStore((s) => s.nodes.find((n) => n.id === id)?.width) ?? 340;
  const cols = media === "audio" ? 1 : nodeW >= 620 ? 3 : 2;
  const cellW = Math.max(56, Math.round((nodeW - 32 - (cols - 1) * 10) / cols));
  const [url, setUrl] = useState("");
  const [drag, setDrag] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const Icon = meta.icon;
  const remove = (iid: string) => upd(id, { items: items.filter((i) => i.id !== iid) }, `items:${id}`);
  const removeAll = () => upd(id, { items: [] }, `items:${id}`);
  const submit = () => { if (addUrls(id, url)) setUrl(""); };
  return (
    <NodeShell id={id} selected={!!selected} color={color} icon={<Icon size={15} />} title={data.title ?? ""} placeholderTitle={`${meta.label} set`} sub={`${items.length} file${items.length === 1 ? "" : "s"} · drop, upload or paste`} collapsed={!!data.collapsed} bottomRounded={!!data.collapsed} out={media} resize="both" minW={300} minH={150} maxW={900}>
      {!data.collapsed && (
        <div
          className={cx("relative space-y-2.5 rounded-b-2xl p-4 transition", drag && "bg-white/5")}
          onDragOver={(e) => {
            // Two kinds of drop: files from the desktop, and URLs dragged out of History
            // (already hosted, so nothing is uploaded — the URL goes straight in).
            if (e.dataTransfer.types.includes("Files") || hasDroppedUrl(e)) {
              e.preventDefault();
              e.stopPropagation();
              e.dataTransfer.dropEffect = "copy";
              setDrag(true);
            }
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            const files = e.dataTransfer.files;
            const dropped = readDroppedUrl(e);
            // Not ours to consume (a palette drag, anything else): let it bubble to the
            // canvas, which turns it into a new node. Only files and History URLs belong
            // inside this media set.
            if (!files.length && !dropped) return;
            e.preventDefault();
            e.stopPropagation();
            setDrag(false);
            if (files.length) { void addFiles(id, [...files]); return; }
            if (addUrls(id, dropped!.url)) {
              useStore.getState().toast(`Added ${dropped!.name ?? "file"} from history`, "ok");
            }
          }}
        >
          {drag && (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-xl border-2 border-dashed" style={{ borderColor: color }}>
              <span className="rounded-md bg-panel/90 px-2 py-1 text-[10px] font-medium text-ink">Drop to add {media}</span>
            </div>
          )}
          {items.length > 1 && (
            <div className="flex items-center justify-end">
              <button className="nodrag text-[10px] text-mute transition hover:text-red-400" onClick={removeAll} title="Remove all attached files">
                Clear all
              </button>
            </div>
          )}
          {items.length > 0 && (
            <div className={cx("grid gap-2.5", media === "audio" ? "grid-cols-1" : cols === 3 ? "grid-cols-3" : "grid-cols-2")}>
              {items.map((it, i) => (
                <div key={it.id} className="group/it relative overflow-hidden rounded-lg border border-line bg-field">
                  {/* Portrait sources were being cropped to a square / 16:9 sliver; the
                      frame now follows the media's own ratio. */}
                  {media === "image" && (it.url || it.preview) && (
                    <MediaFrame
                      src={it.url || it.preview!}
                      kind="image"
                      box={{ w: cellW, h: cellW * 2 }}
                      className="cursor-zoom-in rounded-none border-0"
                      onClick={() => it.url && useStore.getState().set({ viewer: { url: it.url, type: "image" } })}
                    />
                  )}
                  {media === "video" && (it.url || it.preview) && (
                    <MediaFrame src={it.url || it.preview!} kind="video" box={{ w: cellW, h: cellW * 2 }} className="rounded-none border-0" videoProps={{ muted: true, controls: true }} />
                  )}
                  {media === "audio" && (
                    <div className="flex items-center gap-2 p-1.5">
                      <Music size={13} style={{ color }} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[10px] text-mute">{it.name ?? "audio"}</div>
                        {it.url && <audio src={it.url} controls className="nodrag h-7 w-full" />}
                      </div>
                    </div>
                  )}
                  <span className="absolute left-1 top-1 rounded bg-black/65 px-1 font-mono text-[9px] text-white">#{i + 1}</span>
                  <button
                    className="nodrag absolute right-1 top-1 z-10 grid h-5 w-5 place-items-center rounded bg-black/65 text-white opacity-70 transition hover:bg-red-500 hover:opacity-100"
                    onClick={() => remove(it.id)}
                    title={`Remove ${it.name ?? "this file"}`}
                  >
                    <X size={11} />
                  </button>
                  {it.status === "uploading" && <div className="absolute inset-0 grid place-items-center bg-black/55"><Loader2 size={16} className="animate-spin text-white" /></div>}
                  {it.status === "error" && <div className="absolute inset-0 grid place-items-center bg-red-950/80 p-1 text-center text-[9px] text-red-200" title={it.error}><AlertTriangle size={13} /></div>}
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Link2 size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-mute" />
              <input className="a2e-field nodrag !pl-7" placeholder="Paste URL(s) and press Enter" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} onPaste={(e) => { const t = e.clipboardData.getData("text"); if (/\s/.test(t.trim())) { e.preventDefault(); addUrls(id, t); } }} />
            </div>
            <button className="nodrag grid h-8 w-8 place-items-center rounded-lg border border-line bg-field text-mute hover:text-ink" onClick={submit} title="Add URL"><Plus size={14} /></button>
            <button className="nodrag grid h-8 w-8 place-items-center rounded-lg text-white" style={{ background: color }} onClick={() => file.current?.click()} title="Upload files through your selected API token"><Upload size={14} /></button>
            <input ref={file} type="file" hidden multiple accept={meta.accept} onChange={(e) => { if (e.target.files?.length) void addFiles(id, [...e.target.files]); e.target.value = ""; }} />
          </div>
          {items.length === 0 && <div className="rounded-lg border border-dashed border-line py-6 text-center text-xs text-mute">Drop {media} files here</div>}
        </div>
      )}
    </NodeShell>
  );
});

/* ───────── Note ───────── */
export const NoteNode = memo(function NoteNode({ id, data, selected }: NodeProps<FlowNode>) {
  const upd = useStore((s) => s.updateData);
  const color: string = data.color || "#fbbf24";
  return (
    <div className="flex h-full w-full flex-col rounded-xl border shadow-lg backdrop-blur-sm" style={{ background: `${color}26`, borderColor: selected ? color : `${color}77`, minHeight: 90 }}>
      <NodeResizerProxy id={id} selected={!!selected} color={color} />
      <div className="flex items-center gap-1.5 px-2.5 pt-2 text-[10px] font-bold uppercase tracking-wider" style={{ color }}>
        <StickyNote size={11} /> Note
      </div>
      <CaretSafeTextarea className="nodrag nowheel h-full min-h-[50px] w-full flex-1 resize-none bg-transparent px-2.5 pb-2 pt-1 text-[12px] leading-relaxed text-ink outline-none placeholder:text-mute" placeholder="Write a note…" value={String(useNodeData(id)?.text ?? "")} onValue={(v) => upd(id, { text: v }, `text:${id}`)} />
    </div>
  );
});

function NodeResizerProxy({ selected, color }: { id: string; selected: boolean; color: string }) {
  return <NodeResizer isVisible={selected} minWidth={150} minHeight={90} lineStyle={{ borderColor: color }} handleStyle={{ background: color, width: 9, height: 9, borderRadius: 3 }} />;
}

/* ───────── Frame ───────── */
export const FrameNode = memo(function FrameNode({ id, data, selected }: NodeProps<FlowNode>) {
  const upd = useStore((s) => s.updateData);
  const color: string = data.color || "#64748b";
  return (
    <div className="h-full w-full rounded-2xl border-2 border-dashed" style={{ background: `${color}14`, borderColor: selected ? color : `${color}66` }}>
      <NodeResizerProxy id={id} selected={!!selected} color={color} />
      <input className="nodrag w-full bg-transparent px-4 pt-3 text-sm font-semibold outline-none" style={{ color }} value={data.title ?? ""} placeholder="Group name" onChange={(e) => upd(id, { title: e.target.value }, `title:${id}`)} />
    </div>
  );
});

/* ───────── Preview ───────── */
export const PreviewNode = memo(function PreviewNode({ id, data, selected }: NodeProps<FlowNode>) {
  const results = useOutputs(id);
  // When this Preview feeds another Preview, the last one in the chain is the only display.
  const toPreview = useStore((s) => feedsPreview(s.nodes, s.edges, id));
  // Enforced size after a resize drives how big results render: they contain inside the
  // node's inner box, so dragging the corner grows the preview instead of resizing a frame
  // around fixed media. An unresized node keeps the classic fixed caps.
  const nodeW = useStore((s) => s.nodes.find((n) => n.id === id)?.width);
  const nodeH = useStore((s) => s.nodes.find((n) => n.id === id)?.height);
  const box = nodeW ? { w: Math.round(nodeW - 26), h: Math.max(120, Math.round((nodeH ?? 10_000) - 78)) } : undefined;
  const color = data.color || "#22d3ee";
  const media = results.filter((r) => r.url);
  return (
    <NodeShell id={id} selected={!!selected} color={color} icon={<Eye size={15} />} title={data.title ?? ""} placeholderTitle="Preview" sub="Collects results · pass-through" collapsed={!!data.collapsed} out="video" resize="both" minW={260} minH={170}>
      <div className="relative">
        <div className={cx("relative flex items-center gap-2 px-2.5", data.collapsed ? "rounded-b-2xl py-1.5" : "py-1")}>
          <Handle
            type="target"
            id="in"
            position={Position.Left}
            className="a2e-handle"
            style={{ background: "#22d3ee" }}
            title="Drag to connect · double-click to list compatible nodes"
          />
          <span className="text-[11px] font-medium">Results in</span>
          <span className="flex-1" />
          {!toPreview && media.length > 1 && (
            <button className="nodrag text-[10px] text-mute hover:text-ink" onClick={() => media.forEach((m) => downloadUrl(m.url!, m.type))}>Download all</button>
          )}
        </div>
        {!data.collapsed && (
          <div className="px-2.5 pb-2">
            {toPreview ? (
              <EmptyState title="Output shown in the connected Preview" description="This is the last Preview in the chain, so results appear there instead." className="rounded-lg py-5" />
            ) : results.length ? (
              <ResultView nodeId={id} results={results} color={color} box={box} />
            ) : (
              <EmptyState title="Nothing to preview yet" description="Connect a model output here to see generated media." className="rounded-lg py-5" />
            )}
          </div>
        )}
      </div>
    </NodeShell>
  );
});
