import { useState, type ReactNode } from "react";
import { cx } from "./ui";
import { fitBox, fitInBox } from "../lib/fit";

/**
 * Fit media at its own aspect ratio instead of cropping it into a fixed box.
 *
 * A 9:16 clip in a `w-full` container with a max height is a 1080px-tall element in a 340px
 * node: it either overflows the node or gets cropped to a sliver (and `object-cover` in a
 * square box cuts the middle out of a portrait image). Here the real ratio is measured from
 * the media itself, the width is derived from the available height, and the box never
 * exceeds `max` on either side — so portrait content sits centred at its true shape and
 * wide content still fills the width.
 */
export function MediaFrame({
  src,
  kind,
  max,
  box,
  className,
  fit = "contain",
  overlay,
  onClick,
  title,
  videoProps,
}: {
  src: string;
  kind: "image" | "video";
  /** Longest side, in px. Ignored when `box` is given. */
  max?: number;
  /**
   * Fit inside this box instead of a fixed cap — used by resized nodes so the media grows
   * with the node (contain-fit: nothing is cropped, nothing overflows the box).
   */
  box?: { w: number; h: number };
  className?: string;
  /** "cover" only for thumbnails where cropping is intended; body media uses "contain". */
  fit?: "cover" | "contain";
  overlay?: ReactNode;
  onClick?: () => void;
  title?: string;
  /** Playback is one-shot by design — there is no `loop` here to ask for. */
  videoProps?: { controls?: boolean; muted?: boolean; autoPlay?: boolean; playsInline?: boolean; poster?: string };
}) {
  const [ratio, setRatio] = useState<number | undefined>(undefined);

  // Tailwind cannot compute this at build time. Until the first frame decodes, a square
  // placeholder keeps the layout from jumping.
  const budget = box ? fitInBox(ratio, box) : max ?? 260;
  const b = fitBox(ratio, budget);
  // Portrait clips with native browser controls become unusable around ~140px wide; let unboxed
  // controlled video players span the card width while keeping their height capped to `b.height`.
  const wideControls = kind === "video" && !!videoProps?.controls && !box;
  const style = {
    width: "100%",
    maxWidth: wideControls ? "100%" : `${b.width}px`,
    maxHeight: `${b.height}px`,
    ...(ratio ? (wideControls ? { height: `${b.height}px` } : {}) : { aspectRatio: wideControls ? "16 / 9" : "1 / 1" }),
  };

  const measure = (w?: number, h?: number) => {
    if (w && h) setRatio(w / h);
  };

  return (
    <div
      className={cx("relative mx-auto overflow-hidden rounded-lg border border-line bg-field", className)}
      style={style}
      onClick={onClick}
      title={title}
    >
      {kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- dynamic canvas media: arbitrary remote/blob URLs with runtime sizing, not LCP candidates
        <img
          src={src}
          alt=""
          loading="lazy"
          draggable={false}
          className={cx("nodrag block h-full w-full", fit === "cover" ? "object-cover" : "object-contain")}
          onLoad={(e) => measure(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
        />
      ) : (
        <video
          src={src}
          preload="metadata"
          className={cx("nodrag block h-full w-full", fit === "cover" ? "object-cover" : "object-contain")}
          onLoadedMetadata={(e) => measure(e.currentTarget.videoWidth, e.currentTarget.videoHeight)}
          /*
            Never loop, whatever a caller asks for.

            The loop was on the generated results, so every clip restarted the moment it ended and a
            grid of them never settled — the last frame is the part you judge a shot by, and it was
            the one frame you could not see. A `loop` prop left in a caller would quietly bring that
            back, so it is overridden here rather than trusted.
          */
          {...videoProps}
          loop={false}
          onEnded={(e) => {
            // Stop on the last frame, with the play button back: the clip is finished, not paused.
            const v = e.currentTarget;
            v.pause();
            v.currentTime = Math.max(0, (v.duration || 0) - 0.05);
          }}
        />
      )}
      {overlay}
    </div>
  );
}
