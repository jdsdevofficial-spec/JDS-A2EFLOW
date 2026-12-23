"use client";

import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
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
  Link2,
  Search,
  Sparkles,
  WandSparkles,
  Wallet,
  KeyRound,
  Loader2,
  AlertTriangle,
  Menu,
  X,
} from "lucide-react";
import { DashboardShowcase } from "@/components/DashboardShowcase";
import { auth, apiGateway, probeAccount, POOLED_API_TOKEN } from "@/lib/api";
import { useStore } from "@/lib/store";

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
        <h2 className="mt-2 text-[24px] font-semibold tracking-[-.035em] text-white sm:text-[28px]">{title}</h2>
        {description && <p className="mt-1.5 max-w-2xl text-[13px] leading-6 text-white/55">{description}</p>}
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
  const exploreRef = useRef<HTMLDetailsElement>(null);
  const openExplore = () => {
    if (exploreRef.current) exploreRef.current.open = true;
  };
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [displayName, setDisplayName] = useState(firstName || "Creator");
  const apiToken = useStore(() => auth.apiKey);
  const baseUrl = useStore((state) => state.baseUrl);
  const [flowWallet, setFlowWallet] = useState<{ credits: number; redeemUsd: number | null } | null>(null);
  const [flowWalletLoading, setFlowWalletLoading] = useState(!!email);
  const [flowWalletError, setFlowWalletError] = useState(false);
  const [personalApiBalance, setPersonalApiBalance] = useState<string>("Add your A2E.ai key");
  const [personalApiLoading, setPersonalApiLoading] = useState(false);

  useEffect(() => {
    if (!email) { setFlowWalletLoading(false); return; }
    let alive = true;
    const refresh = async () => {
      try {
        setFlowWalletLoading(true);
        const response = await fetch("/api/wallets", { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error("Wallet unavailable");
        if (alive) { setFlowWallet({ credits: payload.a2eflow.credits, redeemUsd: payload.a2eflow.redeemUsd }); setFlowWalletError(false); }
      } catch {
        if (alive) setFlowWalletError(true);
      } finally {
        if (alive) setFlowWalletLoading(false);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [email]);

  useEffect(() => {
    if (!apiToken || apiToken === POOLED_API_TOKEN) {
      setPersonalApiBalance("Add personal key");
      setPersonalApiLoading(false);
      return;
    }
    if (apiGateway(baseUrl) !== "a2e") {
      setPersonalApiBalance("Select A2E.ai profile");
      return;
    }
    let alive = true;
    const refresh = async () => {
      setPersonalApiLoading(true);
      try {
        const result = await probeAccount();
        if (!alive || auth.apiKey !== apiToken || auth.baseUrl !== baseUrl) return;
        setPersonalApiBalance(result.coins != null ? `${result.coins.toLocaleString()} credits` : result.balanceUsd != null ? `${`${result.balanceUsd.toFixed(2)}`}` : "Unavailable");
      } catch {
        if (alive) setPersonalApiBalance("Unavailable");
      } finally {
        if (alive) setPersonalApiLoading(false);
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [apiToken, baseUrl]);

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
          <Link href="/dashboard" aria-label="A2EFlow home" className="group flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">
            <span className="grid h-9 w-9 place-items-center rounded-[12px] bg-[#171b24] transition group-hover:rotate-3" aria-hidden="true">
              <svg width="25" height="25" viewBox="0 0 64 64">
                <rect x="12" y="14" width="18" height="14" rx="4" fill="#8b5cf6" />
                <rect x="34" y="36" width="18" height="14" rx="4" fill="#34d399" />
                <path d="M30 21 C40 21 24 43 34 43" stroke="#8b5cf6" strokeWidth="2.5" fill="none" strokeLinecap="round" />
              </svg>
            </span>
            <span className="text-[13px] font-bold tracking-[-.025em] text-white">A2E<span className="font-medium text-white/65">Flow</span></span>
          </Link>
          <nav aria-label="Main navigation" className="ml-2 hidden items-center gap-1 md:flex">
            <a href="#create" className="rounded-full px-3.5 py-2 text-[11px] font-medium text-white/65 transition hover:bg-white/[.06] hover:text-white">Create</a>
            <a href="#inspiration" onClick={openExplore} className="rounded-full px-3.5 py-2 text-[11px] font-medium text-white/65 transition hover:bg-white/[.06] hover:text-white">Discover</a>
            <a href="#models" onClick={openExplore} className="rounded-full px-3.5 py-2 text-[11px] font-medium text-white/65 transition hover:bg-white/[.06] hover:text-white">Models</a>
            <Link href="/pricing" className="rounded-full px-3.5 py-2 text-[11px] font-medium text-white/65 transition hover:bg-white/[.06] hover:text-white">Pricing</Link>
          </nav>
          <div className="flex-1" />
          <button
            type="button"
            aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileNavOpen}
            aria-controls="dashboard-mobile-navigation"
            onClick={() => setMobileNavOpen((open) => !open)}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[.035] text-white/75 transition hover:bg-white/[.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 md:hidden"
          >
            {mobileNavOpen ? <X size={17} /> : <Menu size={17} />}
          </button>
          {email && (
            <div className="hidden items-center gap-2 lg:flex" aria-label="Wallet balances">
              <Link href="/campaigns/seo" title="SEO rewards and redeemed-code credits" className="inline-flex h-9 items-center gap-2 rounded-full border border-violet-200/15 bg-violet-200/[.05] px-3 text-[10px] font-semibold text-violet-100/85 transition hover:border-violet-200/30 hover:bg-violet-200/[.09]">
                {flowWalletLoading ? <Loader2 size={12} className="animate-spin" /> : flowWalletError ? <AlertTriangle size={12} className="text-amber-200" /> : <Wallet size={12} />}
                <span>A2EFlow</span><span className="font-mono tabular-nums">{flowWallet == null ? "—" : `${flowWallet.credits.toLocaleString()} cr${flowWallet.redeemUsd != null ? ` · ${flowWallet.redeemUsd.toFixed(2)}` : ""}`}</span>
              </Link>
              <Link href="/canvas" title="Your personal A2E.ai API balance; never mixed with A2EFlow credits" className="inline-flex h-9 items-center gap-2 rounded-full border border-sky-200/15 bg-sky-200/[.05] px-3 text-[10px] font-semibold text-sky-100/85 transition hover:border-sky-200/30 hover:bg-sky-200/[.09]">
                {personalApiLoading ? <Loader2 size={12} className="animate-spin" /> : <KeyRound size={12} />}
                <span>Personal API</span><span className="font-mono tabular-nums">{personalApiBalance}</span>
              </Link>
            </div>
          )}
          {email && <Link href="/campaigns/seo" className="hidden items-center gap-2 rounded-full border border-emerald-200/15 bg-emerald-200/[.05] px-3.5 py-2 text-[10px] font-semibold text-emerald-100/80 transition hover:border-emerald-200/30 hover:bg-emerald-200/[.09] hover:text-white md:flex"><Link2 size={13} /> Earn credits <ArrowUpRight size={12} /></Link>}
          <Link href="/models" className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[.035] px-3.5 py-2 text-[10px] font-semibold text-white/65 transition hover:border-violet-300/35 hover:bg-white/[.07] hover:text-white md:flex"><Compass size={13} /> Explore {modelCount}+ models <ArrowUpRight size={12} /></Link>
          <button type="button" aria-haspopup="dialog" aria-expanded={profileOpen} aria-label="Open profile settings" onClick={() => setProfileOpen(true)} className="group flex max-w-[175px] items-center gap-2 rounded-full border border-white/10 bg-white/[.035] py-1 pl-1 pr-2.5 transition hover:border-violet-300/35 hover:bg-white/[.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-300 to-fuchsia-500 text-[10px] font-bold uppercase text-white">{displayName.trim().charAt(0).toUpperCase() || "C"}</span>
            <span className="hidden max-w-[110px] truncate text-[10px] text-white/75 sm:inline">{displayName}</span>
            <ChevronRight size={12} className="shrink-0 rotate-90 text-white/35 transition group-hover:text-white/75" />
          </button>
        </div>
        {mobileNavOpen && (
          <nav id="dashboard-mobile-navigation" aria-label="Mobile navigation" className="border-t border-white/[.07] bg-[#111218] px-3 py-3 md:hidden">
            <div className="mx-auto grid max-w-[1480px] grid-cols-2 gap-2 sm:px-3">
              <a href="#create" onClick={() => setMobileNavOpen(false)} className="rounded-xl border border-white/[.08] bg-white/[.035] px-3 py-3 text-left text-xs font-semibold text-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">Create<span className="mt-1 block text-[10px] font-normal text-white/40">Choose a starting point</span></a>
              <a href="#inspiration" onClick={() => { setMobileNavOpen(false); openExplore(); }} className="rounded-xl border border-white/[.08] bg-white/[.035] px-3 py-3 text-left text-xs font-semibold text-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">Discover<span className="mt-1 block text-[10px] font-normal text-white/40">Browse creative ideas</span></a>
              <a href="#models" onClick={() => { setMobileNavOpen(false); openExplore(); }} className="rounded-xl border border-white/[.08] bg-white/[.035] px-3 py-3 text-left text-xs font-semibold text-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">Models<span className="mt-1 block text-[10px] font-normal text-white/40">Explore {modelCount}+ models</span></a>
              <Link href="/pricing" onClick={() => setMobileNavOpen(false)} className="rounded-xl border border-white/[.08] bg-white/[.035] px-3 py-3 text-left text-xs font-semibold text-white/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300">Pricing<span className="mt-1 block text-[10px] font-normal text-white/40">Understand provider costs</span></Link>
              {email && <Link href="/campaigns/seo" onClick={() => setMobileNavOpen(false)} className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200/15 bg-emerald-200/[.05] px-3 py-3 text-xs font-semibold text-emerald-100/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"><Link2 size={13} /> Earn credits <ArrowUpRight size={12} /></Link>}
            </div>
          </nav>
        )}
      </header>

      <div className="relative z-10 mx-auto max-w-[1480px] px-4 pb-16 sm:px-6 lg:px-10">
      {email && (
        <div className="relative z-10 mx-auto grid max-w-[1480px] grid-cols-2 gap-2 px-4 pt-3 sm:px-6 lg:hidden" aria-label="Wallet balances">
          <Link href="/campaigns/seo" className="min-w-0 rounded-xl border border-violet-200/15 bg-violet-200/[.05] px-3 py-2.5">
            <span className="block text-[10px] font-medium text-violet-100/65">A2EFlow wallet</span>
            <span className="mt-1 block truncate text-xs font-semibold text-violet-100">{flowWalletLoading ? "Loading…" : flowWalletError ? "Unavailable" : flowWallet ? `${flowWallet.credits.toLocaleString()} credits` : "—"}</span>
          </Link>
          <Link href="/canvas" title="Your personal A2E.ai API balance, separate from A2EFlow credits" className="min-w-0 rounded-xl border border-sky-200/15 bg-sky-200/[.05] px-3 py-2.5">
            <span className="block text-[10px] font-medium text-sky-100/65">Personal API</span>
            <span className="mt-1 block truncate text-xs font-semibold text-sky-100">{personalApiLoading ? "Loading…" : personalApiBalance}</span>
          </Link>
        </div>
      )}
        <section className="relative mt-6 overflow-hidden rounded-[26px] border border-violet-200/15 bg-[#11121a] sm:mt-8" aria-labelledby="welcome-heading">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_85%_15%,rgba(139,92,246,.22),transparent_42%),linear-gradient(115deg,rgba(255,255,255,.035),transparent_55%)]" />
          <div className="relative grid gap-7 p-5 sm:p-8 lg:grid-cols-[.9fr_1.1fr] lg:items-center lg:gap-10">
            <div className="max-w-xl">
              <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.2em] text-violet-200/85"><Sparkles size={13} /> {email ? `Welcome back, ${displayName}` : "Your creative workspace"}</p>
              <h1 id="welcome-heading" className="mt-3 max-w-[13ch] text-[2.15rem] font-semibold leading-[1.02] tracking-[-.055em] text-white sm:text-[2.8rem]">Ideas in. Creative workflows out.</h1>
              <p className="mt-3 max-w-lg text-[12px] leading-6 text-white/60 sm:text-sm">Start with one model or connect a full production chain. A2EFlow keeps your prompts, model steps, estimates and results together on one canvas.</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Link href="/canvas" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-500 px-4 py-2.5 text-[11px] font-bold text-white shadow-[0_10px_30px_-12px_rgba(139,92,246,.9)] transition hover:-translate-y-0.5 hover:bg-violet-400">Open visual canvas <ArrowRight size={14} /></Link>
                <Link href="/models" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/[.045] px-4 py-2.5 text-[11px] font-semibold text-white/80 transition hover:border-white/30 hover:bg-white/[.08]">Explore {modelCount}+ models <Compass size={13} /></Link>
              </div>
              <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 text-[9px] font-medium text-white/45">
                <span className="inline-flex items-center gap-1.5"><Check size={11} className="text-emerald-300" /> Compare model paths</span>
                <span className="inline-flex items-center gap-1.5"><Check size={11} className="text-emerald-300" /> Review estimates first</span>
                <span className="inline-flex items-center gap-1.5"><Check size={11} className="text-emerald-300" /> Keep outputs connected</span>
              </div>
            </div>
            <div className="relative rounded-2xl border border-white/10 bg-[#0a0b10]/85 p-3 shadow-[0_24px_70px_-38px_rgba(0,0,0,.95)] sm:p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <span className="text-[9px] font-bold uppercase tracking-[.2em] text-white/40">A2EFlow · visual pipeline</span>
                <span className="rounded-full border border-emerald-300/20 bg-emerald-300/[.07] px-2.5 py-1 text-[8px] font-semibold text-emerald-200">CONNECTED WORKFLOW</span>
              </div>
              <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1.5 sm:gap-2">
                <div className="min-w-0 rounded-xl border border-sky-300/20 bg-sky-300/[.07] p-2.5 sm:p-3">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-sky-300/15 text-sky-200"><WandSparkles size={14} /></span>
                  <p className="mt-3 text-[9px] font-bold text-white sm:text-[10px]">Prompt</p>
                  <p className="mt-1 truncate text-[8px] text-white/40">Your idea</p>
                </div>
                <ArrowRight size={13} className="text-violet-200/65" />
                <div className="min-w-0 rounded-xl border border-violet-300/25 bg-violet-300/[.09] p-2.5 sm:p-3">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-violet-300/15 text-violet-200"><Layers3 size={14} /></span>
                  <p className="mt-3 text-[9px] font-bold text-white sm:text-[10px]">AI model</p>
                  <p className="mt-1 truncate text-[8px] text-white/40">Image · video · audio</p>
                </div>
                <ArrowRight size={13} className="text-violet-200/65" />
                <div className="min-w-0 rounded-xl border border-fuchsia-300/20 bg-fuchsia-300/[.07] p-2.5 sm:p-3">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-fuchsia-300/15 text-fuchsia-200"><Film size={14} /></span>
                  <p className="mt-3 text-[9px] font-bold text-white sm:text-[10px]">Output</p>
                  <p className="mt-1 truncate text-[8px] text-white/40">Ready for next step</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[.07] bg-white/[.035] px-3 py-2.5">
                <span className="text-[9px] text-white/50">Run estimate</span>
                <span className="inline-flex items-center gap-1.5 text-[9px] font-semibold text-emerald-200"><Check size={11} /> Review before running</span>
              </div>
              <p className="mt-3 text-center text-[8px] text-white/30">A simple starting path. Add branches, references and tools as your workflow grows.</p>
            </div>
          </div>
        </section>

        <section id="create" className="mt-8 scroll-mt-28 sm:mt-10">
          <SectionHeading eyebrow="Get started" title="Choose how to create" description="Not sure where to begin? Start with one model. You can build a workflow later." />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{quickStarts.map((item) => <QuickStartCard key={item.title} item={item} />)}</div>
        </section>

        <section aria-labelledby="first-workflow-heading" className="mt-5 rounded-2xl border border-white/[.08] bg-white/[.025] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[.18em] text-violet-200/70">A simple first run</p>
              <h2 id="first-workflow-heading" className="mt-1 text-sm font-semibold text-white">Three steps from idea to output</h2>
            </div>
            <Link href="/canvas" className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-xl bg-violet-500 px-4 py-2 text-[10px] font-bold text-white transition hover:bg-violet-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300 sm:self-auto">Open canvas <ArrowRight size={13} /></Link>
          </div>
          <ol className="mt-4 grid gap-3 sm:grid-cols-3">
            <li className="flex items-start gap-3 rounded-xl border border-white/[.06] bg-black/10 p-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-violet-300/10 text-[10px] font-bold text-violet-100">1</span><span><strong className="block text-[11px] font-semibold text-white/85">Choose a model</strong><span className="mt-1 block text-[10px] leading-4 text-white/45">Pick image, video, or audio generation.</span></span></li>
            <li className="flex items-start gap-3 rounded-xl border border-white/[.06] bg-black/10 p-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-violet-300/10 text-[10px] font-bold text-violet-100">2</span><span><strong className="block text-[11px] font-semibold text-white/85">Add your inputs</strong><span className="mt-1 block text-[10px] leading-4 text-white/45">Write a prompt and attach any references.</span></span></li>
            <li className="flex items-start gap-3 rounded-xl border border-white/[.06] bg-black/10 p-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-violet-300/10 text-[10px] font-bold text-violet-100">3</span><span><strong className="block text-[11px] font-semibold text-white/85">Review, then run</strong><span className="mt-1 block text-[10px] leading-4 text-white/45">Check the available estimate before generating.</span></span></li>
          </ol>
        </section>

        <details ref={exploreRef} className="mt-8 rounded-2xl border border-white/[.09] bg-white/[.02] p-4 sm:p-5">
          <summary className="group flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-white">
            Explore more ideas, models and examples
            <ChevronRight size={16} className="shrink-0 text-white/45 transition-transform group-open:rotate-90" />
          </summary>
          <div className="mt-6 space-y-10">
            <DashboardShowcase />
            <InspirationGallery />
            <section id="models" className="scroll-mt-28">
              <SectionHeading eyebrow="Explore models" title="Popular models to try" description="Compare available models and review estimates before running." action={{ label: `Browse all ${modelCount}+ models`, href: "/models" }} />
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{featured.map((model, index) => <ModelPick key={model.id} model={model} index={index} />)}</div>
            </section>
          </div>
        </details>
        <footer className="mt-12 flex flex-col gap-4 border-t border-white/[.08] pt-6 text-[10px] text-white/40 sm:flex-row sm:items-center sm:justify-between">
          <span className="inline-flex items-center gap-2"><LockKeyhole size={12} className="text-emerald-200/80" />API tokens stay in your browser. Generation usage is billed separately by the provider.</span>
          <div className="flex items-center gap-5"><Link href="/pricing" className="transition hover:text-white">Pricing</Link><Link href="/" className="transition hover:text-white">Public site</Link><Link href="/support" className="transition hover:text-white">Help & support</Link></div>
        </footer>
      </div>
      {profileOpen && <ProfileSettingsModal name={displayName} email={email} onClose={() => setProfileOpen(false)} onSaveName={setDisplayName} />}
    </main>
  );
}
