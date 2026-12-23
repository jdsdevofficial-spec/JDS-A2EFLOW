"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, AudioLines, Check, CircleDollarSign, Clapperboard, Image as ImageIcon, Play, Sparkles, WandSparkles } from "lucide-react";
type WorkflowStep = { kind: "prompt" | "image" | "video" | "audio"; title: string; detail: string; modelId?: string; providerLabel?: string };
type WorkflowExample = {
  id: string;
  label: string;
  title: string;
  steps: WorkflowStep[];
  image: string;
  comparisonImages?: string[];
  result: string;
};

const WORKFLOWS: WorkflowExample[] = [
  {
    id: "motion",
    label: "Image to motion",
    title: "Turn a reference into motion.",
    steps: [
      { kind: "image", title: "Source image", detail: "Existing or generated frame" },
      { kind: "video", title: "Kling 3.0", modelId: "kling-3.0", detail: "Video model" },
    ],
    image: "/showcase/sample-1.jpg",
    result: "Reference image → model → video output",
  },
  {
    id: "compare",
    label: "Compare models",
    title: "Branch one prompt into parallel runs.",
    steps: [
      { kind: "prompt", title: "Shared prompt + frame", detail: "One starting point" },
      { kind: "video", title: "Kling 3.0", modelId: "kling-3.0", detail: "Branch A · video model" },
      { kind: "video", title: "Seedance 2.5", modelId: "seedance-2.5", detail: "Branch B · video model" },
    ],
    image: "/showcase/sample-2.jpg",
    comparisonImages: ["/showcase/sample-2.jpg", "/showcase/sample-3.jpg"],
    result: "Compare outputs, then continue from your preferred result",
  },
  {
    id: "pipeline",
    label: "Creative pipeline",
    title: "Carry a visual idea through production.",
    steps: [
      { kind: "prompt", title: "Creative brief", detail: "Describe the scene" },
      { kind: "image", title: "A2E Image v3", modelId: "a2e-image", detail: "Create a key frame", providerLabel: "a2e.ai" },
      { kind: "video", title: "A2E Video v2", modelId: "a2e-video", detail: "Animate the frame", providerLabel: "cheap.dev" },
      { kind: "video", title: "AI Upscale V2", modelId: "upscale", detail: "Upscale the result" },
    ],
    image: "/showcase/sample-3.jpg",
    result: "A connected image → video → upscale workflow",
  },
] as const;

function NodeIcon({ kind }: { kind: string }) {
  if (kind === "video") return <Clapperboard size={13} />;
  if (kind === "audio") return <AudioLines size={13} />;
  if (kind === "image") return <ImageIcon size={13} />;
  return <WandSparkles size={13} />;
}

