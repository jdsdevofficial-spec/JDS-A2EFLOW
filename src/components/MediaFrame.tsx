import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Loader2, Play } from "lucide-react";
import { cx } from "./ui";
import { aspectMismatch, fitBox, fitInBox } from "../lib/fit";

/**
 * Fit media at its own aspect ratio instead of cropping it into a fixed box.
 *
 * When `deferVideo` is set (used on canvas cards), offscreen or unactivated videos render a
 * lightweight poster frame and only mount the real `<video>` element once visible and hovered or
 * clicked — keeping 20–60 video-node canvases smooth to pan and zoom.
 */
export const MediaFrame = memo(function MediaFrame({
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
  deferVideo = false,
  expectRatio = null,
  expectLabel,
}: {
  src: string;
  kind: "image" | "video";
  /** Longest side, in px. Ignored when `box` is given. */
  max?: number;
  box?: { w: number; h: number };
  className?: string;
  fit?: "cover" | "contain";
  overlay?: ReactNode;
  onClick?: () => void;
  title?: string;
  /** Playback is one-shot by design — there is no `loop` here to ask for. */
  videoProps?: { controls?: boolean; muted?: boolean; autoPlay?: boolean; playsInline?: boolean; poster?: string };
  /** Defer mounting `<video>` until visible + hovered/clicked to save decoder memory on big canvases. */
  deferVideo?: boolean;
  /** Asked-for aspect (from the node's params); when the rendered media drifts past tolerance, a badge says so. */
  expectRatio?: number | null;
  expectLabel?: string;
}) {
  const [ratio, setRatio] = useState<number | undefined>(undefined);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [loadState, setLoadState] = useState<"idle" | "loading" | "ready" | "error">("loading");
  const [retryKey, setRetryKey] = useState(0);
  const [inView, setInView] = useState(!deferVideo);
  const [activated, setActivated] = useState(!deferVideo);
  const hostRef = useRef<HTMLDivElement>(null);
  const mountVideo = kind === "video" && (!deferVideo || (inView && activated));

  useEffect(() => {
    if (!deferVideo || kind !== "video") return;
    const el = hostRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [deferVideo, kind]);

  useEffect(() => {
    setLoadState(kind === "video" && !mountVideo ? "idle" : "loading");
    setRatio(undefined);
    setDims(null);
  }, [src, kind, mountVideo, retryKey]);

  const budget = box ? fitInBox(ratio, box) : max ?? 260;
  const b = fitBox(ratio, budget);
  const wideControls = kind === "video" && !!videoProps?.controls && !box;
  const style = {
    width: "100%",
    maxWidth: wideControls ? "100%" : `${b.width}px`,
    maxHeight: `${b.height}px`,
    ...(ratio ? (wideControls ? { height: `${b.height}px` } : {}) : { aspectRatio: wideControls ? "16 / 9" : "1 / 1" }),
  };

  const measure = (w?: number, h?: number) => {
    if (w && h) {
      setRatio(w / h);
      setDims({ w, h });
    }
  };

  return (
    <div
      ref={hostRef}
      className={cx("relative mx-auto overflow-hidden rounded-lg border border-line bg-field", className)}
      style={style}
      onClick={onClick}
      onMouseEnter={deferVideo && kind === "video" ? () => setActivated(true) : undefined}
      title={title}
    >
      {kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- dynamic canvas media: arbitrary remote/blob URLs with runtime sizing, not LCP candidates
        <img
          key={`${src}:${retryKey}`}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          draggable={false}
          className={cx("nodrag block h-full w-full", fit === "cover" ? "object-cover" : "object-contain")}
          onLoad={(e) => { measure(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight); setLoadState("ready"); }}
          onError={() => setLoadState("error")}
        />
      ) : mountVideo ? (
        <video
          key={`${src}:${retryKey}`}
          src={src}
          preload="metadata"
          className={cx("nodrag block h-full w-full", fit === "cover" ? "object-cover" : "object-contain")}
          onLoadedMetadata={(e) => { measure(e.currentTarget.videoWidth, e.currentTarget.videoHeight); setLoadState("ready"); }}
          onError={() => setLoadState("error")}
          {...videoProps}
          loop={false}
          onEnded={(e) => {
            const v = e.currentTarget;
            v.pause();
            v.currentTime = Math.max(0, (v.duration || 0) - 0.05);
          }}
        />
      ) : (
        <button
          type="button"
          className="nodrag group/poster relative block h-full w-full bg-black text-white"
          onClick={(e) => { e.stopPropagation(); setActivated(true); }}
          aria-label="Load video player"
          title="Poster mode saves memory on large canvases — hover or click to mount player"
        >
          {videoProps?.poster ? (
            // eslint-disable-next-line @next/next/no-img-element -- lightweight poster placeholder before mounting video decoder
            <img
              src={videoProps.poster}
              alt=""
              loading="lazy"
              decoding="async"
              fetchPriority="low"
              draggable={false}
              className={cx("block h-full w-full opacity-90 transition group-hover/poster:opacity-100", fit === "cover" ? "object-cover" : "object-contain")}
              onLoad={(e) => measure(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-900 to-black text-[10px] text-white/60">
              Preview ready
            </div>
          )}
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-black/65 text-white shadow backdrop-blur transition group-hover/poster:scale-105 group-hover/poster:bg-accent">
              <Play size={14} fill="currentColor" className="ml-0.5" />
            </span>
          </span>
          <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/60 px-1.5 py-0.5 text-[9px] font-medium text-white/80 backdrop-blur">
            poster
          </span>
        </button>
      )}
      {loadState === "loading" && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 bg-black/35 text-[10px] text-white/80" aria-live="polite">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          <span>Loading preview…</span>
        </div>
      )}
      {loadState === "error" && (
        <div role="group" aria-label={`${kind} preview unavailable`} onClick={(event) => event.stopPropagation()} className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-black/80 px-3 text-center text-white">
          <AlertTriangle size={17} className="text-amber-300" aria-hidden="true" />
          <span className="text-[11px] font-medium">Couldn&apos;t load this {kind} preview.</span>
          <div className="flex items-center gap-2 text-[10px]">
            <button type="button" onClick={() => setRetryKey((key) => key + 1)} className="rounded-md border border-white/25 px-2 py-1 hover:bg-white/10">Retry</button>
            <a href={src} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-white/75">Open original</a>
          </div>
        </div>
      )}
      {loadState === "ready" && dims && (
        <span aria-label={`Media dimensions ${dims.w} by ${dims.h}`} title={`${dims.w} × ${dims.h}`} className="pointer-events-none absolute right-1 top-1 z-10 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[9px] text-white/90 backdrop-blur">
          {dims.w} × {dims.h}
        </span>
      )}
      {expectRatio != null && expectLabel && aspectMismatch(ratio, expectRatio) && dims && (
        <span
          className="pointer-events-none absolute left-1 top-1 z-10 rounded bg-amber-400/95 px-1 py-0.5 text-[9px] font-bold text-black shadow"
          title={`Rendered ${dims.w}×${dims.h} — this node asked for ${expectLabel}`}
        >
          ≠ {expectLabel}
        </span>
      )}
      {overlay}
    </div>
  );
}, (previous, next) =>
  previous.src === next.src &&
  previous.kind === next.kind &&
  previous.max === next.max &&
  previous.box?.w === next.box?.w &&
  previous.box?.h === next.box?.h &&
  previous.className === next.className &&
  previous.fit === next.fit &&
  previous.overlay === next.overlay &&
  previous.onClick === next.onClick &&
  previous.title === next.title &&
  previous.deferVideo === next.deferVideo &&
  previous.expectRatio === next.expectRatio &&
  previous.expectLabel === next.expectLabel &&
  previous.videoProps?.controls === next.videoProps?.controls &&
  previous.videoProps?.muted === next.videoProps?.muted &&
  previous.videoProps?.autoPlay === next.videoProps?.autoPlay &&
  previous.videoProps?.playsInline === next.videoProps?.playsInline &&
  previous.videoProps?.poster === next.videoProps?.poster,
);
