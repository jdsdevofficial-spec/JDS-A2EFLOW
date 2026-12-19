import { existsSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import type { Metadata } from "next";
import { MODELS, modelCounts } from "@/lib/registry";
import { TEMPLATES as CANVAS_TEMPLATES } from "@/lib/templates";
import Showcase3D, { Aurora } from "@/components/Landing/Showcase3D";
import Stats from "@/components/Landing/Stats";
import Storyboard from "@/components/Landing/Storyboard";
import { HowItWorks } from "@/components/Landing/HowItWorks";
import { LandingHeader } from "@/components/Landing/Header";
import { HeroShot } from "@/components/HeroShot";
import { HappyWanBanner } from "@/components/Landing/HappyWanBanner";
import { heroStage } from "@/lib/heroShot";
import { ModelDirectory } from "@/components/ModelDirectory";
import { Testimonials } from "@/components/Testimonials";
import { LegalFooter } from "@/components/LegalFooter";
import { supabaseConfigured } from "@/lib/supabase/env";

export const metadata: Metadata = {
  title: "A2E Flow: node canvas for AI video, image and audio workflows",
  description:
    "A free visual canvas for video, image and audio workflows through Cheap.dev. Generation usage is billed separately by Cheap.dev.",
  openGraph: {
    title: "A2E Flow: node canvas for AI video, image and audio workflows",
    description:
      "Chain models like LEGO. See pre-run estimates and live Cheap.dev pricing. The canvas is free; API usage is billed separately.",
    url: "https://a2eflow-jdsdev.vercel.app",
    siteName: "A2E Flow",
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

const FEATURES = [
  {
    title: "Estimate before you run",
    body: "Every node shows a pre-run estimate and the run panel totals the scope. Check the live Cheap.dev USD catalog for the authoritative model price and billing unit.",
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
    body: "Generations run through Cheap.dev's media API gateway. Refresh, reopen, come back later — the canvas reattaches to the task and shows the result when it lands.",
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
    a: "Explore the demo without login. The main canvas needs a free account — no product purchase, subscription, or access code. Real generations are billed separately through your Cheap.dev API usage against its prepaid USD balance.",
  },
  {
    q: "Are generations free too?",
    a: "No. Real model runs use your Cheap.dev API token and are billed by Cheap.dev against your prepaid USD balance. Check the estimate before running and Cheap.dev's pricing catalog for current rates.",
  },
  {
    q: "Is my API key safe?",
    a: "It stays in your browser's local storage and is sent only to Cheap.dev's API host (cheap.dev). It never reaches our servers, and signing out wipes it from the browser. We literally cannot see it.",
  },
  {
    q: "What powers A2E Flow?",
    a: "A2E Flow is powered by A2E and Cheap.dev. You bring your own Cheap.dev API token; Cheap.dev's terms cover its API and billing.",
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
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" /> rendering via Cheap.dev…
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
    <main className="a2e-public-shell a2e-landing relative flex w-full flex-col items-center gap-12 px-5 pb-16 pt-20 sm:gap-16 sm:px-6 sm:pt-24">
      {/* The showcase IS the background: a 3D reel behind the whole page */}
      <Showcase3D
        models={MODELS.map((m) => ({
          name: m.name,
          kind: String(m.kind ?? "tool"),
          badge: m.badge ?? null,
          desc: m.desc ?? null,
        }))}
      />
      <LandingHeader authEnabled={authEnabled} />

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative z-10 flex w-full max-w-4xl flex-col items-center gap-5 text-center">
        <Aurora />
        <div className="relative z-10 flex w-full flex-col items-center gap-5">
          <HappyWanBanner />
          <span className="flex items-center gap-2 rounded-full border border-accent/40 bg-accent/10 px-3.5 py-1 text-[11px] font-medium text-ink">
            <i className="h-1.5 w-1.5 rounded-full bg-accent" />
            {counts.total} models · one canvas · your own API key
          </span>

          <h1 className="text-4xl font-bold leading-[1.08] tracking-tight sm:text-[3.4rem]">
            Compare three video models from one frame.
            <br />
            <span className="text-accent">See the USD estimate before running.</span>
          </h1>

          <p className="max-w-[60ch] text-pretty leading-relaxed text-mute">
            A visual node canvas for video, image and audio models through Cheap.dev.
            Wire outputs into inputs, estimate USD per node, and resume runs
            after a refresh.
          </p>

          <Stats counts={counts} />

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/demo?setup=compare-samples"
              className="rounded-xl bg-accent px-7 py-3 text-sm font-semibold text-white shadow-[0_10px_36px_-8px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0"
            >
              Open the compare setup →
            </Link>
            <Link
              href="/dashboard"
              className="rounded-xl border border-line bg-panel px-7 py-3 text-sm font-semibold text-ink transition hover:-translate-y-0.5 hover:bg-panel2 active:translate-y-0"
            >
              {authEnabled ? "Sign in to dashboard" : "Open dashboard"}
            </Link>
          </div>

          <p className="text-xs text-mute">
            Bring your own Cheap.dev API token — it stays in your browser.{" "}
            <strong className="font-medium text-ink">{authEnabled ? "The hosted build uses Supabase sign-in to sync your saves." : "Self-hosted mode needs no Supabase; saves stay in this browser."}</strong> Real generations are billed separately by Cheap.dev.
          </p>
        </div>
      </section>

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
            Cheap.dev against your prepaid USD balance. Estimates are shown before runs; check
            Cheap.dev for current prices.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <a href="https://cheap.dev/pricing" target="_blank" rel="noreferrer" className="rounded-xl border border-line px-5 py-2.5 text-sm font-medium text-ink transition hover:bg-panel2">Cheap.dev API pricing ↗</a>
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
