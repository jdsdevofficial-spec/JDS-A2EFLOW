"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Film, Play, Sparkles } from "lucide-react";

const clips = [
  { title: "PixVerse V7", modelId: "pixverse-v7", file: "/showcase/pixverse-v7-showcase.mp4", tag: "VIDEO GENERATION", glow: "from-violet-500/25 via-fuchsia-500/10" },
  { title: "Kling 4.5 Preview", modelId: "kling-4.5", file: "/showcase/kling-4-5-showcase.mp4", tag: "CINEMATIC VIDEO", glow: "from-sky-500/25 via-indigo-500/10" },
  { title: "Seedance 2.6", modelId: "seedance-2.6", file: "/showcase/seedance-2-6-showcase.mp4", tag: "AI VIDEO", glow: "from-amber-500/25 via-orange-500/10" },
];

function ShowcaseClip({ clip }: { clip: (typeof clips)[number] }) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hoveredRef = useRef(false);

  const startPreview = () => {
    hoveredRef.current = true;
    void videoRef.current?.play().catch(() => {
      // The browser may need to finish buffering before starting the hover preview.
    });
  };
  const stopPreview = () => {
    hoveredRef.current = false;
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    video.currentTime = 0;
  };

  return <article className="group overflow-hidden rounded-2xl border border-white/[.09] bg-[#15161c] transition hover:border-white/20">
    <div className={`relative aspect-video overflow-hidden bg-gradient-to-br ${clip.glow} to-[#111216]`} onMouseEnter={startPreview} onMouseLeave={stopPreview}>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,rgba(255,255,255,.11),transparent_38%),linear-gradient(135deg,transparent_25%,rgba(255,255,255,.03)_25%,transparent_26%,transparent_74%,rgba(255,255,255,.035)_75%,transparent_76%)]"/>
      {!ready && <div className="absolute inset-0 flex flex-col items-center justify-center text-center"><span className="grid h-12 w-12 place-items-center rounded-full border border-white/15 bg-black/25 text-white/75 backdrop-blur"><Film size={19}/></span><span className="mt-3 text-[10px] font-semibold text-white/65">{failed ? "Showcase clip unavailable" : "Featured video showcase"}</span><span className="mt-1 text-[9px] text-white/35">{clip.title} · A2E Flow</span></div>}
      {!failed && <video ref={videoRef} src={clip.file} controls muted loop preload="metadata" playsInline onCanPlay={() => { setReady(true); if (hoveredRef.current) void videoRef.current?.play().catch(() => {}); }} onError={() => setFailed(true)} className={`absolute inset-0 h-full w-full object-cover transition-opacity ${ready ? "opacity-100" : "pointer-events-none opacity-0"}`} aria-label={`${clip.title} showcase video`}/>}
      <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/35 px-2.5 py-1 text-[8px] font-semibold tracking-[.13em] text-white/80 backdrop-blur"><Sparkles size={10} className="mr-1 inline"/>{clip.tag}</span>
      {!ready && <span aria-hidden className="absolute bottom-3 right-3 grid h-8 w-8 place-items-center rounded-full border border-white/20 bg-white/10 text-white/80 backdrop-blur"><Play size={13} fill="currentColor"/></span>}
    </div>
    <div className="flex items-center justify-between gap-3 px-4 py-3.5"><div><h3 className="text-[12px] font-semibold">{clip.title}</h3><p className="mt-1 text-[9px] text-white/40">A featured generation from the model</p></div><Link href={`/models?model=${encodeURIComponent(clip.modelId)}`} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[.04] px-3 py-2 text-[9px] font-semibold text-white/75 transition hover:border-violet-300/30 hover:text-white">Try model <ArrowUpRight size={12}/></Link></div>
  </article>;
}

export function DashboardShowcase() {
  return <section className="mt-12" aria-labelledby="showcase-title">
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] font-semibold uppercase tracking-[.2em] text-violet-200/75">Made with A2E Flow</p><h2 id="showcase-title" className="mt-1.5 text-[19px] font-semibold tracking-tight">Model showcase</h2><p className="mt-1 text-[10px] text-white/40">Real video outputs from the models in your creative toolkit.</p></div><span className="rounded-full border border-white/10 bg-white/[.03] px-3 py-1.5 text-[9px] font-medium text-white/45">SHOWCASE REEL</span></div>
    <div className="grid gap-3 md:grid-cols-2">{clips.map((clip) => <ShowcaseClip key={clip.modelId} clip={clip}/>)}</div>
  </section>;
}
