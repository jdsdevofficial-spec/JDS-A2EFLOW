"use client";
import { useState } from "react";
import { Film, Layers, Loader2, Plus, Sparkles, Timer } from "lucide-react";
import { useStore } from "../lib/store";
import { useAddNode } from "./Canvas";
import { Btn, Modal } from "./ui";

/**
 * The HappyWan showcase — the "new model just dropped" modal.
 *
 * The video is the owner's own 15-second 1080P output from the exact model
 * (public/showcase/happywan-output.mp4, docs/SHOWCASE-MEDIA.md). It can also
 * be overridden via NEXT_PUBLIC_HAPPYWAN_SHOWCASE_URL to serve a smaller CDN/Blob
 * copy. Mounts immediately with preload="metadata" and a loading indicator (no
 * blocking HEAD round-trip), hiding gracefully on error if the file is missing.
 */
export const HAPPYWAN_SHOWCASE_FILE = "happywan-output.mp4";
export const HAPPYWAN_SHOWCASE_URL =
  process.env.NEXT_PUBLIC_HAPPYWAN_SHOWCASE_URL || `/showcase/${HAPPYWAN_SHOWCASE_FILE}`;

const FACTS: { icon: typeof Sparkles; title: string; sub: string }[] = [
  { icon: Sparkles, title: "Five modes", sub: "Text · Image (first & last frame) · Reference · Edit · Extend" },
  { icon: Timer, title: "2–45 seconds", sub: "Long clips with native audio, 24 fps" },
  { icon: Film, title: "480P · 720P · 1080P", sub: "Adaptive and fixed aspect ratios" },
  { icon: Layers, title: "Up to 70 references", sub: "50 images · 10 videos · 10 audio" },
];

export function HappyWanShowcase({ mediaUrl }: { mediaUrl?: string | null }) {
  const addNode = useAddNode();
  const close = () => useStore.getState().set({ modal: null });
  // null forces hidden (tests); undefined/string mounts immediately with graceful onError fallback.
  const [present, setPresent] = useState<boolean>(mediaUrl !== null);
  const [loading, setLoading] = useState<boolean>(true);
  const src = mediaUrl ?? HAPPYWAN_SHOWCASE_URL;

  return (
    <Modal title="HappyWan just dropped" width={640} onClose={close}>
      <div className="space-y-4">
        {present && (
          <figure className="overflow-hidden rounded-xl border border-line bg-black">
            <div className="relative aspect-video w-full bg-black">
              {loading && (
                <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/75 text-white/80">
                  <Loader2 size={22} className="animate-spin text-accent" />
                  <span className="text-[11px] font-medium">Loading HappyWan clip…</span>
                </div>
              )}
              {/* eslint-disable-next-line jsx-a11y/media-has-caption -- the real clip has no captions track */}
              <video
                className="h-full w-full bg-black object-cover"
                src={src}
                preload="metadata"
                autoPlay
                muted
                loop
                playsInline
                controls
                onLoadedData={() => setLoading(false)}
                onCanPlay={() => setLoading(false)}
                onPlaying={() => setLoading(false)}
                onWaiting={() => setLoading(true)}
                onError={() => setPresent(false)}
              />
            </div>
            <figcaption className="flex items-center justify-between gap-2 border-t border-line bg-panel2/60 px-3 py-2">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink/80">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Actual HappyWan model output
              </span>
              <span className="text-[10px] text-mute">HappyWan · 15 seconds · 1080P</span>
            </figcaption>
          </figure>
        )}

        <p className="text-[12px] leading-relaxed text-ink/90">
          Alibaba&rsquo;s HappyWan is live in the library — text to video, image to video,
          reference-driven clips, video editing and video extension, up to 45 seconds with
          native audio. Drop the <span className="font-semibold text-ink">HappyWan</span> node
          on the canvas and run it like any other model.
        </p>

        <div className="grid grid-cols-2 gap-2">
          {FACTS.map((f) => (
            <div key={f.title} className="flex items-start gap-2 rounded-lg border border-line bg-panel2/50 px-2.5 py-2">
              <f.icon size={13} className="mt-0.5 shrink-0 text-accent" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-ink">{f.title}</div>
                <div className="text-[10px] leading-snug text-mute">{f.sub}</div>
              </div>
            </div>
          ))}
        </div>

        <p className="text-[10px] leading-relaxed text-mute">
          Check the node&rsquo;s live USD estimate before running. Some reference, edit and
          extension modes stay unpriced when the catalog cannot match all billed inputs.
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Btn onClick={close}>Close</Btn>
          <Btn
            variant="primary"
            onClick={() => {
              close();
              addNode({ type: "model", modelId: "happy-wan" });
              useStore.getState().toast("HappyWan added to the canvas", "ok");
            }}
          >
            <Plus size={13} /> Add HappyWan to canvas
          </Btn>
        </div>
      </div>
    </Modal>
  );
}
