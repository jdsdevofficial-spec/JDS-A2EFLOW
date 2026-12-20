"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Film, Loader2, Plus } from "lucide-react";
import { MODEL_SHOWCASES, showcaseForFamily } from "@/lib/modelShowcases";
import { useStore } from "@/lib/store";
import { useAddNode } from "./Canvas";
import { Btn, Modal } from "./ui";

export function ModelShowcaseModal({ family }: { family: string | null }) {
  const addNode = useAddNode();
  const [activeFamily, setActiveFamily] = useState(family);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const clip = activeFamily ? showcaseForFamily(activeFamily) : null;

  useEffect(() => { setActiveFamily(family); }, [family]);
  useEffect(() => { setLoading(true); setFailed(false); }, [clip?.file]);

  const close = () => useStore.getState().set({ modal: null, showcaseFamily: null });
  if (!clip) return null;

  return (
    <Modal title={`${clip.title} showcase`} width={680} onClose={close}>
      <div className="space-y-4 p-3 sm:p-4">
        <div role="tablist" aria-label="Choose a model showcase" className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-line bg-panel2/50 p-1">
          {MODEL_SHOWCASES.map((item) => <button key={item.family} type="button" role="tab" aria-selected={activeFamily === item.family} onClick={() => setActiveFamily(item.family)} className={`shrink-0 rounded-md px-3 py-2 text-[10px] font-semibold transition ${activeFamily === item.family ? "bg-accent text-accent-ink" : "text-mute hover:bg-panel2 hover:text-ink"}`}>{item.family}</button>)}
        </div>
        <figure className="overflow-hidden rounded-xl border border-line bg-black">
          <div className="relative aspect-video w-full bg-black">
            {!failed && loading && <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/75 text-white/80"><Loader2 size={22} className="animate-spin text-accent" /><span className="text-[11px] font-medium">Loading showcase clip…</span></div>}
            {failed ? <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center text-mute"><Film size={22} /><span className="text-[11px] font-medium">Showcase clip unavailable</span><span className="text-[9px]">{clip.title}</span></div> : <video className="h-full w-full bg-black object-contain" src={clip.file} preload="metadata" controls muted playsInline onLoadedData={() => setLoading(false)} onCanPlay={() => setLoading(false)} onError={() => { setLoading(false); setFailed(true); }} aria-label={`${clip.title} showcase video`} />}
          </div>
          <figcaption className="flex items-center justify-between gap-2 border-t border-line bg-panel2/60 px-3 py-2"><span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink/80"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />Featured model showcase</span><span className="text-[10px] text-mute">{clip.title}</span></figcaption>
        </figure>
        <p className="text-[11px] leading-relaxed text-mute">Explore a featured {clip.title} output. Check the model’s current USD estimate before running.</p>
        <div className="flex items-center justify-end gap-2 pt-1">
          <Btn onClick={close}>Close</Btn>
          {clip.modelId ? <Btn variant="primary" onClick={() => { close(); addNode({ type: "model", modelId: clip.modelId! }); useStore.getState().toast(`${clip.title} added to the canvas`, "ok"); }}><Plus size={13} /> Add {clip.title}</Btn> : <Link href="/models" onClick={close} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-semibold text-white transition hover:opacity-90">Browse available models</Link>}
        </div>
      </div>
    </Modal>
  );
}
