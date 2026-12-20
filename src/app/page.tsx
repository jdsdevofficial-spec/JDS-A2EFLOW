import { existsSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import type { Metadata } from "next";
import { MODELS, modelCounts } from "@/lib/registry";
import { TEMPLATES as CANVAS_TEMPLATES } from "@/lib/templates";
import Showcase3D, { Aurora } from "@/components/Landing/Showcase3D";
import Storyboard from "@/components/Landing/Storyboard";
import { WorkflowShowcase } from "@/components/Landing/WorkflowShowcase";
import { WorkflowTutorial } from "@/components/Landing/WorkflowTutorial";
import { HowItWorks } from "@/components/Landing/HowItWorks";
import { LandingHeader } from "@/components/Landing/Header";
import { HeroShot } from "@/components/HeroShot";
import { HappyWanBanner } from "@/components/Landing/HappyWanBanner";
import { heroStage } from "@/lib/heroShot";
import { ModelDirectory } from "@/components/ModelDirectory";
import { Testimonials } from "@/components/Testimonials";
import { LegalFooter } from "@/components/LegalFooter";
import { supabaseConfigured } from "@/lib/supabase/env";
import { Check } from "lucide-react";

export const metadata: Metadata = {
  title: "A2E Flow — Build connected AI media workflows",
  description:
    "Create video, image and audio workflows in one visual studio. Compare models, preview live USD estimates and keep every result together.",
  openGraph: {
    title: "A2E Flow — Build connected AI media workflows",
    description:
      "One visual studio for AI video, image and audio. Connect Cheap.dev or A2E.ai API access, compare outputs and review available pricing before running.",
    url: "https://a2eflow-jdsdev.vercel.app",
    siteName: "A2E Flow",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

const FEATURES = [
  {
    title: "Estimate before you run",
    body: "Cheap.dev requests show live USD estimates when its catalog has an exact price and billing-unit match. Direct A2E.ai requests use published credit rates only for exact supported variants; unsupported requests stay unpriced. Named profiles may optionally show an approximate USD equivalent using a rate entered by the user.",
    proof: "Pre-run estimate per node and per run",
    visual: "cost",
  },
  {
    title: "Output of one model feeds the next",
    body: "Prompt into an image model, wire that frame into a video model, voice it with TTS. One graph, no copy-pasting URLs between forms.",
    proof: "Wires carry media types between any models",
    visual: "chain",
  },
  {
    title: "Compare models without re-learning each UI",
    body: "One image into three video models, side by side, with an estimate for each. Pick the winner instead of re-prompting in a different tab.",
    proof: "Branch one output into many models at once",
    visual: "chain",
  },
  {
    title: "Close the tab. Your render keeps going.",
    body: "Generations run through your selected Cheap.dev or compatible A2E.ai API. Refresh, reopen, come back later — the canvas reattaches to the task and shows the result when it lands.",
    proof: "Runs resume automatically after a refresh",
    visual: "resume",
  },
  {
    title: "Start from a working graph in one click",
    body: "Starter templates cover the common jobs: image → video, text → image → video, multi-reference video, model comparison, a talking presenter, and the full A2E chain to 4K.",
    proof: `${CANVAS_TEMPLATES.filter((t) => t.id !== "blank").length} templates, fully editable`,
    visual: "templates",
  },
  {
    title: "Run one node, a branch, or everything",
    body: "Group nodes into frames and run just that part — or chain frames into a pipeline. The scope is shown with its cost before you press anything.",
    proof: "Frame-level run scopes with pre-run totals",
    visual: "scope",
  },
  {
    title: "Every file in one place",
    body: "Generated images, videos and audio land in one downloads shelf with previews — nothing scattered across tabs and API dashboards.",
    proof: "Results shelf with previews and downloads",
    visual: "results",
  },
] as const;

const TEMPLATES = [
  { name: "A2E starter · image → video", desc: "Prompt into A2E Image, then animate the frame with A2E Video." },
  { name: "Text → Image → Video", desc: "Key frame with Nano Banana Pro, animate it with Kling 3.0." },
  { name: "Seedance 2.5 · multi-reference", desc: "Reference mode with image, video and audio sets." },
  { name: "Compare video models", desc: "One image, three video models, one shared prompt." },
  { name: "Talking presenter", desc: "Script → TTS voice → a portrait that speaks it." },
  { name: "A2E chain · image → video → 4K upscale", desc: "A2E Image v3 → A2E Video v2 → AI Upscale V2, end to end." },
];

const FAQ = [
  {
    q: "What does A2E Flow cost?",
    a: "Explore the demo without login. The main canvas needs a free account — no product purchase, subscription, or access code. Real generations are billed separately by the selected API provider.",
  },
  {
    q: "Are generations free too?",
    a: "No. Real model runs require a token for Cheap.dev or compatible A2E.ai API access and are billed by that provider. A2E Flow shows live USD estimates for matched Cheap.dev requests and published credits for exact supported A2E requests; unsupported A2E variants stay unpriced.",
  },
  {
    q: "Is my API key safe?",
    a: "Plaintext API keys stay in your browser and are sent only to the selected provider. Workflow exports contain profile IDs, not keys. If you opt into account backup, the browser sends only an encrypted profile payload to Supabase; we cannot see the keys in plaintext.",
  },
  {
    q: "What powers A2E Flow?",
    a: "A2E Flow supports Cheap.dev by default and compatible A2E.ai API access. You provide your own token, and the selected provider's terms cover API usage and billing.",
  },
];

function FeatureVisual({ kind }: { kind: string }) {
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
  if (kind === "templates") {
    return (
      <div className="w-full space-y-1">
        {TEMPLATES.slice(0, 3).map((t) => (
          <div key={t.name} className="rounded-lg border border-line bg-panel2 px-3 py-1.5 text-[11px] text-ink">
            {t.name}
          </div>
        ))}
        <div className="text-center text-[10px] text-mute">+ {TEMPLATES.length - 3} more</div>
      </div>
    );
  }
  if (kind === "scope") {
    return (
      <div className="rounded-xl border border-line bg-panel2 px-4 py-3 text-[11px]">
        <div className="text-ink">Run scope</div>
        <div className="mt-1.5 space-y-1 text-mute">
          <div>▸ frame 1 only</div>
          <div>▸ frames 1 + 2</div>
          <div>▸ the whole workflow</div>
        </div>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-2">
      {["/showcase/sample-1.jpg", "/showcase/sample-2.jpg"].map((src) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt="Sample result thumbnail" className="h-20 w-full rounded-lg object-cover" loading="lazy" />
      ))}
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
  const counts = modelCounts();
  const authEnabled = supabaseConfigured();

  return (
    <main className="a2e-public-shell a2e-landing relative flex w-full flex-col items-center gap-14 px-4 pb-16 pt-20 sm:gap-20 sm:px-6 sm:pt-24">
      {/* The showcase IS the background: a 3D reel behind the whole page */}
      <Showcase3D
        models={MODELS.map((m) => ({
          id: m.id,
          name: m.name,
          kind: String(m.kind ?? "tool"),
          badge: m.badge ?? null,
          desc: m.desc ?? null,
        }))}
      />
      <LandingHeader authEnabled={authEnabled} />

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative z-10 grid w-full max-w-6xl items-center gap-9 pt-4 lg:grid-cols-[.78fr_1.22fr] lg:gap-10 lg:pt-8">
        <div className="relative flex flex-col items-start gap-5 text-left">
          <Aurora />
          <div className="relative z-10 flex flex-col items-start gap-5">
            <HappyWanBanner />
            <span className="inline-flex items-center gap-2 rounded-full border border-accent/35 bg-accent/10 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[.13em] text-ink sm:text-[10px]">
              <i className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_12px_var(--c-accent)]" />
              {counts.total} models · one visual studio
            </span>

            <h1 className="max-w-[14ch] text-[2.6rem] font-semibold leading-[.99] tracking-[-.065em] text-ink sm:text-6xl xl:text-[4.35rem]">
              Make your next idea <span className="bg-gradient-to-r from-violet-300 via-fuchsia-300 to-cyan-200 bg-clip-text text-transparent">move.</span>
            </h1>
            <p className="max-w-[46ch] text-[13px] leading-6 text-mute sm:text-sm sm:leading-7">
              Build AI video, image and audio workflows in one connected canvas. Compare models, see live USD estimates before you run, and keep every result together.
            </p>

            <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto">
              <Link href="/demo?setup=compare-samples" className="group inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3 text-[11px] font-semibold text-white shadow-[0_12px_34px_-12px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 sm:px-5 sm:text-xs">
                Try the interactive demo <span className="transition-transform group-hover:translate-x-0.5">→</span>
              </Link>
              <Link href="/dashboard" className="inline-flex items-center justify-center rounded-xl border border-line bg-panel/80 px-5 py-3 text-[11px] font-semibold text-ink transition hover:border-accent/35 hover:bg-panel2 sm:text-xs">
                {authEnabled ? "Open your studio" : "Start creating"}
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-[9px] text-mute sm:text-[10px]">
              <span className="inline-flex items-center gap-1.5"><Check className="text-emerald-300" size={12} />Free canvas access</span>
              <span className="hidden h-3 w-px bg-line sm:block" />
              <span className="inline-flex items-center gap-1.5"><Check className="text-emerald-300" size={12} />API tokens stay in your browser</span>
              <span className="hidden h-3 w-px bg-line sm:block" />
              <span className="inline-flex items-center gap-1.5"><Check className="text-emerald-300" size={12} />No A2E subscription</span>
            </div>
            <p className="max-w-[52ch] text-[9px] leading-4 text-mute/80">Explore without signing in. Real generations are billed by Cheap.dev or your connected A2E.ai API account; check the selected provider&apos;s rates before you run.</p>
          </div>
        </div>

        <WorkflowShowcase />
      </section>

      <WorkflowTutorial />

      {/* ── Demo ─────────────────────────────────────────────── */}
      <section id="demo" className="relative z-10 flex w-full max-w-4xl scroll-mt-20 flex-col items-center gap-6">
        <div className="text-center">
          <h2 className="text-2xl font-semibold">See how it works — 12 seconds, no sign-up</h2>
          <p className="mt-1.5 text-sm text-mute">
            Wire a prompt into models and watch the estimate appear before anything
            runs. Or load a ready-made setup — prompts written, sample images and a
            sample video already on the nodes. Then{" "}
            <Link href="/demo" className="underline underline-offset-2 hover:text-ink">open the demo canvas</Link> and try it yourself — running for real happens in your own canvas.
          </p>
        </div>
        <Storyboard />
        {hero !== "none" && <HeroShot initial={hero} />}
        <div className="w-full max-w-md rounded-2xl border border-line bg-panel/80 p-4 text-left">
          <p className="text-xs font-semibold text-ink">What you&apos;ll do in the demo — 30 seconds</p>
          <ul className="mt-2 space-y-1.5 text-xs text-mute">
            <li className="flex gap-2"><span className="text-accent">✓</span>Load a ready-made setup — prompts and sample media already on the nodes.</li>
            <li className="flex gap-2"><span className="text-accent">✓</span>Watch the pre-run cost appear as you wire nodes together.</li>
            <li className="flex gap-2"><span className="text-accent">✓</span>Press Run to watch it work — simulated here. Take it to your own canvas when you are ready, and runs are real.</li>
          </ul>
        </div>
        <Link
          href="/demo"
          className="rounded-xl bg-accent px-6 py-2.5 text-sm font-semibold text-white shadow-[0_10px_36px_-8px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0"
        >
          Open the demo canvas →
        </Link>
        <Link href="/models" className="text-sm font-medium text-accent underline underline-offset-4 hover:text-ink">Run a single model in its own workspace →</Link>
      </section>

      {/* ── Features ─────────────────────────────────────────── */}
      <section id="features" className="relative z-10 flex w-full max-w-4xl scroll-mt-20 flex-col gap-8">
        <h2 className="text-center text-2xl font-semibold">What you get, not what it is</h2>
        {FEATURES.map((f, i) => (
          <div
            key={f.title}
            className={`flex flex-col items-center gap-6 rounded-2xl border border-line bg-panel/80 p-6 sm:flex-row ${i % 2 ? "sm:flex-row-reverse" : ""}`}
          >
            <div className="flex-1">
              <h3 className="text-lg font-semibold text-ink">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-mute">{f.body}</p>
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11px] text-emerald-300">
                ✓ {f.proof}
              </p>
            </div>
            <div className="flex w-full max-w-[280px] shrink-0 justify-center">
              <FeatureVisual kind={f.visual} />
            </div>
          </div>
        ))}
      </section>

      {/* ── Templates ────────────────────────────────────────── */}
      <Testimonials />

      <section id="templates" className="relative z-10 flex w-full max-w-4xl scroll-mt-20 flex-col items-center gap-5">
        <div className="text-center">
          <h2 className="text-2xl font-semibold">Start from a working graph</h2>
          <p className="mt-1.5 text-sm text-mute">
            Six featured templates — one click away and fully editable. The canvas
            carries all {CANVAS_TEMPLATES.filter((t) => t.id !== "blank").length}.
          </p>
        </div>
        <div className="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {TEMPLATES.map((t) => (
            <div key={t.name} className="rounded-xl border border-line bg-panel/80 p-4 text-left">
              <div className="text-sm font-semibold text-ink">{t.name}</div>
              <div className="mt-1 text-xs leading-relaxed text-mute">{t.desc}</div>
            </div>
          ))}
          <div className="flex items-center justify-center rounded-xl border border-dashed border-accent/40 bg-accent/5 p-4 text-center text-xs text-ink">
            <Link href="/demo" className="underline underline-offset-2 hover:text-ink">
              Try them all on the demo canvas →
            </Link>
          </div>
        </div>
      </section>

      {/* ── How it works — the eight-step manual, below the examples ── */}
      <HowItWorks />

      {/* ── API usage costs ───────────────────────────────────── */}
      <ModelDirectory />

      <section id="pricing" className="relative z-10 flex w-full max-w-2xl scroll-mt-20 flex-col items-center gap-5">
        <h2 className="text-2xl font-semibold">Free canvas. Separate API usage costs.</h2>
        <div className="w-full rounded-2xl border border-line bg-panel/90 p-7 text-center">
          <p className="text-sm leading-relaxed text-mute">
            <strong className="font-medium text-ink">Demo without login.</strong>{" "}
            <strong className="font-medium text-ink">A free account</strong> saves your work and runs
            real generations — no product purchase, subscription, or access code.{" "}
            <strong className="font-medium text-ink">API usage is billed separately</strong> by
            your selected API provider. Cheap.dev&apos;s live USD catalog powers estimates for Cheap.dev
            requests; direct A2E.ai requests use published credits only for exact supported variants, otherwise they stay unpriced.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/pricing" className="rounded-xl border border-accent/40 bg-accent/10 px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-accent/15">View live USD rates →</Link>
            <a href="https://cheap.dev/pricing" target="_blank" rel="noreferrer" className="rounded-xl border border-line px-5 py-2.5 text-sm font-medium text-ink transition hover:bg-panel2">Manage Cheap.dev balance ↗</a>
            <Link href="/dashboard" className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white">{authEnabled ? "Sign in to dashboard" : "Open dashboard"}</Link>
          </div>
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
