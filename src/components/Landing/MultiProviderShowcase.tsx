import Link from "next/link";
import { ArrowRight, GitBranch, Layers3, Wallet } from "lucide-react";
import { MODELS } from "@/lib/registry";

const MODEL_FAMILIES = [...new Set(MODELS.filter((model) => model.kind !== "tool").map((model) => model.group))].slice(0, 8);

export function MultiProviderShowcase() {
  return (
    <section id="providers" className="relative z-10 w-full max-w-5xl scroll-mt-20">
      <div className="mx-auto mb-6 max-w-2xl text-center">
        <span className="text-[10px] font-semibold uppercase tracking-[.16em] text-accent">Choose · branch · compare</span>
        <h2 className="mt-2 text-2xl font-semibold sm:text-3xl">One workflow. Multiple AI providers. More creative control.</h2>
        <p className="mt-2 text-sm leading-relaxed text-mute">Build one graph, branch a shared prompt or input to different models, and keep the outputs together. No quality rankings or timing claims—just your results to review.</p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <article className="rounded-2xl border border-line bg-panel/80 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink"><Wallet size={16} className="text-emerald-300" />Choose a supported gateway</div>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="rounded-full border border-line bg-panel2 px-3 py-1.5 text-xs text-ink">Cheap.dev API</span>
            <span className="rounded-full border border-line bg-panel2 px-3 py-1.5 text-xs text-ink">Compatible A2E.ai API</span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-mute">Use your own provider token. Model availability and billing depend on the selected gateway.</p>
        </article>

        <article className="rounded-2xl border border-line bg-panel/80 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink"><Layers3 size={16} className="text-violet-300" />Pick from the current model registry</div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {MODEL_FAMILIES.map((family) => <span key={family} className="rounded-md border border-line/80 bg-panel2/70 px-2 py-1 text-[10px] text-mute">{family}</span>)}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-mute">Families shown come from registered image, video and audio models—not a promise that each is available through every gateway.</p>
        </article>

        <article className="rounded-2xl border border-line bg-panel/80 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink"><GitBranch size={16} className="text-sky-300" />Compare without losing context</div>
          <div className="mt-4 flex items-center gap-2 text-[10px]">
            <span className="rounded-lg border border-line bg-panel2 px-2.5 py-2 text-ink">Shared input</span>
            <span aria-hidden className="text-accent">↗ ↘</span>
            <span className="space-y-1"><span className="block rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-ink">Model A</span><span className="block rounded-lg border border-line bg-panel2 px-2.5 py-1.5 text-ink">Model B</span></span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-mute">Available cost estimates appear per model before a run when the provider has an exact supported price match. Unmatched requests remain unpriced.</p>
        </article>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
        <Link href="/demo?setup=compare-samples" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110">Explore a simulated comparison <ArrowRight size={14} /></Link>
        <Link href="/models" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-panel/80 px-4 py-2 text-xs font-semibold text-ink transition hover:bg-panel2">Browse registered models <ArrowRight size={14} /></Link>
      </div>
    </section>
  );
}
