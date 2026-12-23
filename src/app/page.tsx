import { existsSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import type { Metadata } from "next";
import { getDef, MODELS } from "@/lib/registry";
import { TEMPLATES as CANVAS_TEMPLATES } from "@/lib/templates";
import Storyboard from "@/components/Landing/Storyboard";
import { WorkflowShowcase } from "@/components/Landing/WorkflowShowcase";
import { WorkflowTutorial } from "@/components/Landing/WorkflowTutorial";
import { LandingHeader } from "@/components/Landing/Header";
import { ResultsGallery } from "@/components/Landing/ResultsGallery";
import { ModelImageGallery } from "@/components/Landing/ModelImageGallery";
import { HeroShot } from "@/components/HeroShot";
import { heroStage } from "@/lib/heroShot";
import { ModelDirectory } from "@/components/ModelDirectory";
import { LegalFooter } from "@/components/LegalFooter";
import { supabaseConfigured } from "@/lib/supabase/env";
import { Check } from "lucide-react";

export const metadata: Metadata = {
  title: "A2EFlow — Build connected AI media workflows",
  description:
    "Create connected image, video and audio workflows, explore registered models and review available provider estimates before real runs.",
  openGraph: {
    title: "A2EFlow — Build connected AI media workflows",
    description:
      "One visual studio for AI video, image and audio. Connect Cheap.dev or compatible A2E.ai API access, compare outputs and review available pricing before running.",
    url: "https://a2eflow-jdsdev.vercel.app",
    siteName: "A2EFlow",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

const FEATURES = [
  {
    title: "Connected creative workflows",
    body: "Connect prompts, media, image and video models, and tools in one editable graph. Pass outputs directly into the next step instead of moving files between forms.",
    proof: "Typed connections across image, video, audio and text",
    visual: "chain",
  },
  {
    title: "Compare models side by side",
    body: "Branch a shared prompt or reference into multiple models, review each result, then continue from the one you prefer.",
    proof: "Parallel branches from one workflow input",
    visual: "compare",
  },
  {
    title: "See available costs before a run",
    body: "Cheap.dev estimates use an exact live USD catalog match. A2E estimates use published credits for exact supported requests; unmatched requests stay unpriced instead of guessed.",
    proof: "Estimates appear before you run",
    visual: "cost",
  },
  {
    title: "Keep runs and results together",
    body: "Workflows save to your browser and, when configured, your account. Reattach to eligible in-progress tasks and find completed media in the workflow and results shelf.",
    proof: "Reusable graphs, recoverable tasks, collected outputs",
    visual: "resume",
  },
] as const;

const FEATURED_RECIPE_CONFIG = [
  { id: "t2i2v", preset: "text-image-video-sample", flow: "Prompt → image → video", media: "Video" },
  { id: "compare", preset: "compare-samples", flow: "One image + prompt → parallel videos", media: "Video comparison" },
  { id: "seedance-multiref", preset: "multiref-samples", flow: "Image, video + audio references → video", media: "Video" },
  { id: "presenter", preset: "presenter-sample", flow: "Script + portrait → voice + video", media: "Audio + video" },
  { id: "edit-chain", preset: "edit-chain-sample", flow: "Source image → edit → upscale → motion", media: "Image + video" },
  { id: "a2e-chain", preset: "a2e-chain-actual", flow: "Prompt → image → video → 4K upscale", media: "Image + video" },
] as const;

const SHOWCASE_MODEL_IDS = new Set(["kling-3.0", "seedance-2.5", "a2e-image", "a2e-video", "upscale"]);
const SHOWCASE_MODEL_NAMES = Object.fromEntries(
  MODELS.filter((model) => SHOWCASE_MODEL_IDS.has(model.id)).map((model) => [model.id, model.name]),
);

const TEMPLATES = FEATURED_RECIPE_CONFIG.flatMap((recipe) => {
  const template = CANVAS_TEMPLATES.find((item) => item.id === recipe.id);
  if (!template) return [];
  const workflow = template.build();
  const models = [...new Set(workflow.nodes
    .filter((node) => node.type === "model")
    .map((node) => getDef(String(node.data.modelId ?? ""))?.name)
    .filter((name): name is string => Boolean(name)))];
  const steps = workflow.nodes.filter((node) => !["note", "frame", "preview"].includes(String(node.type))).length;
  return [{ ...recipe, template, models, steps }];
});

const FAQ = [
  {
    q: "What does A2EFlow cost?",
    a: "Explore the demo without login. The main canvas needs a free account, but no purchase or redeem code. Bring your own provider token, or redeem an optional owner-issued code for a limited shared API budget. Provider charges still apply; shared-code limits use estimates.",
  },
  {
    q: "Are generations free too?",
    a: "No. Real model runs require a token for Cheap.dev or compatible A2E.ai API access and are billed by that provider. A2EFlow shows live USD estimates for matched Cheap.dev requests and published credits for exact supported A2E requests; unsupported A2E variants stay unpriced.",
  },
  {
    q: "Is my API key safe?",
    a: "Plaintext API keys stay in your browser and are sent only to the selected provider. Workflow exports contain profile IDs, not keys. If you opt into account backup, the browser sends only an encrypted profile payload to Supabase; we cannot see the keys in plaintext.",
  },
  {
    q: "What powers A2EFlow?",
    a: "A2EFlow supports Cheap.dev by default and compatible A2E.ai API access. You provide your own token, and the selected provider's terms cover API usage and billing.",
  },
];

function FeatureVisual({ kind }: { kind: "cost" | "chain" | "compare" | "resume" }) {
  if (kind === "cost") {
    return (
      <div className="flex flex-col items-center gap-2">
        <div className="rounded-xl border border-line bg-panel2 px-4 py-3 text-center">
          <div className="text-[10px] uppercase tracking-wider text-mute">A2E Video</div>
          <div className="mt-1 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-white">≈ cost estimate</div>
        </div>
        <div className="rounded-lg border border-line bg-panel2 px-3 py-1.5 text-[11px] text-mute">
          Run scope total shown before pressing Run
        </div>
      </div>
    );
  }
  if (kind === "chain") {
    return (
      <div className="flex items-center gap-2 text-[11px]">
        {["Prompt", "Image", "Video"].map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <span className="rounded-lg border border-line bg-panel2 px-3 py-2 font-medium text-ink">{s}</span>
            {i < 2 && <span className="text-accent">→</span>}
          </div>
        ))}
      </div>
    );
  }
  if (kind === "compare") {
    return (
      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 text-[10px]">
        <span className="rounded-lg border border-line bg-panel2 px-2 py-2 text-center">Shared prompt</span>
        <span aria-hidden className="text-accent">↗ ↘</span>
        <span className="space-y-1"><span className="block rounded-lg border border-line bg-panel2 px-2 py-1.5 text-center">Model A</span><span className="block rounded-lg border border-line bg-panel2 px-2 py-1.5 text-center">Model B</span></span>
      </div>
    );
  }
  if (kind === "resume") {
    return (
      <div className="rounded-xl border border-line bg-panel2 px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-ink">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> rendering via your API provider…
        </div>
        <div className="mt-2 text-[10px] text-mute">tab closed · reopened · task reattached ✓</div>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-line bg-panel2 px-4 py-3">
      <div className="flex items-center gap-2 text-xs text-ink">
        <span className="h-2 w-2 rounded-full bg-emerald-400" /> saved workflow · results together
      </div>
      <div className="mt-2 text-[10px] text-mute">Reopen the graph and continue from its outputs.</div>
    </div>
  );
}

export default async function Home() {
  // Decided at build time from the files that ship with the deployment: when no
  // hero media exists the block renders at all, never an empty box.
  const hero = heroStage(
    existsSync(join(process.cwd(), "public/showcase/canvas-hero.mp4")),
    existsSync(join(process.cwd(), "public/showcase/canvas-hero.png")),
  );
  const authEnabled = supabaseConfigured();

  return (
    <main className="a2e-public-shell a2e-landing relative flex w-full flex-col items-center gap-10 px-4 pb-16 pt-20 sm:gap-14 sm:px-6 sm:pt-24">
      <LandingHeader authEnabled={authEnabled} />

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative z-10 grid w-full max-w-6xl items-center gap-9 pt-4 lg:grid-cols-[.78fr_1.22fr] lg:gap-10 lg:pt-8">
        <div className="relative flex flex-col items-start gap-5 text-left">
          <div className="relative z-10 flex flex-col items-start gap-5">
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.18em] text-accent">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" /> The connected AI creative studio
            </span>

            <h1 className="max-w-[13ch] text-[2.8rem] font-semibold leading-[.96] tracking-[-.07em] text-ink sm:text-6xl xl:text-[4.5rem]">
              A creative pipeline, not another prompt box.
            </h1>
            <p className="max-w-[48ch] text-sm leading-6 text-mute sm:text-[15px] sm:leading-7">
              Connect prompts, images, video and audio models on one visual canvas. Compare providers, see available estimates before a run, and turn the result into your next step.
            </p>

            <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
              <Link href="/demo?setup=compare-samples" className="group inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent sm:w-auto px-5 py-3 text-[11px] font-semibold text-white shadow-[0_12px_34px_-12px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 sm:px-5 sm:text-xs">
                Try the demo <span className="transition-transform group-hover:translate-x-0.5">→</span>
              </Link>
              <Link href="/dashboard" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-line bg-panel/80 sm:w-auto px-5 py-3 text-[11px] font-semibold text-ink transition hover:border-accent/35 hover:bg-panel2 sm:text-xs">
                {authEnabled ? "Create your free account" : "Open your studio"}
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-[10px] text-mute sm:text-[11px]">
              <span className="inline-flex items-center gap-1.5"><Check className="text-emerald-300" size={12} />Free canvas access</span>
              <span className="hidden h-3 w-px bg-line sm:block" />
              <span className="inline-flex items-center gap-1.5"><Check className="text-emerald-300" size={12} />API tokens stay in your browser</span>
              <span className="hidden h-3 w-px bg-line sm:block" />
              <span className="inline-flex items-center gap-1.5"><Check className="text-emerald-300" size={12} />No A2E subscription</span>
              <span className="inline-flex items-center gap-1.5"><Check className="text-emerald-300" size={12} />Demo runs are simulated</span>
            </div>
            <p className="max-w-[52ch] text-[9px] leading-4 text-mute/80">Explore without signing in. Real generations are billed by Cheap.dev or your connected A2E.ai API account; check the selected provider&apos;s rates before you run.</p>
          </div>
        </div>

        <div className="relative">
          <div className="absolute -inset-3 rounded-[2rem] bg-accent/10 blur-2xl" aria-hidden="true" />
          <WorkflowShowcase modelNames={SHOWCASE_MODEL_NAMES} />
          <div className="relative mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel/90 px-4 py-3 text-[10px]">
            <span className="font-semibold uppercase tracking-[.16em] text-mute">One canvas · many model paths</span>
            <span className="inline-flex items-center gap-1.5 text-accent"><Check size={12} /> Estimates before you run</span>
          </div>
        </div>
      </section>

      {/* ── Demo ─────────────────────────────────────────────── */}
      <section id="demo" className="relative z-10 flex w-full max-w-4xl scroll-mt-20 flex-col items-center gap-6">
        <div className="text-center">
          <h2 className="text-2xl font-semibold">See how A2EFlow works</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-mute">
            Open a ready-made graph with sample prompts and media. Connect the nodes, inspect the available estimate, and try a simulated run before moving to your own canvas.
          </p>
        </div>
        <Storyboard />
        {hero !== "none" && <HeroShot initial={hero} />}
        <Link
          href="/demo"
          className="rounded-xl bg-accent px-6 py-2.5 text-sm font-semibold text-white shadow-[0_10px_36px_-8px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0"
        >
          Open the demo canvas →
        </Link>
        <Link href="/models" className="text-sm font-medium text-accent underline underline-offset-4 hover:text-ink">Run a single model in its own workspace →</Link>
      </section>

      <section id="drive-showcases" className="relative z-10 w-full max-w-5xl scroll-mt-20">
        <ModelImageGallery />
      </section>

      <WorkflowTutorial />
      <ResultsGallery />

      {/* ── Features ─────────────────────────────────────────── */}
      <section id="why-a2eflow" aria-labelledby="why-a2eflow-title" className="relative z-10 flex w-full max-w-5xl scroll-mt-20 flex-col gap-5">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-accent">Why A2EFlow</p>
          <h2 id="why-a2eflow-title" className="mt-2 text-2xl font-semibold sm:text-3xl">From one idea to a connected workflow.</h2>
          <p className="mt-2 text-sm leading-relaxed text-mute">Create, compare, and continue without splitting your work across disconnected tools.</p>
        </div>
        <div className="grid w-full gap-3 sm:grid-cols-2">
          {FEATURES.map((f) => (
            <article key={f.title} className="flex min-h-[190px] flex-col justify-between gap-5 rounded-2xl border border-line bg-panel/80 p-5 sm:p-6">
              <div>
                <h3 className="text-base font-semibold text-ink">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-mute">{f.body}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line/70 pt-4">
                <p className="inline-flex items-center gap-1.5 text-[10px] text-emerald-300"><Check size={12} />{f.proof}</p>
                <div className="flex min-w-0 justify-center"><FeatureVisual kind={f.visual} /></div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ── Templates ────────────────────────────────────────── */}
      <section id="templates" className="relative z-10 flex w-full max-w-4xl scroll-mt-20 flex-col items-center gap-5">
        <div className="text-center">
          <h2 className="text-2xl font-semibold">Start from a real workflow recipe</h2>
          <p className="mt-1.5 text-sm text-mute">
            These six editable recipes come from the template registry. Open one in the simulated demo; use your studio for live provider runs.
          </p>
        </div>
        <div className="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TEMPLATES.map((t) => (
            <article key={t.template.id} className="flex min-w-0 flex-col rounded-xl border border-line bg-panel/80 p-4 text-left">
              <h3 className="text-sm font-semibold text-ink">{t.template.name}</h3>
              <p className="mt-1 text-xs leading-relaxed text-mute">{t.template.desc}</p>
              <div className="mt-3 rounded-lg border border-line/70 bg-panel2/70 p-2.5">
                <p className="text-[8px] font-semibold uppercase tracking-wider text-mute">Workflow path · schematic</p>
                <p className="mt-1 text-[10px] leading-relaxed text-ink">{t.flow}</p>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 text-[9px]">
                <span className="rounded-full bg-field px-2 py-1 text-mute">{t.media}</span>
                <span className="rounded-full bg-field px-2 py-1 text-mute">{t.steps} workflow steps</span>
              </div>
              <p className="mt-2 min-h-8 text-[10px] leading-4 text-mute">Models: {t.models.length ? t.models.join(" · ") : "No model nodes"}</p>
              <Link href={`/demo?setup=${t.preset}`} className="mt-3 inline-flex min-h-10 items-center justify-center rounded-lg border border-accent/30 bg-accent/10 px-3 text-xs font-semibold text-ink transition hover:bg-accent/20">
                Open this template in demo →
              </Link>
            </article>
          ))}
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-accent/40 bg-accent/5 p-4 text-center text-xs text-ink">
            <p>Want a different graph?</p>
            <Link href="/demo" className="mt-2 underline underline-offset-2 hover:text-ink">Browse all demo setups →</Link>
          </div>
        </div>
      </section>

      <section id="guide" className="relative z-10 flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-panel/70 px-5 py-4">
        <div><h2 className="text-sm font-semibold text-ink">Want the full setup guide?</h2><p className="mt-1 text-xs text-mute">Read the step-by-step guide for API profiles, templates, wiring and troubleshooting.</p></div>
        <a href="https://github.com/jdsdevofficial-spec/JDS-A2EFLOW/blob/main/docs/GETTING-STARTED.md" className="inline-flex min-h-10 items-center rounded-lg border border-line px-3 text-xs font-semibold text-ink hover:bg-panel2">Read Getting Started ↗</a>
      </section>

      {/* ── API usage costs ───────────────────────────────────── */}
      <ModelDirectory />

      <section id="pricing" aria-labelledby="pricing-title" className="relative z-10 flex w-full max-w-5xl scroll-mt-20 flex-col items-center gap-5">
        <div className="max-w-2xl text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-accent">Simple access · transparent usage</p>
          <h2 id="pricing-title" className="mt-2 text-2xl font-semibold sm:text-3xl">Free canvas. You control your provider spend.</h2>
          <p className="mt-2 text-sm leading-relaxed text-mute">Explore first, connect your own API access when you are ready, and review supported estimates before real runs.</p>
        </div>
        <div className="grid w-full gap-3 md:grid-cols-3">
          <article className="rounded-2xl border border-line bg-panel/80 p-5">
            <p className="text-xs font-semibold text-accent">01 · Access</p>
            <h3 className="mt-2 text-base font-semibold text-ink">Start for free</h3>
            <p className="mt-2 text-sm leading-relaxed text-mute">Explore the simulated demo without logging in. A free account lets you save and use your own canvas.</p>
          </article>
          <article className="rounded-2xl border border-line bg-panel/80 p-5">
            <p className="text-xs font-semibold text-accent">02 · Provider</p>
            <h3 className="mt-2 text-base font-semibold text-ink">Bring your API access</h3>
            <p className="mt-2 text-sm leading-relaxed text-mute">Connect Cheap.dev or compatible A2E.ai API access. Real generation charges are billed by the selected provider, not by the A2EFlow canvas.</p>
          </article>
          <article className="rounded-2xl border border-line bg-panel/80 p-5">
            <p className="text-xs font-semibold text-accent">03 · Estimates</p>
            <h3 className="mt-2 text-base font-semibold text-ink">Check before you run</h3>
            <p className="mt-2 text-sm leading-relaxed text-mute">Cheap.dev uses live USD catalog matches. A2E uses published credits for exact supported requests; unmatched requests remain unpriced rather than guessed.</p>
          </article>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/pricing" className="inline-flex min-h-11 items-center rounded-xl border border-accent/40 bg-accent/10 px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-accent/15">View pricing details →</Link>
          <a href="https://cheap.dev/pricing" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-xl border border-line px-5 py-2.5 text-sm font-medium text-ink transition hover:bg-panel2">Cheap.dev pricing ↗</a>
          <Link href="/dashboard" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white">{authEnabled ? "Open your dashboard" : "Open your studio"}</Link>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────── */}
      <section id="faq" className="relative z-10 flex w-full max-w-2xl scroll-mt-20 flex-col gap-3">
        <h2 className="text-center text-2xl font-semibold">Questions, answered straight</h2>
        {FAQ.map((f) => (
          <details key={f.q} className="group rounded-xl border border-line bg-panel/80 px-5 py-3.5">
            <summary className="cursor-pointer list-none text-sm font-semibold text-ink">
              {f.q}
              <span className="float-right text-mute transition group-open:rotate-45">＋</span>
            </summary>
            <p className="mt-2.5 text-sm leading-relaxed text-mute">{f.a}</p>
          </details>
        ))}
      </section>

      {/* ── Final CTA ────────────────────────────────────────── */}
      <section className="relative z-10 flex flex-col items-center gap-4 text-center">
        <h2 className="text-2xl font-semibold">Start with a prompt. End with a video.</h2>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/demo"
            className="rounded-xl bg-accent px-7 py-3 text-sm font-semibold text-white shadow-[0_10px_36px_-8px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0"
          >
            Try the demo canvas
          </Link>
          <Link
            href="/dashboard"
            className="rounded-xl border border-line bg-panel px-7 py-3 text-sm font-semibold text-ink transition hover:-translate-y-0.5 hover:bg-panel2 active:translate-y-0"
          >
            {authEnabled ? "Sign in to dashboard" : "Open dashboard"}
          </Link>
        </div>
      </section>

      <div className="relative z-10 w-full max-w-5xl">
        <LegalFooter />
      </div>
    </main>
  );
}
