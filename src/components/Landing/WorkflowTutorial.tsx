"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, Check, CircleDollarSign, Clapperboard, Clock3, Image as ImageIcon, Layers3, Play, Sparkles, WandSparkles } from "lucide-react";

const TOUR_STEPS = [
  {
    title: "Start with a graph",
    short: "Choose a template",
    body: "Begin with a ready-made workflow or an empty canvas. Templates include working nodes and sensible starting settings—you can edit, move, or replace every part.",
    focus: "template",
  },
  {
    title: "Give the models direction",
    short: "Write your prompts",
    body: "Prompt nodes keep instructions visible and reusable. Use one for the image, then a second for how you want the image to move.",
    focus: "prompt",
  },
  {
    title: "Pick the right model",
    short: "Set model options",
    body: "Each model node has its own settings. Choose a model, then tune the options it supports—such as duration, aspect ratio, or resolution.",
    focus: "model",
  },
  {
    title: "Connect the hand-offs",
    short: "Wire the workflow",
    body: "Drag from an output port to a compatible input. Connect the generated image into the video model’s frame input. Add a separate prompt node when you want to direct the motion.",
    focus: "wire",
  },
  {
    title: "Know the cost first",
    short: "Review the estimate",
    body: "A2EFlow uses the selected gateway’s pricing source: Cheap.dev’s live USD catalog, or published A2E credit rates for exact supported requests. Other requests stay unpriced rather than guessed; an optional USD equivalent for A2E credits uses only a rate you enter.",
    focus: "price",
  },
  {
    title: "Run, review, continue",
    short: "Collect your outputs",
    body: "Run one node, a branch, or the full workflow. Results appear on their nodes and in the downloads shelf, ready to inspect, download, or feed into the next step.",
    focus: "result",
  },
] as const;

function NodeGlyph({ kind }: { kind: "prompt" | "image" | "video" | "preview" }) {
  if (kind === "image") return <ImageIcon size={13} />;
  if (kind === "video") return <Clapperboard size={13} />;
  if (kind === "preview") return <Layers3 size={13} />;
  return <WandSparkles size={13} />;
}

