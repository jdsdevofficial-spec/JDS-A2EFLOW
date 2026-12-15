"use client";

import Image from "next/image";
import { useState } from "react";

/**
 * Hero visual-proof slot. Prefers the real looping product clip
 * (public/showcase/canvas-hero.mp4), falls back to the still
 * (public/showcase/canvas-hero.png). What to show is decided at build time
 * (see src/lib/heroShot.ts) and passed in — when neither file ships, the page
 * renders no block at all, so the landing can never show an empty box again.
 * The onError chain stays as a runtime safety net.
 */
export function HeroShot({ initial }: { initial: "video" | "image" }) {
  const [stage, setStage] = useState<"video" | "image" | "none">(initial);
  if (stage === "none") return null;
  return (
    <figure className="w-full">
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-line">
        {stage === "video" ? (
          <video
            src="/showcase/canvas-hero.mp4"
            className="h-full w-full object-cover"
            autoPlay
            muted
            loop
            playsInline
            onError={() => setStage("image")}
          />
        ) : (
          <Image
            src="/showcase/canvas-hero.png"
            alt="The A2E Flow canvas: nodes wired together, a cost estimate shown before the run, and results landing in the downloads shelf"
            fill
            className="object-cover"
            onError={() => setStage("none")}
          />
        )}
      </div>
      <figcaption className="mt-2 text-center text-[11px] text-mute">
        The real canvas — cost panel, node library and results shelf.
      </figcaption>
    </figure>
  );
}
