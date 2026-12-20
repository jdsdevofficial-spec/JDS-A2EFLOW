import { memo, useRef, useState } from "react";
import { Fingerprint, ImagePlus, Link2, Sparkles, Upload, X } from "lucide-react";
import type { NodeProps } from "@xyflow/react";
import type { FlowNode } from "../lib/types";
import type { MediaItem } from "../lib/media";
import { addFiles, addUrls } from "../lib/media";
import { useNodeData, useStore } from "../lib/store";
import { NodeShell } from "./NodeShell";
import { MediaFrame } from "./MediaFrame";
import { CaretSafeTextarea } from "./inputs";

/** A reusable, workflow-local identity profile; it forwards text and reference images, not a native provider Soul ID. */
export const CharacterNode = memo(function CharacterNode({ id, selected }: NodeProps<FlowNode>) {
  const updateData = useStore((s) => s.updateData);
  const data = useNodeData(id) ?? {};
  const items: MediaItem[] = data.items ?? [];
  const [url, setUrl] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const title = String(data.title ?? "");
  const description = String(data.description ?? "");
  const collapsed = !!data.collapsed;
  const submitUrl = () => {
    if (addUrls(id, url)) setUrl("");
  };

  return (
    <NodeShell
      id={id}
      selected={!!selected}
      color="#f472b6"
      icon={<Fingerprint size={15} />}
      title={title}
      placeholderTitle="Character profile"
      sub={`${items.filter((item) => item.url).length} reference image${items.filter((item) => item.url).length === 1 ? "" : "s"} · reusable in this workflow`}
      collapsed={collapsed}
      bottomRounded={collapsed}
      out="image"
      resize="both"
      fillBody
      minW={300}
      minH={260}
      maxW={700}
    >
      {!collapsed && (
      <div className="flex h-full min-h-full flex-col gap-3 rounded-b-2xl p-3">
        <label className="block shrink-0 text-[10px] font-medium uppercase tracking-wide text-mute" htmlFor={`${id}-description`}>
          Identity description
        </label>
        <CaretSafeTextarea
          id={`${id}-description`}
          className="a2e-field nodrag nowheel min-h-[66px] flex-1 resize-none leading-relaxed"
          placeholder="Describe identifying features to keep consistent: hair, face, clothing, age, and so on."
          value={description}
          onValue={(value) => updateData(id, { description: value }, `character-description:${id}`)}
        />

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[10px] font-medium uppercase tracking-wide text-mute">Reference images</span>
            <span className="text-[10px] text-mute">Connect to a model&apos;s image/reference input</span>
          </div>
          {items.length > 0 && (
            <div className="mb-2 grid grid-cols-3 gap-2">
              {items.map((item, index) => (
                <div key={item.id} className="group relative overflow-hidden rounded-lg border border-line bg-field">
                  {(item.url || item.preview) && (
                    <MediaFrame
                      src={item.url || item.preview!}
                      kind="image"
                      box={{ w: 92, h: 116 }}
                      className="cursor-zoom-in rounded-none border-0"
                      onClick={() => item.url && useStore.getState().set({ viewer: { url: item.url, type: "image" } })}
                    />
                  )}
                  <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1 font-mono text-[9px] text-white">#{index + 1}</span>
                  <button
                    type="button"
                    className="nodrag absolute right-1 top-1 grid h-5 w-5 place-items-center rounded bg-black/70 text-white opacity-80 transition hover:bg-red-500"
                    onClick={() => updateData(id, { items: items.filter((entry) => entry.id !== item.id) }, `character-items:${id}`)}
                    title={`Remove ${item.name ?? "reference image"}`}
                    aria-label={`Remove reference image ${index + 1}`}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Link2 size={12} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-mute" />
              <input
                className="a2e-field nodrag !pl-7"
                placeholder="Paste an image URL"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submitUrl(); } }}
                aria-label="Character reference image URL"
              />
            </div>
            <button type="button" className="nodrag grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-field text-mute hover:text-ink" onClick={submitUrl} title="Add image URL" aria-label="Add image URL"><ImagePlus size={14} /></button>
            <button type="button" className="nodrag grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-pink-500 text-white hover:bg-pink-400" onClick={() => file.current?.click()} title="Upload reference images" aria-label="Upload reference images"><Upload size={14} /></button>
            <button
              type="button"
              className="nodrag grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line bg-field text-mute hover:text-ink"
              onClick={() => useStore.getState().createCharacterPortraits(id)}
              title="Generate a portrait from this profile — the result lands back here as a reference image"
              aria-label="Generate character portrait"
            ><Sparkles size={14} /></button>
            <input ref={file} type="file" hidden multiple accept="image/*" onChange={(event) => { if (event.target.files?.length) void addFiles(id, [...event.target.files]); event.target.value = ""; }} />
          </div>
          {items.length === 0 && <div className="mt-2 rounded-lg border border-dashed border-line py-3 text-center text-[10px] text-mute">Add one or more images for visual references</div>}
        </div>

        <p className="rounded-lg border border-line bg-field/70 p-2 text-[10px] leading-relaxed text-mute">
          To keep the description and scene prompt together, connect this profile to a Prompt node, type the scene there, then connect that Prompt node to the model. Also connect this profile to a compatible image/reference input. This forwards text and images; it is not a native trained Soul ID. Real runs are billed by your selected API provider.
        </p>
      </div>
      )}
    </NodeShell>
  );
});