function GraphNode({
  title,
  sub,
  kind,
  active,
  status,
  className = "",
}: {
  title: string;
  sub: string;
  kind: "prompt" | "image" | "video" | "preview";
  active: boolean;
  status?: string;
  className?: string;
}) {
  const colors = {
    prompt: "border-sky-300/20 bg-sky-300/10 text-sky-200",
    image: "border-emerald-300/20 bg-emerald-300/10 text-emerald-200",
    video: "border-violet-300/20 bg-violet-300/10 text-violet-200",
    preview: "border-cyan-300/20 bg-cyan-300/10 text-cyan-200",
  }[kind];

  return (
    <div className={`relative z-10 min-h-[100px] w-[140px] shrink-0 rounded-xl border bg-[#151923] p-2.5 transition-all duration-500 sm:w-[158px] ${active ? "border-violet-300/60 shadow-[0_0_0_1px_rgba(196,181,253,.2),0_12px_36px_-18px_rgba(167,139,250,.65)]" : "border-white/[.09] opacity-75"} ${className}`}>
      <div className="flex items-center gap-2">
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border ${colors}`}><NodeGlyph kind={kind} /></span>
        <span className="min-w-0"><span className="block truncate text-[9px] font-semibold text-white/90">{title}</span><span className="mt-0.5 block truncate text-[8px] text-white/40">{sub}</span></span>
      </div>
      {kind === "prompt" && <div className="mt-2 rounded-md border border-white/[.06] bg-black/15 px-2 py-1.5 text-[7px] leading-3 text-white/45">{title === "Image prompt" ? "A fox in fresh snow, soft winter light…" : "Slow camera push-in, gentle snow…"}</div>}
      {kind === "image" && <div className="mt-2 flex items-center justify-between rounded-md border border-white/[.06] bg-black/15 px-2 py-1.5 text-[7px] text-white/45"><span>16:9 · 1080p</span><span className="text-white/25">options</span></div>}
      {kind === "video" && <div className="mt-2 flex items-center justify-between rounded-md border border-white/[.06] bg-black/15 px-2 py-1.5 text-[7px] text-white/45"><span>5 seconds</span><span className="text-white/25">options</span></div>}
      {status && <div className="mt-2 border-t border-white/[.06] pt-1.5 text-[7px] font-medium text-emerald-200/90">{status}</div>}
      {kind !== "preview" && <><span className="absolute -left-[3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full border border-white/35 bg-[#151923]" /><span className="absolute -right-[3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full border border-white/35 bg-[#151923]" /></>}
    </div>
  );
}

export function WorkflowTutorial() {
  const [active, setActive] = useState(0);
  const step = TOUR_STEPS[active];
  const hasWire = active >= 3;
  const showPrice = active >= 4;
  const showResult = active >= 5;

  return (
    <section id="tutorial" className="relative z-10 w-full max-w-6xl scroll-mt-20">
      <div className="mx-auto mb-6 max-w-2xl text-center sm:mb-8">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-[9px] font-semibold uppercase tracking-[.16em] text-ink"><Sparkles size={11} className="text-accent" />A guided canvas tour</span>
        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">From first node to finished media.</h2>
        <p className="mt-2 text-xs leading-5 text-mute sm:text-sm sm:leading-6">Step through a workflow and see what each part does. Pick a step below or follow the tour in order.</p>
      </div>

      <div className="overflow-hidden rounded-[24px] border border-white/[.09] bg-[#0b0d13]/95 shadow-[0_35px_100px_-48px_rgba(0,0,0,.9)] ring-1 ring-white/[.035] sm:rounded-[28px]">
        <div className="flex flex-wrap items-center gap-3 border-b border-white/[.07] px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-violet-400 to-fuchsia-500 text-white"><Layers3 size={14} /></span><span className="text-[10px] font-semibold text-white/85">A2EFlow · Canvas walkthrough</span></div>
          <span className="flex-1" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[.08] bg-white/[.025] px-2.5 py-1 text-[8px] text-white/45"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />Sample workflow</span>
          <span className="hidden items-center gap-1.5 text-[8px] text-white/35 sm:inline-flex"><Clock3 size={10} />about 1 minute</span>
        </div>

        <div className="grid lg:grid-cols-[260px_1fr]">
          <nav aria-label="Workflow tutorial steps" className="border-b border-white/[.07] p-3 sm:p-4 lg:border-b-0 lg:border-r">
            <p className="px-2 pb-2 text-[8px] font-bold uppercase tracking-[.16em] text-white/35">The workflow</p>
            <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-1 lg:gap-1">
              {TOUR_STEPS.map((item, index) => {
                const current = active === index;
                const complete = active > index;
                return <li key={item.short}><button type="button" aria-current={current ? "step" : undefined} onClick={() => setActive(index)} className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition sm:px-3 ${current ? "bg-white/[.09] text-white" : "text-white/45 hover:bg-white/[.045] hover:text-white/80"}`}>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[8px] font-bold ${current ? "border-violet-200/50 bg-violet-300/15 text-violet-100" : complete ? "border-emerald-300/25 bg-emerald-300/10 text-emerald-200" : "border-white/10 text-white/45"}`}>{complete ? <Check size={11} /> : `0${index + 1}`}</span>
                  <span className="min-w-0"><span className="block truncate text-[9px] font-semibold sm:text-[10px]">{item.short}</span><span className="hidden truncate text-[8px] text-white/35 lg:block">{item.title}</span></span>
                </button></li>;
              })}
            </ol>
            <p className="mt-3 hidden px-2 text-[8px] leading-4 text-white/30 lg:block">Your graph stays editable. The sample is a visual guide, not a locked preset.</p>
          </nav>

          <div className="min-w-0 p-3 sm:p-5 lg:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-[8px] font-bold uppercase tracking-[.16em] text-violet-300">Step {active + 1} of {TOUR_STEPS.length}</p><h3 className="mt-1 text-base font-semibold tracking-tight text-white sm:text-lg">{step.title}</h3><p className="mt-1 max-w-[66ch] text-[10px] leading-5 text-white/50 sm:text-[11px]">{step.body}</p></div>
              {showPrice && <Link href="/pricing" className="inline-flex shrink-0 items-center gap-1 text-[9px] font-semibold text-violet-200 hover:text-white">See live rates <ArrowUpRight size={11} /></Link>}
            </div>

            <div className="mt-4 overflow-hidden rounded-2xl border border-white/[.07] bg-[#10131b]">
              <div className="flex items-center gap-2 border-b border-white/[.06] px-3 py-2.5 sm:px-4">
                <div className="flex gap-1" aria-hidden><i className="h-1.5 w-1.5 rounded-full bg-[#ff6058]" /><i className="h-1.5 w-1.5 rounded-full bg-[#febc2e]" /><i className="h-1.5 w-1.5 rounded-full bg-[#28c840]" /></div>
                <span className="h-3 w-px bg-white/10" /><span className="text-[8px] font-medium text-white/45">Text → Image → Video</span><span className="flex-1" />
                <span className="hidden rounded-md border border-white/[.07] px-2 py-1 text-[7px] text-white/35 sm:inline-flex">Autosaved</span>
              </div>

              <div className="overflow-x-auto p-3 sm:p-4">
                <div className="relative mx-auto flex min-w-[760px] items-center justify-between gap-3 py-3">
                  <svg aria-hidden viewBox="0 0 760 140" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 top-1/2 h-[74px] w-full -translate-y-1/2 overflow-visible">
                    <defs><linearGradient id="tutorial-wire-a" x1="0" x2="1"><stop stopColor="#38bdf8" /><stop offset="1" stopColor="#34d399" /></linearGradient><linearGradient id="tutorial-wire-b" x1="0" x2="1"><stop stopColor="#34d399" /><stop offset="1" stopColor="#a78bfa" /></linearGradient></defs>
                    <path d="M140 70 C165 70 182 70 207 70" fill="none" stroke={hasWire ? "url(#tutorial-wire-a)" : "rgba(255,255,255,.12)"} strokeWidth={hasWire ? 2.5 : 1.5} strokeDasharray={hasWire ? "none" : "5 5"} className={hasWire ? "drop-shadow-[0_0_6px_rgba(167,139,250,.6)]" : ""} />
                    <path d="M347 70 C370 70 390 70 413 70" fill="none" stroke={hasWire ? "url(#tutorial-wire-b)" : "rgba(255,255,255,.12)"} strokeWidth={hasWire ? 2.5 : 1.5} strokeDasharray={hasWire ? "none" : "5 5"} className={hasWire ? "drop-shadow-[0_0_6px_rgba(167,139,250,.6)]" : ""} />
                    <path d="M553 70 C577 70 596 70 620 70" fill="none" stroke={showResult ? "#67e8f9" : "rgba(255,255,255,.12)"} strokeWidth={showResult ? 2.5 : 1.5} strokeDasharray={showResult ? "none" : "5 5"} />
                  </svg>

                  <GraphNode title="Image prompt" sub="Prompt node" kind="prompt" active={step.focus === "template" || step.focus === "prompt"} />
                  <GraphNode title="A2E Image" sub="Image model" kind="image" active={step.focus === "template" || step.focus === "model" || step.focus === "wire"} status={showPrice ? "Estimate when exact price is available" : undefined} />
                  <GraphNode title="A2E Video" sub="Video model" kind="video" active={step.focus === "template" || step.focus === "wire" || step.focus === "price" || step.focus === "result"} status={showPrice ? "Estimate shown before run" : undefined} />
                  <div className={`relative z-10 flex h-[100px] w-[140px] shrink-0 flex-col justify-center rounded-xl border p-2.5 transition-all duration-500 sm:w-[158px] ${showResult ? "border-cyan-300/45 bg-cyan-300/[.06] shadow-[0_0_28px_-16px_rgba(103,232,249,.8)]" : "border-white/[.09] bg-[#151923] opacity-65"}`}>
                    {showResult ? <>{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/showcase/a2e-image-v3-output.jpg" alt="Illustrative example media output" className="absolute inset-1 h-[calc(100%-8px)] w-[calc(100%-8px)] rounded-lg object-cover opacity-75" /><span className="absolute inset-x-2 bottom-2 rounded-md bg-black/60 px-2 py-1 text-[7px] font-medium text-white">Example output · preview shelf</span></> : <><span className="mx-auto grid h-7 w-7 place-items-center rounded-lg border border-cyan-300/20 bg-cyan-300/10 text-cyan-200"><Layers3 size={13} /></span><span className="mt-2 text-center text-[9px] font-semibold text-white/80">Preview shelf</span><span className="mt-0.5 text-center text-[8px] text-white/40">Collect the results</span></>}
                    <span className="absolute -left-[3px] top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full border border-white/35 bg-[#151923]" />
                  </div>
                </div>
                <p className="mt-1 text-center text-[8px] text-white/30 sm:hidden">Swipe to inspect the whole graph →</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[.06] bg-white/[.015] px-3 py-2.5 sm:px-4">
                <div className="flex flex-wrap items-center gap-2">
                  {showPrice ? <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300/15 bg-emerald-300/[.06] px-2.5 py-1.5 text-[8px] text-emerald-100/80"><CircleDollarSign size={11} />Available provider estimate · exact matches only</span> : <span className="inline-flex items-center gap-1.5 text-[8px] text-white/40"><AudioLines size={11} />Typed ports help prevent incompatible connections</span>}
                  {showResult && <span className="inline-flex items-center gap-1 text-[8px] text-white/40"><Check size={10} className="text-emerald-300" />Saved with your workflow</span>}
                </div>
                <span className="inline-flex items-center gap-1 text-[8px] text-white/35"><Play size={10} />{showResult ? "Ready to review" : "Ready when you are"}</span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[8px] text-white/35">{active + 1} / {TOUR_STEPS.length} · {step.short}</span>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setActive((value) => Math.max(0, value - 1))} disabled={active === 0} className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/[.09] px-3 text-[9px] font-medium text-white/60 transition hover:bg-white/[.05] hover:text-white disabled:cursor-not-allowed disabled:opacity-30"><ArrowLeft size={11} />Back</button>
                {active < TOUR_STEPS.length - 1 ? <button type="button" onClick={() => setActive((value) => Math.min(TOUR_STEPS.length - 1, value + 1))} className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-500 px-3.5 text-[9px] font-semibold text-white transition hover:bg-violet-400">Next step <ArrowRight size={11} /></button> : <Link href="/demo?setup=compare-samples" className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-500 px-3.5 text-[9px] font-semibold text-white transition hover:bg-violet-400">Try the sample canvas <ArrowRight size={11} /></Link>}
              </div>
            </div>
            {active === TOUR_STEPS.length - 1 && <p className="mt-2 text-right text-[8px] text-white/35">Demo runs are simulated. Live generations use your selected API provider.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