export function WorkflowShowcase({ modelNames }: { modelNames: Record<string, string> }) {
  const [active, setActive] = useState(() => WORKFLOWS.findIndex((item) => item.id === "pipeline"));
  const workflow = WORKFLOWS[active];

  return (
    <div className="relative mx-auto w-full max-w-[590px] text-left">
      <div aria-hidden className="pointer-events-none absolute -inset-8 rounded-[40px] bg-[radial-gradient(ellipse_at_60%_45%,color-mix(in_srgb,var(--c-accent)_18%,transparent),transparent_66%)] blur-2xl" />
      <div className="relative overflow-hidden rounded-[24px] border border-white/10 bg-[#0b0d13]/95 shadow-[0_35px_110px_-40px_rgba(0,0,0,.9)] ring-1 ring-white/[.04] sm:rounded-[28px]">
        <div className="flex items-center justify-between border-b border-white/[.08] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex gap-1.5" aria-hidden><i className="h-2 w-2 rounded-full bg-[#ff6058]" /><i className="h-2 w-2 rounded-full bg-[#febc2e]" /><i className="h-2 w-2 rounded-full bg-[#28c840]" /></div>
            <span className="h-4 w-px bg-white/10" />
            <span className="text-[10px] font-medium text-white/55">Untitled workflow</span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-300/[.08] px-2.5 py-1 text-[9px] font-medium text-emerald-200"><span className="h-1 w-1 rounded-full bg-emerald-300" />Preview mode</span>
        </div>

        <div className="p-3 sm:p-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[.07] bg-white/[.025] p-1" role="tablist" aria-label="Choose a sample workflow">
            {WORKFLOWS.map((item, index) => <button key={item.id} id={`workflow-tab-${item.id}`} type="button" role="tab" aria-selected={active === index} aria-controls="workflow-preview" onClick={() => setActive(index)} className={`rounded-lg px-2 py-2.5 text-[9px] font-semibold transition sm:text-[10px] ${active === index ? "bg-white/[.11] text-white shadow-sm" : "text-white/45 hover:bg-white/[.05] hover:text-white/80"}`}>{item.label}</button>)}
          </div>

          <div id="workflow-preview" role="tabpanel" aria-labelledby={`workflow-tab-${workflow.id}`} className="mt-3 overflow-hidden rounded-[18px] border border-white/[.07] bg-[#10131b]">
            <div className="flex items-center justify-between gap-3 border-b border-white/[.06] px-3.5 py-3 sm:px-4">
              <div><p className="text-[8px] font-bold uppercase tracking-[.16em] text-violet-300">Workflow preview</p><p className="mt-0.5 text-[11px] font-semibold text-white sm:text-xs">{workflow.title}</p></div>
              <span className="shrink-0 rounded-lg border border-white/[.08] px-2 py-1 text-[8px] text-white/45">{active + 1} / {WORKFLOWS.length}</span>
            </div>

            <div className="grid gap-3 p-3 sm:grid-cols-[1.05fr_.95fr] sm:gap-2.5 sm:p-3.5">
              <div className="flex min-h-[176px] flex-col justify-center rounded-xl border border-white/[.055] bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,.075)_1px,transparent_0)] [background-size:16px_16px] p-3 sm:min-h-[206px]">
                <div className="mb-3 flex items-center justify-between"><span className="text-[8px] font-medium uppercase tracking-[.13em] text-white/35">Connected graph</span><span className="text-[8px] text-white/35">{workflow.steps.length} nodes</span></div>
                {workflow.id === "compare" ? (
                  <div aria-label="One shared prompt branches to two model runs" className="space-y-2">
                    <div className="flex items-center gap-2.5 rounded-xl border border-white/[.085] bg-[#171a23]/95 px-2.5 py-2">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-sky-300/20 bg-sky-300/10 text-sky-200"><NodeIcon kind="prompt" /></span>
                      <span className="min-w-0"><span className="block truncate text-[9px] font-semibold text-white/90">{workflow.steps[0].title}</span><span className="mt-0.5 block truncate text-[8px] text-white/40">{workflow.steps[0].detail}</span></span>
                    </div>
                    <div aria-hidden className="flex h-6 items-center justify-center text-violet-200/80"><svg viewBox="0 0 200 28" className="h-6 w-full" preserveAspectRatio="none"><path d="M100 0v7C100 17 49 10 49 27M100 7c0 10 51 3 51 20" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m45 23 4 4 4-4m94 0 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg></div>
                    <div className="grid grid-cols-2 gap-2">
                      {workflow.steps.slice(1).map((step, index) => <div key={step.title} className="min-w-0 rounded-xl border border-violet-300/20 bg-[#171a23]/95 px-2 py-2 shadow-[0_8px_20px_-14px_black]">
                        <div className="flex items-center gap-1.5"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-violet-300/20 bg-violet-300/10 text-violet-200"><NodeIcon kind={step.kind} /></span><span className="min-w-0 truncate text-[8px] font-semibold text-white/90">{step.modelId ? modelNames[step.modelId] ?? step.title : step.title}</span></div>
                        <span className="mt-1 block truncate text-[7px] text-white/40">{step.detail}</span>
                        <span className="mt-1.5 block text-[7px] uppercase tracking-wider text-violet-200/60">{index === 0 ? "Branch A" : "Branch B"}</span>
                      </div>)}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {workflow.steps.map((step, index) => <div key={step.title} className="relative">
                      {index > 0 && <span aria-hidden className="absolute -top-2 left-[17px] h-2 w-px bg-gradient-to-b from-violet-300/55 to-white/20" />}
                      <div className="flex items-center gap-2.5 rounded-xl border border-white/[.085] bg-[#171a23]/95 px-2.5 py-2 shadow-[0_8px_20px_-14px_black]">
                        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border ${step.kind === "video" ? "border-violet-300/20 bg-violet-300/10 text-violet-200" : step.kind === "audio" ? "border-rose-300/20 bg-rose-300/10 text-rose-200" : step.kind === "image" ? "border-emerald-300/20 bg-emerald-300/10 text-emerald-200" : "border-sky-300/20 bg-sky-300/10 text-sky-200"}`}><NodeIcon kind={step.kind} /></span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-[9px] font-semibold text-white/90">{step.modelId ? modelNames[step.modelId] ?? step.title : step.title}</span><span className="mt-0.5 block truncate text-[8px] text-white/40">{step.detail}</span>{step.providerLabel && <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-violet-300/20 bg-violet-300/[.08] px-1.5 py-0.5 text-[7px] text-violet-100/80"><span className="h-1 w-1 rounded-full bg-violet-200" />Powered by · <b className="font-semibold text-white">{step.providerLabel}</b></span>}</span>
                        {index === workflow.steps.length - 1 ? <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-300/10 text-emerald-200"><Check size={11} /></span> : <ArrowDownRight size={12} className="text-white/25" />}
                      </div>
                    </div>)}
                  </div>
                )}
              </div>

              <div className="flex min-w-0 flex-col rounded-xl border border-white/[.055] bg-[#141720] p-2.5">
                <div className="mb-2 flex items-center justify-between gap-1 px-0.5"><span className="text-[8px] font-medium uppercase tracking-[.13em] text-white/35">{workflow.id === "compare" ? "Side-by-side samples" : workflow.id === "pipeline" ? "Final output preview" : "Sample output"}</span><span className="inline-flex shrink-0 items-center gap-1 text-[8px] text-white/40"><Sparkles size={10} />Illustrative</span></div>
                {workflow.id === "compare" ? (
                  <div className="grid min-h-[126px] flex-1 grid-cols-2 gap-2 sm:min-h-0">
                    {(workflow.comparisonImages ?? []).map((src, index) => <div key={src} className="relative min-w-0 overflow-hidden rounded-lg bg-[#1c202a]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={`Illustrative comparison sample ${index + 1}; not a generated result from this preview`} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
                      <span className="absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-1 text-[7px] font-medium text-white">Sample {index === 0 ? "A" : "B"}</span>
                    </div>)}
                  </div>
                ) : (
                  <div className="relative min-h-[126px] flex-1 overflow-hidden rounded-lg bg-[#1c202a] sm:min-h-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img key={workflow.image} src={workflow.image} alt="Illustrative sample media preview; not a generated result from this preview" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition-opacity duration-300" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-transparent" />
                    <span className="absolute left-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full border border-white/25 bg-black/35 text-white backdrop-blur"><Play size={11} fill="currentColor" /></span>
                    <span className="absolute inset-x-2.5 bottom-2.5 text-[9px] font-medium leading-4 text-white">{workflow.result}</span>
                  </div>
                )}
                {workflow.id === "compare" && <p className="mt-1.5 text-[7px] leading-3 text-white/35">Concept samples only; the preview does not run either model or claim a measured winner.</p>}
                <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-white/[.07] bg-black/15 px-2.5 py-2"><span className="inline-flex items-center gap-1.5 text-[8px] text-white/55"><CircleDollarSign size={11} className="text-emerald-200" />Estimate when exact price is available</span><Link href="/pricing" className="inline-flex items-center gap-1 text-[8px] font-semibold text-violet-200 hover:text-white">Live rates <ArrowUpRight size={10} /></Link></div>
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 px-1 pt-3">
            <span className="text-[8px] leading-4 text-white/35">Explore a sample, then make it yours.</span>
            <Link href="/demo" className="inline-flex shrink-0 items-center gap-1.5 text-[9px] font-semibold text-white/80 transition hover:text-white">Open interactive demo <ArrowRight size={11} /></Link>
          </div>
        </div>
      </div>
    </div>
  );
}
