"use client";

import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Box,
  Check,
  ChevronRight,
  Clapperboard,
  Compass,
  Film,
  Image as ImageIcon,
  Layers3,
  LockKeyhole,
  Search,
  Sparkles,
  WandSparkles,
  Zap,
} from "lucide-react";
import { DashboardShowcase } from "@/components/DashboardShowcase";
import { StudioFlowStage } from "@/components/StudioFlowStage";

const PROFILE_NAME_STORAGE_KEY = "a2e-flow:profile-name";
const ProfileSettingsModal = dynamic(
  () => import("@/components/ProfileSettingsModal").then((module) => module.ProfileSettingsModal),
  { ssr: false },
);

type FeaturedModel = {
  id: string;
  name: string;
  group: string;
  kind: string;
  desc: string;
};

type GalleryCategory = "All" | "Video" | "Image" | "Workflow";

const quickStarts = [
  {
    href: "/canvas",
    title: "Build a workflow",
    eyebrow: "THE VISUAL CANVAS",
    description: "Connect prompts, images, video and audio into one reusable creative flow.",
    image: "/showcase/canvas-hero.png",
    icon: Layers3,
    tone: "violet",
  },
  {
    href: "/models",
    title: "Create with a model",
    eyebrow: "ONE MODEL, ONE IDEA",
    description: "Go straight to image, video or audio generation with the model you choose.",
    image: "/showcase/sample-4.jpg",
    icon: WandSparkles,
    tone: "rose",
  },
  {
    href: "/canvas?studio=previz",
    title: "Plan a scene",
    eyebrow: "3D PREVIZ STUDIO",
    description: "Block out a scene and explore composition before you generate the final shot.",
    image: "/showcase/sample-1.jpg",
    icon: Box,
    tone: "amber",
  },
] as const;

const galleryItems = [
  {
    title: "Fire above the forgotten peaks",
    category: "Video" as const,
    format: "Cinematic video",
    model: "seedance-2.0",
    image: "/showcase/sample-1.jpg",
    badge: "CINEMATIC",
    note: "Image → motion",
  },
  {
    title: "A world between dusk and night",
    category: "Image" as const,
    format: "World building",
    model: "happy-wan",
    image: "/showcase/sample-2.jpg",
    badge: "WORLD BUILDING",
    note: "Text → image",
  },
  {
    title: "Quiet luxury, made tangible",
    category: "Image" as const,
    format: "Product image",
    model: "kling-3.0",
    image: "/showcase/sample-3.jpg",
    badge: "PRODUCT",
    note: "Product study",
  },
  {
    title: "Golden-hour portrait study",
    category: "Video" as const,
    format: "Image to video",
    model: "seedance-2.0",
    image: "/showcase/sample-4.jpg",
    badge: "PORTRAIT",
    note: "Character motion",
  },
  {
    title: "Start with a connected canvas",
    category: "Workflow" as const,
    format: "Workflow template",
    model: null,
    image: "/showcase/canvas-hero.png",
    badge: "WORKFLOW",
    note: "Reusable starting point",
  },
  {
    title: "Make a moving scene from a still",
    category: "Workflow" as const,
    format: "Image → video workflow",
    model: null,
    image: "/showcase/a2e-image-v3-output.jpg",
    badge: "IMAGE → VIDEO",
    note: "Two connected steps",
  },
] as const;

const filters: GalleryCategory[] = ["All", "Video", "Image", "Workflow"];

