import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, AudioLines, Box, ChevronRight, Clapperboard, Compass, Image as ImageIcon, Layers3, LockKeyhole, Play, Sparkles, UserRound, WandSparkles, Zap } from "lucide-react";
import { MODELS } from "@/lib/registry";
import { DashboardShowcase } from "@/components/DashboardShowcase";
import { supabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const creationModes = [
  { href: "/canvas", title: "Build a workflow", sub: "Flagship · visual node canvas", cta: "Open workflow canvas", image: "/showcase/canvas-hero.png", icon: Layers3, accent: "from-violet-950/95 via-slate-950/25" },
  { href: "/models", title: "Create with a model", sub: "Image · Video · Audio", cta: "Start with one model", image: "/showcase/sample-4.jpg", icon: WandSparkles, accent: "from-fuchsia-950/95 via-violet-950/25" },
  { href: "/canvas?studio=previz", title: "Plan a scene", sub: "3D Previz studio", cta: "Launch studio", image: "/showcase/sample-1.jpg", icon: Box, accent: "from-amber-950/95 via-amber-950/25" },
];

const inspiration = [
  { title: "Fire above the forgotten peaks", type: "Cinematic video", model: "seedance-2.0", image: "/showcase/sample-1.jpg", tone: "CINEMATIC" },
  { title: "A world between dusk and night", type: "Image generation", model: "happy-wan", image: "/showcase/sample-2.jpg", tone: "WORLD BUILDING" },
  { title: "Quiet luxury, made tangible", type: "Product image", model: "kling-3.0", image: "/showcase/sample-3.jpg", tone: "PRODUCT" },
  { title: "Golden-hour portrait study", type: "Image to video", model: "seedance-2.0", image: "/showcase/sample-4.jpg", tone: "PORTRAIT" },
];

export default async function DashboardPage() {
  let email: string | null = null;
  if (supabaseConfigured()) {
    try { const supabase = await createClient(); const { data } = await supabase.auth.getUser(); email = data.user?.email ?? null; }
    catch { /* Account details are optional; middleware handles access. */ }
  }
  const firstName = email?.split("@")[0]?.split(/[._-]/)[0];
  const featured = MODELS.filter((model) => ["happy-wan", "kling-3.0", "seedance-2.0"].includes(model.id)).slice(0, 3);
  const modelCount = MODELS.length;

  return <main className="min-h-screen bg-[#0d0e11] text-white selection:bg-violet-400/30">
    <header className="sticky top-0 z-30 border-b border-white/[.07] bg-[#0d0e11]/90 backdrop-blur-xl">
      <div className="mx-auto flex h-[68px] max-w-[1440px] items-center gap-8 px-5 lg:px-10">
        <Link href="/dashboard" className="flex shrink-0 items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-[10px] bg-gradient-to-br from-violet-400 to-fuchsia-600 text-white shadow-[0_0_24px_-6px_rgba(167,139,250,.7)]"><Sparkles size={16}/></span><span className="text-[13px] font-bold tracking-[.12em]">A2E <span className="text-white/45">STUDIO</span></span></Link>
        <nav className="hidden items-center gap-6 text-[12px] text-white/55 md:flex"><Link href="/models" className="transition hover:text-white">Explore models</Link><Link href="/#models" className="transition hover:text-white">Inspiration</Link><Link href="/pricing" className="transition hover:text-white">Pricing</Link></nav>
        <div className="flex-1"/><Link href="/models" className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[.04] px-4 py-2 text-[11px] font-medium text-white/65 transition hover:border-violet-300/40 hover:text-white sm:flex"><Compass size={14}/> Explore {modelCount}+ models <ArrowUpRight size={12}/></Link>
        <div className="flex max-w-[190px] items-center gap-2.5 rounded-full border border-white/10 bg-white/[.04] py-1.5 pl-1.5 pr-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-400 to-fuchsia-500 text-[10px] font-bold uppercase">{email?.[0] ?? "G"}</span><span className="truncate text-[11px] text-white/75">{email ?? "Local workspace"}</span></div>
      </div>
    </header>

    <div className="mx-auto max-w-[1440px] px-5 pb-16 lg:px-10">
      <section className="relative mt-6 grid min-h-[370px] overflow-hidden rounded-[26px] border border-white/[.08] bg-[#15151b] md:mt-8 md:grid-cols-[.92fr_1.08fr]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_10%_0%,rgba(132,82,255,.19),transparent_45%),linear-gradient(110deg,#17161e_0%,#111216_60%,#0d0e11_100%)]"/>
        <div className="relative z-10 flex flex-col justify-center px-7 py-10 md:px-10 lg:px-14">
          <div className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-violet-300/20 bg-violet-300/[.07] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[.18em] text-violet-200"><Sparkles size={12}/> Your flagship creative workspace</div>
          <h1 className="max-w-[560px] text-[38px] font-semibold leading-[1.02] tracking-[-.055em] sm:text-5xl lg:text-[58px]">{firstName ? `Welcome back, ${firstName}.` : "Build a workflow.\nMake something worth watching."}</h1>
          <p className="mt-5 max-w-[420px] text-[13px] leading-6 text-white/55">Build with the flagship visual workflow canvas: connect prompts, reference media, and models, then send each result into the next step. Or jump into a focused single-model run.</p>
          <div className="mt-7 flex flex-wrap gap-3"><Link href="/canvas" className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-[12px] font-semibold text-[#111116] transition hover:bg-violet-100">Open workflow canvas <ArrowRight size={15}/></Link><Link href="/models" className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[.04] px-4 py-3 text-[12px] font-semibold text-white/85 transition hover:bg-white/[.09]"><WandSparkles size={14}/> Try one model</Link></div>
          <div className="mt-8 flex items-center gap-2 text-[10px] text-white/40"><LockKeyhole size={12} className="text-emerald-300/80"/> Your API key stays in this browser <span className="mx-1 h-3 w-px bg-white/15"/>Usage billed separately</div>
        </div>
        <div className="relative hidden min-h-[370px] overflow-hidden md:block">
          <div className="absolute inset-0"><Image src="/showcase/sample-1.jpg" alt="A cinematic dragon above a volcanic mountain range" fill priority sizes="(min-width: 768px) 52vw, 100vw" className="object-cover object-center opacity-90"/><div className="absolute inset-0 bg-gradient-to-r from-[#15151b] via-[#15151b]/30 to-transparent"/><div className="absolute inset-0 bg-gradient-to-t from-[#0d0e11]/70 via-transparent to-[#0d0e11]/10"/></div>
          <div className="absolute right-6 top-6 rounded-full border border-white/15 bg-black/25 px-3 py-1.5 text-[9px] font-medium tracking-[.12em] text-white/70 backdrop-blur">A2E FLOW · VISUAL WORKFLOW</div>
          <div className="absolute bottom-7 left-7 right-7 flex items-end justify-between gap-4"><div><div className="text-[9px] font-semibold uppercase tracking-[.18em] text-violet-200">Prompt → model chain → finished scene</div><div className="mt-1 text-lg font-semibold tracking-tight">Build once. Connect every step.</div></div><Link href="/canvas" aria-label="Open the workflow canvas" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-black transition hover:scale-105"><Play size={16} fill="currentColor"/></Link></div>
          <div className="absolute bottom-[82px] right-6 flex -space-x-2"><span className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#17161e] bg-violet-500 text-[9px] font-bold">V</span><span className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#17161e] bg-emerald-500 text-[9px] font-bold">I</span><span className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#17161e] bg-amber-500 text-[9px] font-bold">A</span><span className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#17161e] bg-[#22232b] text-[8px] font-semibold">+{modelCount}</span></div>
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-4 flex items-end justify-between"><div><p className="text-[9px] font-semibold uppercase tracking-[.2em] text-violet-200/75">Choose your workflow</p><h2 className="mt-1.5 text-[19px] font-semibold tracking-tight">Create your way</h2></div><span className="hidden text-[10px] text-white/35 sm:block">Start with the canvas, then bring in any model you need.</span></div>
        <div className="grid gap-3 md:grid-cols-3">{creationModes.map(({ href, title, sub, cta, image, icon: Icon, accent }) => <Link href={href} key={title} className="group relative isolate min-h-[225px] overflow-hidden rounded-2xl border border-white/[.08] bg-[#191a20] transition duration-300 hover:-translate-y-1 hover:border-white/20 hover:shadow-[0_18px_50px_-24px_rgba(0,0,0,.8)]">
          <Image src={image} alt="" fill sizes="(min-width: 768px) 33vw, 100vw" className="-z-20 object-cover opacity-65 transition duration-700 group-hover:scale-[1.04] group-hover:opacity-80"/><div className={`absolute inset-0 -z-10 bg-gradient-to-t ${accent} to-transparent`}/>
          <div className="absolute left-4 top-4 grid h-9 w-9 place-items-center rounded-xl border border-white/15 bg-black/25 text-white backdrop-blur"><Icon size={16}/></div><ArrowUpRight className="absolute right-4 top-4 text-white/50 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white" size={17}/>
          <div className="absolute inset-x-4 bottom-4"><span className="text-[9px] font-medium uppercase tracking-[.16em] text-white/55">{sub}</span><h3 className="mt-1 text-lg font-semibold tracking-tight">{title}</h3><div className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/85">{cta}<ChevronRight size={14} className="transition group-hover:translate-x-1"/></div></div>
        </Link>)}</div>
      </section>

      <DashboardShowcase />

      <section className="mt-12" id="models">
        <div className="mb-4 flex items-end justify-between"><div><p className="text-[9px] font-semibold uppercase tracking-[.2em] text-violet-200/75">Explore the possibilities</p><h2 className="mt-1.5 text-[19px] font-semibold tracking-tight">Made for every kind of idea</h2></div><Link href="/models" className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/55 transition hover:text-white">Browse {modelCount}+ models <ArrowRight size={13}/></Link></div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{inspiration.map((item) => <Link href={`/models?model=${encodeURIComponent(item.model)}`} key={item.title} className="group overflow-hidden rounded-2xl border border-white/[.08] bg-[#17181e] transition hover:border-violet-300/35">
          <div className="relative aspect-[1.17] overflow-hidden"><Image src={item.image} alt={item.title} fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover transition duration-700 group-hover:scale-[1.045]"/><div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/5"/><span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/30 px-2 py-1 text-[8px] font-semibold tracking-[.12em] text-white/85 backdrop-blur">{item.tone}</span><span className="absolute bottom-3 right-3 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-black opacity-0 transition group-hover:opacity-100"><ArrowUpRight size={15}/></span></div>
          <div className="p-3.5"><h3 className="truncate text-[12px] font-semibold">{item.title}</h3><div className="mt-1.5 flex items-center justify-between gap-2"><span className="truncate text-[10px] text-white/45">{item.type}</span><span className="shrink-0 text-[9px] text-violet-200/80">Try it</span></div></div>
        </Link>)}</div>
      </section>

      <section className="mt-12 grid gap-4 lg:grid-cols-[1fr_1.3fr]">
        <div className="rounded-2xl border border-white/[.08] bg-[radial-gradient(ellipse_at_top_left,rgba(139,92,246,.15),transparent_65%),#15161b] p-5 md:p-6"><div className="flex items-center gap-2 text-violet-200"><Zap size={15}/><span className="text-[9px] font-semibold uppercase tracking-[.16em]">A better way to make</span></div><h2 className="mt-3 text-xl font-semibold tracking-tight">One workspace.<br/>A whole creative stack.</h2><p className="mt-2 max-w-sm text-[11px] leading-5 text-white/45">Explore image, video, and audio models, then bring the outputs together in a visual workflow.</p><Link href="/canvas" className="mt-5 inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[.04] px-3 py-2 text-[10px] font-semibold transition hover:bg-white/[.08]">See the workflow canvas <ArrowRight size={13}/></Link></div>
        <div className="grid gap-3 sm:grid-cols-3">{featured.map((model, i) => <Link key={model.id} href={`/models?model=${encodeURIComponent(model.id)}`} className="group rounded-2xl border border-white/[.08] bg-[#15161b] p-4 transition hover:border-violet-300/30"><div className="flex items-center justify-between"><span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[.05] text-violet-200">{i === 0 ? <AudioLines size={15}/> : i === 1 ? <Clapperboard size={15}/> : <ImageIcon size={15}/>}</span><ArrowUpRight size={14} className="text-white/30 group-hover:text-white"/></div><p className="mt-4 text-[9px] uppercase tracking-[.14em] text-white/40">{model.group} · {model.kind}</p><h3 className="mt-1 text-[12px] font-semibold">{model.name}</h3><p className="mt-1 line-clamp-2 text-[10px] leading-4 text-white/40">{model.desc}</p></Link>)}</div>
      </section>
      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/[.08] pt-5 text-[10px] text-white/35"><span className="inline-flex items-center gap-1.5"><LockKeyhole size={11}/> API tokens stay in your browser. Usage is billed separately by Cheap.dev.</span><div className="flex items-center gap-4"><Link href="/pricing" className="hover:text-white/70">Pricing</Link><Link href="/" className="hover:text-white/70">Public site</Link></div></footer>
    </div>
  </main>;
}
