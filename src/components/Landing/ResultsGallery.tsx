import Image from "next/image";
import Link from "next/link";
import { ArrowRight, AudioLines, GitBranch, Image as ImageIcon, Video } from "lucide-react";

const VIDEO_OUTPUTS = [
  { name: "HappyWan", file: "/showcase/happywan-output.mp4", alt: "Actual HappyWan generated video output" },
  { name: "PixVerse V7", file: "/showcase/pixverse-v7-showcase.mp4", alt: "Actual PixVerse V7 generated video output" },
  { name: "Kling 4.5 Preview", file: "/showcase/kling-4-5-showcase.mp4", alt: "Actual Kling 4.5 Preview generated video output" },
  { name: "Seedance 2.6", file: "/showcase/seedance-2-6-showcase.mp4", alt: "Actual Seedance 2.6 generated video output" },
  { name: "A2E Video v2", file: "/showcase/a2e-video-v2-output.mp4", alt: "Actual A2E Video v2 generated video output" },
  { name: "AI Upscale V2", file: "/showcase/ai-upscale-v2-output.mp4", alt: "Actual AI Upscale V2 generated video output" },
];

const categories = [
  ["results-image", "Image"],
  ["results-video", "Video"],
  ["results-audio", "Audio"],
  ["results-compare", "Comparison"],
  ["results-previz", "Workflow + Previz"],
] as const;

export function ResultsGallery() {
  return (
    <section id="results" className="relative z-10 flex w-full max-w-5xl scroll-mt-20 flex-col gap-6">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="text-2xl font-semibold sm:text-3xl">Real outputs. Clear provenance.</h2>
        <p className="mt-2 text-sm leading-relaxed text-mute">The model clips below are actual generated outputs from the named models. The workflow screenshot is a product capture; comparison samples elsewhere are explicitly illustrative.</p>
      </div>
      <nav aria-label="Output showcase categories" className="flex flex-wrap justify-center gap-2">
        {categories.map(([id, label]) => <a key={id} href={`#${id}`} className="rounded-full border border-line bg-panel/80 px-3 py-1.5 text-[10px] font-medium text-mute transition hover:border-accent/40 hover:text-ink">{label}</a>)}
      </nav>

      <div id="results-image" className="scroll-mt-24">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><ImageIcon size={15} className="text-emerald-300" />Image · actual model output</h3>
        <article className="grid overflow-hidden rounded-2xl border border-line bg-panel/80 sm:grid-cols-[1.2fr_.8fr]">
          <div className="relative min-h-56 bg-panel2 sm:min-h-72">
            <Image src="/showcase/a2e-image-v3-output.jpg" alt="Actual generated output from A2E Image v3" fill sizes="(max-width: 640px) 100vw, 60vw" className="object-cover" loading="lazy" />
          </div>
          <div className="flex flex-col justify-center p-5 sm:p-7"><span className="text-[9px] font-semibold uppercase tracking-[.16em] text-emerald-300">Actual A2E Image v3 output</span><h4 className="mt-2 text-lg font-semibold">A generated image, ready for the next workflow step.</h4><p className="mt-2 text-sm leading-relaxed text-mute">Use an image as a final result or connect it into a video, edit or upscale model.</p><Link href="/models?model=a2e-image" className="mt-4 inline-flex min-h-10 items-center gap-2 text-xs font-semibold text-accent hover:text-ink">Open image workspace <ArrowRight size={14} /></Link></div>
        </article>
      </div>

      <div id="results-video" className="scroll-mt-24">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><Video size={15} className="text-violet-300" />Video · actual generated outputs</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {VIDEO_OUTPUTS.map((item) => <article key={item.name} className="overflow-hidden rounded-xl border border-line bg-panel/80">
            <div className="relative aspect-video bg-black">
              <video src={item.file} aria-label={item.alt} controls playsInline preload="none" className="absolute inset-0 h-full w-full object-contain" />
            </div>
            <div className="flex items-center justify-between gap-2 p-3"><div className="min-w-0"><h4 className="truncate text-xs font-semibold text-ink">{item.name}</h4><p className="mt-0.5 text-[9px] text-mute">Actual model-generated clip</p></div></div>
          </article>)}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <article id="results-audio" className="scroll-mt-24 rounded-2xl border border-line bg-panel/80 p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><AudioLines size={15} className="text-rose-300" />Audio</h3>
          <p className="mt-2 text-xs leading-relaxed text-mute">Audio and speech models are available in the registry, but this repository does not currently include a standalone audio output sample. No sample is represented as a real result here.</p>
          <Link href="/models" className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-accent hover:text-ink">Browse audio models <ArrowRight size={13} /></Link>
        </article>

        <article id="results-compare" className="scroll-mt-24 rounded-2xl border border-line bg-panel/80 p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><GitBranch size={15} className="text-sky-300" />Multi-model comparison</h3>
          <p className="mt-2 text-xs leading-relaxed text-mute">Open a simulated comparison workflow with one shared image and prompt branching to registered video models. The sample canvas does not run models or claim a measured winner.</p>
          <Link href="/demo?setup=compare-samples" className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-accent hover:text-ink">Open comparison setup <ArrowRight size={13} /></Link>
        </article>
      </div>

      <article id="results-previz" className="grid scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-panel/80 sm:grid-cols-2">
        <div className="relative min-h-52 bg-panel2 sm:min-h-64">
          <Image src="/showcase/canvas-hero.png" alt="A2E Flow product screenshot showing a connected image, video and upscale workflow" fill sizes="(max-width: 640px) 100vw, 50vw" className="object-cover object-center" loading="lazy" />
          <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-1 text-[8px] font-medium text-white">Product screenshot · not a model output</span>
        </div>
        <div className="flex flex-col justify-center p-5 sm:p-7"><span className="text-[9px] font-semibold uppercase tracking-[.16em] text-amber-200">Workflow + Director Studio</span><h3 className="mt-2 text-lg font-semibold">Plan the shot, then connect it to generation.</h3><p className="mt-2 text-sm leading-relaxed text-mute">The canvas keeps prompts, model runs and results together. Director Studio is available from the canvas for 3D scene and camera previsualization; the screenshot here shows the workflow canvas, not a Previz capture.</p><div className="mt-4 flex flex-wrap gap-3"><Link href="/demo" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-3 text-xs font-semibold text-white">Explore the demo <ArrowRight size={13} /></Link><Link href="/canvas?studio=previz" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-xs font-semibold text-ink hover:bg-panel2">Open Director Studio <ArrowRight size={13} /></Link></div></div>
      </article>
    </section>
  );
}