function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-violet-200/75">{eyebrow}</p>
        <h2 className="mt-2 text-[22px] font-semibold tracking-[-.035em] text-white sm:text-[26px]">{title}</h2>
        {description && <p className="mt-1.5 max-w-2xl text-[12px] leading-5 text-white/45">{description}</p>}
      </div>
      {action && (
        <Link href={action.href} className="group inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.035] px-4 py-2.5 text-[11px] font-semibold text-white/70 transition hover:border-violet-300/35 hover:bg-white/[.07] hover:text-white">
          {action.label}<ArrowRight size={14} className="transition group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}

function QuickStartCard({ item }: { item: (typeof quickStarts)[number] }) {
  const Icon = item.icon;
  const iconTone = item.tone === "rose" ? "text-rose-100" : item.tone === "amber" ? "text-amber-100" : "text-violet-100";
  return (
    <Link
      href={item.href}
      className="group relative isolate min-h-[255px] overflow-hidden rounded-[20px] border border-white/[.09] bg-[#15161c] transition duration-300 hover:-translate-y-1 hover:border-white/20 hover:shadow-[0_24px_70px_-35px_rgba(0,0,0,.95)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
    >
      <Image src={item.image} alt="" fill sizes="(min-width: 1024px) 33vw, 100vw" className="-z-20 object-cover opacity-55 transition duration-700 group-hover:scale-[1.045] group-hover:opacity-75" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#090a0d] via-[#0b0c10]/50 to-[#0b0c10]/10" />
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/30 to-transparent" />
      <div className="absolute left-5 right-5 top-5 flex items-center justify-between">
        <span className="grid h-10 w-10 place-items-center rounded-[14px] border border-white/15 bg-black/30 text-white backdrop-blur-md"><Icon size={18} /></span>
        <span className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-black/25 text-white/65 backdrop-blur transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white"><ArrowUpRight size={16} /></span>
      </div>
      <div className="absolute inset-x-5 bottom-5">
        <p className={`text-[9px] font-bold tracking-[.18em] ${iconTone}`}>{item.eyebrow}</p>
        <h3 className="mt-2 text-[19px] font-semibold tracking-[-.025em] text-white">{item.title}</h3>
        <p className="mt-2 max-w-[36ch] text-[11px] leading-[1.65] text-white/60">{item.description}</p>
        <span className="mt-4 inline-flex items-center gap-2 text-[11px] font-semibold text-white/90">Get started <ChevronRight size={14} className="transition group-hover:translate-x-1" /></span>
      </div>
    </Link>
  );
}

function InspirationGallery() {
  const [category, setCategory] = useState<GalleryCategory>("All");
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return galleryItems.filter((item) => {
      const matchesCategory = category === "All" || item.category === category;
      const matchesQuery = !needle || `${item.title} ${item.format} ${item.badge} ${item.note}`.toLowerCase().includes(needle);
      return matchesCategory && matchesQuery;
    });
  }, [category, query]);

  return (
    <section id="inspiration" className="scroll-mt-28">
      <SectionHeading
        eyebrow="The idea board"
        title="Find your next starting point"
        description="Browse visual directions, then open the model or workflow that can bring one to life."
        action={{ label: "Explore every model", href: "/models" }}
      />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label="Filter inspiration by format" className="flex max-w-full gap-1 overflow-x-auto rounded-full border border-white/[.08] bg-white/[.025] p-1">
          {filters.map((filter) => {
            const selected = category === filter;
            return (
              <button
                key={filter}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setCategory(filter)}
                className={`shrink-0 rounded-full px-4 py-2 text-[10px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 ${selected ? "bg-white text-[#111116] shadow-sm" : "text-white/50 hover:bg-white/[.06] hover:text-white"}`}
              >
                {filter === "All" ? "For you" : filter}
              </button>
            );
          })}
        </div>
        <label className="flex h-10 w-full items-center gap-2.5 rounded-full border border-white/10 bg-white/[.035] px-3.5 text-white/45 transition focus-within:border-violet-300/45 focus-within:bg-white/[.055] sm:max-w-[290px]">
          <Search size={14} aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            type="search"
            placeholder="Search ideas"
            aria-label="Search inspiration"
            className="min-w-0 flex-1 bg-transparent text-[11px] text-white outline-none placeholder:text-white/35"
          />
          {query && <button type="button" onClick={() => setQuery("")} className="rounded-full p-1 text-[10px] text-white/50 hover:text-white" aria-label="Clear search">×</button>}
        </label>
      </div>
      {filtered.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {filtered.map((item) => {
            const href = item.model ? `/models?model=${encodeURIComponent(item.model)}` : "/canvas";
            return (
              <Link key={item.title} href={href} className="group overflow-hidden rounded-[18px] border border-white/[.08] bg-[#15161b] transition hover:-translate-y-0.5 hover:border-white/20 hover:bg-[#191a21] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">
                <div className="relative aspect-[.9] overflow-hidden bg-[#1d2029]">
                  <Image src={item.image} alt={item.title} fill sizes="(min-width: 1280px) 16vw, (min-width: 1024px) 30vw, 50vw" className="object-cover transition duration-700 group-hover:scale-[1.06]" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/5 to-black/20" />
                  <span className="absolute left-2.5 top-2.5 rounded-full border border-white/15 bg-black/35 px-2.5 py-1.5 text-[8px] font-bold tracking-[.12em] text-white/85 backdrop-blur">{item.badge}</span>
                  <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 text-[9px] font-medium text-white/60"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />{item.note}</span>
                  <span className="absolute bottom-2.5 right-2.5 grid h-8 w-8 translate-y-2 place-items-center rounded-full bg-white text-black opacity-0 shadow-lg transition duration-200 group-hover:translate-y-0 group-hover:opacity-100"><ArrowUpRight size={14} /></span>
                </div>
                <div className="p-3.5">
                  <p className="text-[9px] font-medium uppercase tracking-[.12em] text-white/40">{item.format}</p>
                  <h3 className="mt-1.5 line-clamp-2 min-h-9 text-[11px] font-semibold leading-4 text-white/90">{item.title}</h3>
                  <p className="mt-2 text-[9px] font-semibold text-violet-200/75">{item.model ? "Open model" : "Open workflow"}<span aria-hidden="true"> →</span></p>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[.02] px-6 py-12 text-center">
          <Search size={20} className="mx-auto text-white/30" />
          <p className="mt-3 text-[12px] font-semibold text-white/75">No matching ideas</p>
          <p className="mt-1 text-[10px] text-white/40">Try another search or switch the format filter.</p>
          <button type="button" onClick={() => { setQuery(""); setCategory("All"); }} className="mt-4 rounded-full border border-white/15 px-4 py-2 text-[10px] font-semibold text-white/70 transition hover:bg-white/[.08] hover:text-white">Reset filters</button>
        </div>
      )}
    </section>
  );
}

function ModelPick({ model, index }: { model: FeaturedModel; index: number }) {
  const icon = model.kind.toLowerCase().includes("audio") ? AudioLines : model.kind.toLowerCase().includes("image") ? ImageIcon : Clapperboard;
  const Icon = icon;
  const colors = ["from-violet-400/20", "from-sky-400/20", "from-amber-300/20"];
  return (
    <Link href={`/models?model=${encodeURIComponent(model.id)}`} className={`group relative overflow-hidden rounded-[18px] border border-white/[.09] bg-gradient-to-br ${colors[index % colors.length]} via-[#181a21] to-[#111216] p-4 transition hover:-translate-y-0.5 hover:border-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300`}>
      <div className="flex items-start justify-between gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-[13px] border border-white/10 bg-black/15 text-violet-100"><Icon size={17} /></span>
        <ArrowUpRight size={15} className="mt-1 text-white/30 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-white" />
      </div>
      <p className="mt-5 text-[9px] font-semibold uppercase tracking-[.14em] text-white/40">{model.group} <span className="px-1 text-white/20">·</span> {model.kind}</p>
      <h3 className="mt-1.5 text-[13px] font-semibold text-white">{model.name}</h3>
      <p className="mt-1.5 line-clamp-2 min-h-8 text-[10px] leading-4 text-white/45">{model.desc}</p>
      <span className="mt-4 inline-flex items-center gap-1.5 text-[10px] font-semibold text-white/75">Open model <ChevronRight size={12} className="transition group-hover:translate-x-0.5" /></span>
    </Link>
  );
}

export function DashboardExperience({
  firstName,
  email,
  modelCount,
  featured,
}: {
  firstName: string | undefined;
  email: string | null;
  modelCount: number;
  featured: FeaturedModel[];
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [displayName, setDisplayName] = useState(firstName || "Creator");

  useEffect(() => {
    try {
      const savedName = localStorage.getItem(PROFILE_NAME_STORAGE_KEY)?.trim();
      if (savedName) setDisplayName(savedName);
    } catch {
      // The server-provided name remains usable when browser storage is blocked.
    }
  }, []);

  return (
    <main className="min-h-screen overflow-hidden bg-[#0d0e11] text-white selection:bg-violet-400/30">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-0 bg-[radial-gradient(ellipse_at_48%_-18%,rgba(104,72,199,.15),transparent_43%),radial-gradient(ellipse_at_100%_60%,rgba(27,73,109,.08),transparent_42%)]" />
      <header className="sticky top-0 z-40 border-b border-white/[.07] bg-[#0d0e11]/85 backdrop-blur-2xl">
        <div className="mx-auto flex h-14 max-w-[1480px] items-center gap-2 px-3 sm:h-[68px] sm:gap-5 sm:px-6 lg:px-10">
          <Link href="/dashboard" aria-label="A2E Studio home" className="group flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">
            <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-gradient-to-br from-violet-300 via-violet-500 to-fuchsia-600 text-white shadow-[0_0_28px_-8px_rgba(167,139,250,.8)] transition group-hover:rotate-3"><Sparkles size={17} /></span>
            <span className="text-[12px] font-bold tracking-[.13em]">A2E <span className="text-white/45">STUDIO</span></span>
          </Link>
          <nav aria-label="Main navigation" className="ml-2 hidden items-center gap-1 md:flex">
            <a href="#create" className="rounded-full px-3.5 py-2 text-[11px] font-medium text-white/65 transition hover:bg-white/[.06] hover:text-white">Create</a>
            <a href="#inspiration" className="rounded-full px-3.5 py-2 text-[11px] font-medium text-white/65 transition hover:bg-white/[.06] hover:text-white">Discover</a>
            <a href="#models" className="rounded-full px-3.5 py-2 text-[11px] font-medium text-white/65 transition hover:bg-white/[.06] hover:text-white">Models</a>
            <Link href="/pricing" className="rounded-full px-3.5 py-2 text-[11px] font-medium text-white/65 transition hover:bg-white/[.06] hover:text-white">Pricing</Link>
          </nav>
          <div className="flex-1" />
          <Link href="/models" className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[.035] px-3.5 py-2 text-[10px] font-semibold text-white/65 transition hover:border-violet-300/35 hover:bg-white/[.07] hover:text-white sm:flex"><Compass size={13} /> Explore {modelCount}+ models <ArrowUpRight size={12} /></Link>
          <button type="button" aria-haspopup="dialog" aria-expanded={profileOpen} aria-label="Open profile settings" onClick={() => setProfileOpen(true)} className="group flex max-w-[175px] items-center gap-2 rounded-full border border-white/10 bg-white/[.035] py-1 pl-1 pr-2.5 transition hover:border-violet-300/35 hover:bg-white/[.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-300 to-fuchsia-500 text-[10px] font-bold uppercase text-white">{displayName.trim().charAt(0).toUpperCase() || "C"}</span>
            <span className="hidden max-w-[110px] truncate text-[10px] text-white/75 sm:inline">{displayName}</span>
            <ChevronRight size={12} className="shrink-0 rotate-90 text-white/35 transition group-hover:text-white/75" />
          </button>
        </div>
      </header>

      <div className="relative z-10 mx-auto max-w-[1480px] px-4 pb-16 sm:px-6 lg:px-10">
        <section className="relative mt-5 overflow-hidden rounded-[24px] border border-white/[.10] bg-[radial-gradient(ellipse_at_78%_38%,rgba(77,76,164,.16),transparent_42%),linear-gradient(125deg,#15161d,#101116_60%,#11131a)] p-5 shadow-[0_34px_100px_-56px_rgba(77,67,156,.55)] sm:mt-7 sm:rounded-[30px] sm:p-8 lg:p-10" aria-labelledby="welcome-heading">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-violet-500/[.08] blur-[90px]" />
          <div className="relative grid items-center gap-6 lg:grid-cols-[.82fr_1.18fr] lg:gap-8">
            <div className="relative z-10 flex flex-col items-start py-2 lg:py-8">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.035] px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[.16em] text-white/65"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />A2E FLOW · CREATIVE STUDIO</span>
              <p className="mt-7 text-[10px] font-bold uppercase tracking-[.22em] text-violet-200/85">{email ? `Welcome back, ${displayName}` : "Your next idea starts here"}</p>
              <h1 id="welcome-heading" className="mt-3 max-w-[590px] text-[40px] font-semibold leading-[.99] tracking-[-.06em] text-white sm:text-5xl xl:text-[62px]">From first idea to final frame.</h1>
              <p className="mt-5 max-w-[470px] text-[13px] leading-6 text-white/55">Explore the creative flow in 3D. Choose a medium to see how prompts, models and media connect — then jump into the tool and make it yours.</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/canvas" className="group inline-flex min-h-12 items-center gap-2.5 rounded-xl bg-white px-5 py-3 text-[12px] font-bold text-[#111116] shadow-[0_10px_40px_-18px_rgba(255,255,255,.42)] transition hover:-translate-y-0.5 hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><Layers3 size={15} /> Open workflow canvas <ArrowRight size={14} className="transition group-hover:translate-x-0.5" /></Link>
                <Link href="/models" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-white/15 bg-white/[.035] px-5 py-3 text-[12px] font-semibold text-white/80 transition hover:-translate-y-0.5 hover:bg-white/[.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-200"><WandSparkles size={14} /> Explore models</Link>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-4 text-[10px] text-white/45">
                <span className="inline-flex items-center gap-2"><Check size={12} className="text-emerald-200" />Your API key stays in this browser</span>
                <span className="inline-flex items-center gap-2"><Zap size={12} className="text-amber-200" />Usage billed separately</span>
              </div>
            </div>
            <StudioFlowStage />
          </div>
        </section>

        <section id="create" className="mt-12 scroll-mt-28 sm:mt-16">
          <SectionHeading eyebrow="Choose your entry point" title="How do you want to create?" description="Start with the right-sized tool. You can always bring more models into your workflow later." />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{quickStarts.map((item) => <QuickStartCard key={item.title} item={item} />)}</div>
        </section>

        <div className="mt-12 sm:mt-16"><DashboardShowcase /></div>

        <div className="mt-12 sm:mt-16"><InspirationGallery /></div>

        <section id="models" className="mt-12 scroll-mt-28 sm:mt-16">
          <SectionHeading eyebrow="Your creative toolkit" title="A few good places to begin" description="Jump directly into a featured model. Estimates are shown before a run; the provider bills usage separately." action={{ label: `Browse all ${modelCount}+ models`, href: "/models" }} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{featured.map((model, index) => <ModelPick key={model.id} model={model} index={index} />)}</div>
        </section>

        <section className="mt-12 overflow-hidden rounded-[22px] border border-white/[.09] bg-[radial-gradient(ellipse_at_10%_0%,rgba(139,92,246,.18),transparent_52%),linear-gradient(115deg,#18171f,#121318_60%,#101115)] p-6 sm:mt-16 sm:p-9">
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 text-[9px] font-bold uppercase tracking-[.18em] text-violet-200"><Film size={13} />From first prompt to final frame</span>
              <h2 className="mt-3 text-[24px] font-semibold tracking-[-.04em] sm:text-[30px]">One studio. Room to make it yours.</h2>
              <p className="mt-2 max-w-[62ch] text-[11px] leading-5 text-white/50">Use one model or connect many. Your files stay in your browser, and each run shows a cost estimate before you commit.</p>
            </div>
            <Link href="/canvas" className="group inline-flex shrink-0 items-center gap-2 rounded-xl bg-violet-300 px-5 py-3 text-[11px] font-bold text-[#16121e] transition hover:-translate-y-0.5 hover:bg-violet-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">Start creating <ArrowRight size={14} className="transition group-hover:translate-x-0.5" /></Link>
          </div>
        </section>

        <footer className="mt-12 flex flex-col gap-4 border-t border-white/[.08] pt-6 text-[10px] text-white/40 sm:flex-row sm:items-center sm:justify-between">
          <span className="inline-flex items-center gap-2"><LockKeyhole size={12} className="text-emerald-200/80" />API tokens stay in your browser. Generation usage is billed separately by the provider.</span>
          <div className="flex items-center gap-5"><Link href="/pricing" className="transition hover:text-white">Pricing</Link><Link href="/" className="transition hover:text-white">Public site</Link><Link href="/support" className="transition hover:text-white">Help & support</Link></div>
        </footer>
      </div>
      {profileOpen && <ProfileSettingsModal name={displayName} email={email} onClose={() => setProfileOpen(false)} onSaveName={setDisplayName} />}
    </main>
  );
}
