import Image from "next/image";
import Link from "next/link";
import { ArrowRight, AudioLines, Camera, Clapperboard, Image as ImageIcon } from "lucide-react";
import { MODELS } from "@/lib/registry";

const imageModel = MODELS.find((model) => model.id === "a2e-image") ?? MODELS.find((model) => model.kind === "image");
const videoModel = MODELS.find((model) => model.id === "a2e-video") ?? MODELS.find((model) => model.kind === "video");
const audioModel = MODELS.find((model) => model.kind === "audio");

export function CreativeCapabilities({ authEnabled }: { authEnabled: boolean }) {
  return (
    <section id="capabilities" className="relative z-10 w-full max-w-5xl scroll-mt-20">
      <div className="mx-auto mb-6 max-w-2xl text-center">
        <h2 className="text-2xl font-semibold sm:text-3xl">One studio for every stage of the idea</h2>
        <p className="mt-2 text-sm leading-relaxed text-mute">Explore available image, video and audio workspaces, then connect their outputs. Plan shots in Director Studio before handing them to a generation model.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <article className="overflow-hidden rounded-2xl border border-line bg-panel/80">
          <div className="relative aspect-[4/3] bg-panel2">
            <Image src="/showcase/a2e-image-v3-output.jpg" alt="Actual A2E Image v3 generated output" fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw" className="object-cover" loading="lazy" />
            <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-1 text-[8px] font-medium text-white">Actual A2E Image v3 output</span>
          </div>
          <div className="p-4"><div className="flex items-center gap-2 text-sm font-semibold"><ImageIcon size={15} className="text-emerald-300" />Image Studio</div><p className="mt-1.5 text-xs leading-relaxed text-mute">Create or edit a key frame, then pass it into the next connected model.</p><Link href={`/models?model=${imageModel?.id ?? ""}`} className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-accent hover:text-ink">Open image workspace <ArrowRight size={13} /></Link></div>
        </article>

        <article className="overflow-hidden rounded-2xl border border-line bg-panel/80">
          <div className="relative aspect-[4/3] bg-black">
            <video src="/showcase/kling-4-5-showcase.mp4" aria-label="Actual generated video output from Kling 4.5 Preview" controls playsInline preload="none" className="absolute inset-0 h-full w-full object-cover" />
            <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-1 text-[8px] font-medium text-white">Actual Kling 4.5 Preview output</span>
          </div>
          <div className="p-4"><div className="flex items-center gap-2 text-sm font-semibold"><Clapperboard size={15} className="text-violet-300" />Video Studio</div><p className="mt-1.5 text-xs leading-relaxed text-mute">Animate an image, compare model branches, and keep clips in the workflow.</p><Link href={`/models?model=${videoModel?.id ?? ""}`} className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-accent hover:text-ink">Open video workspace <ArrowRight size={13} /></Link></div>
        </article>

        <article className="flex flex-col overflow-hidden rounded-2xl border border-line bg-panel/80">
          <div className="grid aspect-[4/3] place-items-center border-b border-line bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--c-accent)_16%,transparent),transparent_70%)]">
            <div className="rounded-2xl border border-line bg-panel/90 p-5 text-center"><AudioLines size={30} className="mx-auto text-rose-300" /><p className="mt-2 text-xs font-medium text-ink">Text → speech → audio node</p><p className="mt-1 text-[9px] text-mute">Workflow illustration · no audio sample</p></div>
          </div>
          <div className="flex flex-1 flex-col p-4"><div className="flex items-center gap-2 text-sm font-semibold"><AudioLines size={15} className="text-rose-300" />Audio Studio</div><p className="mt-1.5 text-xs leading-relaxed text-mute">Use registered audio and speech models in a connected workflow. No standalone audio result is published in this showcase yet.</p><Link href={`/models?model=${audioModel?.id ?? ""}`} className="mt-auto inline-flex min-h-9 items-center gap-1.5 pt-3 text-xs font-semibold text-accent hover:text-ink">Browse audio models <ArrowRight size={13} /></Link></div>
        </article>

        <article className="flex flex-col overflow-hidden rounded-2xl border border-line bg-panel/80">
          <div className="grid aspect-[4/3] place-items-center border-b border-line bg-[linear-gradient(135deg,color-mix(in_srgb,var(--c-accent)_15%,transparent),transparent_55%),radial-gradient(circle_at_1px_1px,rgba(255,255,255,.12)_1px,transparent_0)] [background-size:auto,16px_16px]">
            <div className="relative grid h-28 w-36 place-items-center rounded-xl border border-accent/35 bg-panel/90 shadow-xl"><Camera size={26} className="text-amber-200" /><span className="absolute -left-3 top-5 h-10 w-5 rounded border border-amber-200/30 bg-amber-200/10" /><span className="absolute -right-3 bottom-4 h-8 w-5 rounded border border-violet-200/30 bg-violet-200/10" /><span className="absolute bottom-2 text-[8px] text-mute">Shot plan · diagram</span></div>
          </div>
          <div className="flex flex-1 flex-col p-4"><div className="flex items-center gap-2 text-sm font-semibold"><Camera size={15} className="text-amber-200" />Director Studio</div><p className="mt-1.5 text-xs leading-relaxed text-mute">Block a 3D scene, explore camera composition and plan a shot before handing it to video generation.</p><Link href="/canvas?studio=previz" className="mt-auto inline-flex min-h-9 items-center gap-1.5 pt-3 text-xs font-semibold text-accent hover:text-ink">{authEnabled ? "Sign in to open Director Studio" : "Open Director Studio"} <ArrowRight size={13} /></Link></div>
        </article>
      </div>
    </section>
  );
}
