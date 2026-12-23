"use client";

import { useEffect, useRef } from "react";
import { MODEL_SHOWCASES } from "@/lib/modelShowcases";

/**
 * The showcase lives behind the entire page now: a 3D plane of scrolling
 * columns — model rows and result cards from the same registry data as the
 * app — drifting at different depths. Fixed layer, continuous rAF motion,
 * slight mouse parallax. Decorative and pointer-transparent; the dark scrim
 * keeps the content above readable.
 */

export type ShowcaseModel = {
  id?: string;
  name: string;
  kind: string;
  badge?: string | null;
  desc?: string | null;
  color?: string;
  showcaseTag?: string;
};

const KIND_COLOR: Record<string, string> = {
  video: "#8b5cf6",
  image: "#22c55e",
  audio: "#f43f5e",
  tool: "#eab308",
};

const INPUTS: { name: string; color: string }[] = [
  { name: "Prompt", color: "#60a5fa" },
  { name: "Image set", color: "#22c55e" },
  { name: "Video set", color: "#8b5cf6" },
  { name: "Audio set", color: "#f43f5e" },
  { name: "Prompt Parser", color: "#22d3ee" },
  { name: "Preview", color: "#22d3ee" },
  { name: "Note", color: "#fbbf24" },
  { name: "Group frame", color: "#64748b" },
];

const RESULTS: { img: string; name: string; model: string }[] = [
  { img: "/showcase/sample-1.jpg", name: "dragon-sunset.jpg", model: "sample output · illustrative" },
  { img: "/showcase/sample-2.jpg", name: "valley-waterfall.jpg", model: "sample output · illustrative" },
  { img: "/showcase/sample-3.jpg", name: "product-headphone.jpg", model: "sample output · illustrative" },
  { img: "/showcase/sample-4.jpg", name: "portrait-golden-hour.jpg", model: "sample output · illustrative" },
];

const SHOWCASE_CSS = `
@keyframes a2e-drift-a {
  0%   { transform: translate3d(-6%, -4%, 0) scale(1); }
  50%  { transform: translate3d(8%, 6%, 0) scale(1.15); }
  100% { transform: translate3d(-6%, -4%, 0) scale(1); }
}
@keyframes a2e-drift-b {
  0%   { transform: translate3d(4%, 8%, 0) scale(1.1); }
  50%  { transform: translate3d(-10%, -6%, 0) scale(0.95); }
  100% { transform: translate3d(4%, 8%, 0) scale(1.1); }
}
.a2e-aurora-a {
  position: absolute; border-radius: 9999px; filter: blur(90px);
  animation: a2e-drift-a 14s ease-in-out infinite;
}
.a2e-aurora-b {
  position: absolute; border-radius: 9999px; filter: blur(90px);
  animation: a2e-drift-b 18s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce), (max-width: 767px) {
  .a2e-aurora-a, .a2e-aurora-b { animation: none; }
}
`;

/** Decorative drifting glow behind the hero (over the 3D layer). */
export function Aurora() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="a2e-aurora-a"
        style={{
          left: "2%",
          top: "-24%",
          width: 560,
          height: 560,
          background: "radial-gradient(circle, rgba(139,92,246,0.42), transparent 65%)",
        }}
      />
      <div
        className="a2e-aurora-b"
        style={{
          right: "-4%",
          top: "-6%",
          width: 480,
          height: 480,
          background: "radial-gradient(circle, rgba(34,211,238,0.26), transparent 65%)",
        }}
      />
      <div
        className="a2e-aurora-a"
        style={{
          left: "34%",
          top: "26%",
          width: 420,
          height: 420,
          background: "radial-gradient(circle, rgba(236,72,153,0.22), transparent 65%)",
          animationDuration: "20s",
        }}
      />
    </div>
  );
}

function ModelRow({ m }: { m: ShowcaseModel }) {
  const c = m.color ?? KIND_COLOR[m.kind] ?? "#60a5fa";
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-line/80 bg-panel/80 px-2.5 py-2">
      <span
        className="h-7 w-7 shrink-0 rounded-lg"
        style={{ background: `${c}22`, border: `1px solid ${c}44` }}
      />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-[12px] font-medium text-ink">{m.name}</span>
          {m.badge ? (
            <span className="shrink-0 rounded-full bg-field px-1.5 py-px text-[8px] text-mute">{m.badge}</span>
          ) : null}
          {m.showcaseTag ? (
            <span className="shrink-0 rounded-full border border-amber-400/40 bg-amber-400/10 px-1.5 py-px text-[8px] text-amber-200">SHOWCASE</span>
          ) : null}
        </div>
        {m.desc ? <div className="truncate text-[10px] text-mute">{m.desc}</div> : m.showcaseTag ? <div className="truncate text-[10px] text-mute">{m.showcaseTag} · featured output</div> : null}
      </div>
    </div>
  );
}

function ResultCard({ r }: { r: (typeof RESULTS)[number] }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-line/80 bg-panel/80 p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={r.img} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
      <div className="min-w-0">
        <div className="truncate text-[11px] font-medium text-ink">{r.name}</div>
        <div className="truncate text-[9px] text-mute">{r.model}</div>
      </div>
    </div>
  );
}

/** One seamless column: content twice, rAF translate, wrap at half height. */
function Column3D({
  children,
  pxPerSecond,
  depth,
  hideOnMobile,
}: {
  children: React.ReactNode;
  pxPerSecond: number;
  depth: number;
  hideOnMobile?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    // Keep the reel still on small screens and whenever the visitor requests
    // reduced motion; the static rows remain visible and readable.
    const reduced = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    const compact = typeof matchMedia === "function" ? matchMedia("(max-width: 767px)") : null;
    // Measure on resize, never inside the animation frame, to avoid forced layout.
    let half = el.scrollHeight / 2;
    const ro = new ResizeObserver(() => { half = el.scrollHeight / 2; });
    ro.observe(el);
    let offset = 0;
    let last = 0;
    let raf = 0;
    let running = false;
    const stop = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      running = false;
    };
    const tick = (time: number) => {
      if (!running || document.hidden) { stop(); return; }
      const dt = Math.min(time - last, 64);
      last = time;
      if (half > 0) {
        offset = (offset + (pxPerSecond * dt) / 1000) % half;
        el.style.transform = `translate3d(0, ${-offset}px, 0)`;
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (running || document.hidden || reduced?.matches || compact?.matches) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const refreshMotion = () => { stop(); start(); };
    const onVisibility = () => { if (document.hidden) stop(); else start(); };
    start();
    document.addEventListener("visibilitychange", onVisibility);
    reduced?.addEventListener("change", refreshMotion);
    compact?.addEventListener("change", refreshMotion);
    return () => {
      stop();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reduced?.removeEventListener("change", refreshMotion);
      compact?.removeEventListener("change", refreshMotion);
    };
  }, [pxPerSecond]);

  return (
    <div
      className={`h-full overflow-hidden ${hideOnMobile ? "hidden md:block" : ""}`}
      style={{ transform: `translateZ(${depth}px)` }}
    >
      <div ref={track} className="flex flex-col gap-3 px-2 will-change-transform">
        {children}
        {children}
      </div>
    </div>
  );
}

export default function Showcase3D({ models }: { models: ShowcaseModel[] }) {
  const plane = useRef<HTMLDivElement>(null);

  // Mouse parallax: the plane leans toward the cursor a few degrees.
  useEffect(() => {
    const el = plane.current;
    if (!el) return;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce), (max-width: 767px)").matches) return;
    const onMove = (e: MouseEvent) => {
      const mx = (e.clientX / window.innerWidth - 0.5) * 2; // -1..1
      const my = (e.clientY / window.innerHeight - 0.5) * 2;
      el.style.transform = `rotateX(${11 - my * 3}deg) rotateY(${-17 + mx * 4}deg) scale(1.12)`;
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, []);

  // Mark the model rows that have a real bundled video and include the Seedance
  // showcase as its own row (its 2.6 clip is newer than the registry IDs here).
  // The crawler stays lightweight: clips play only in the dashboard and modal.
  const showcaseByModelId = new Map<string, (typeof MODEL_SHOWCASES)[number]>(
    MODEL_SHOWCASES.filter((clip) => clip.modelId).map((clip) => [clip.modelId!, clip]),
  );
  const featuredModels = models.map((model) => {
    const clip = model.id ? showcaseByModelId.get(model.id) : undefined;
    return clip ? { ...model, showcaseTag: clip.tag.toLowerCase() } : model;
  });
  const standaloneShowcases: ShowcaseModel[] = MODEL_SHOWCASES
    .filter((clip) => !clip.modelId)
    .map((clip) => ({ id: undefined, name: clip.title, kind: "video", showcaseTag: clip.tag.toLowerCase(), color: "#fbbf24" }));
  const half = Math.ceil(featuredModels.length / 2);
  const colA: ShowcaseModel[] = [
    ...INPUTS.map((i) => ({ name: i.name, kind: "tool", color: i.color })),
    ...featuredModels.slice(0, half),
  ];
  const colB = [...RESULTS, ...RESULTS];
  const colC = [...standaloneShowcases, ...featuredModels.slice(half)];
  const colD = [...RESULTS].reverse();

  return (
    <>
      <style>{SHOWCASE_CSS}</style>
      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {/* the 3D stage */}
        <div className="absolute inset-0" style={{ perspective: "1400px", perspectiveOrigin: "50% 35%" }}>
          <div
            ref={plane}
            className="absolute -inset-x-[8%] -inset-y-[10%] grid grid-cols-2 gap-5 md:grid-cols-4"
            style={{
              transform: "rotateX(11deg) rotateY(-17deg) scale(1.12)",
              transformStyle: "preserve-3d",
              transition: "transform 0.5s ease-out",
            }}
          >
            <Column3D pxPerSecond={22} depth={-60}>
              {colA.map((m, i) => <ModelRow key={`a${i}`} m={m} />)}
            </Column3D>
            <Column3D pxPerSecond={36} depth={20} hideOnMobile>
              {colB.map((r, i) => <ResultCard key={`b${i}`} r={r} />)}
            </Column3D>
            <Column3D pxPerSecond={28} depth={-30}>
              {colC.map((m, i) => <ModelRow key={`c${i}`} m={m} />)}
            </Column3D>
            <Column3D pxPerSecond={44} depth={50} hideOnMobile>
              {colD.map((r, i) => <ResultCard key={`d${i}`} r={r} />)}
            </Column3D>
          </div>
        </div>
        {/* readability scrim: darkens the reel so content above is crisp */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 90% 75% at 50% 40%, color-mix(in srgb, var(--c-bg) 42%, transparent), color-mix(in srgb, var(--c-bg) 86%, transparent) 75%)",
          }}
        />
      </div>
    </>
  );
}
