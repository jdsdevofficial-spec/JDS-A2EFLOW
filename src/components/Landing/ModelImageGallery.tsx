"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { ArrowUpRight, ChevronLeft, ChevronRight, Image as ImageIcon } from "lucide-react";
import { isTransparentShowcaseImage, MODEL_IMAGE_SHOWCASE } from "./model-image-showcase-data";
import { ImageEditSlider } from "./ImageEditSlider";

const MODEL_FILTERS = [
  { id: "all", label: "All models" },
  { id: "flux", label: "FLUX 3" },
  { id: "gpt-image", label: "GPT Image 2.6 Flare" },
  { id: "grok-image", label: "Grok Imagine Image" },
  { id: "nano-banana", label: "Nano Banana 2" },
  { id: "seedream", label: "Seedream 5.5" },
] as const;

const INITIAL_COUNT = 12;
const FLUX_CAR_COLOR_EDIT = MODEL_IMAGE_SHOWCASE.filter((image) => image.modelId === "flux" && [1, 2].includes(image.index));
const NANO_BANANA_COMPONENT_EDITS = MODEL_IMAGE_SHOWCASE.filter((image) =>
  image.modelId === "nano-banana" && [1, 2, 3, 12, 13].includes(image.index),
);
const NANO_BANANA_TURN_EDIT = MODEL_IMAGE_SHOWCASE.find((image) => image.modelId === "nano-banana" && image.index === 4);

export function ModelImageGallery() {
  const [activeModel, setActiveModel] = useState<string>("all");
  const [showAll, setShowAll] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isInteracting, setIsInteracting] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const images = useMemo(() => activeModel === "all"
    ? MODEL_IMAGE_SHOWCASE
    : MODEL_IMAGE_SHOWCASE.filter((image) => image.modelId === activeModel), [activeModel]);
  const visibleImages = activeModel === "all" && !showAll ? images.slice(0, INITIAL_COUNT) : images;
  const safeActiveIndex = Math.min(activeIndex, Math.max(visibleImages.length - 1, 0));

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!media) return;
    const updatePreference = () => setPrefersReducedMotion(media.matches);
    updatePreference();
    media.addEventListener("change", updatePreference);
    return () => media.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (visibleImages.length < 2 || isInteracting || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % visibleImages.length);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [visibleImages.length, isInteracting, prefersReducedMotion]);

  const move = (direction: -1 | 1) => {
    setActiveIndex((current) => (current + direction + visibleImages.length) % visibleImages.length);
  };

  return (
    <section aria-labelledby="model-image-showcase-title" className="mt-6 rounded-2xl border border-line bg-panel/70 p-3 sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="model-image-showcase-title" className="flex items-center gap-2 text-sm font-semibold"><ImageIcon size={15} className="text-emerald-300" />Model image showcase</h3>
          <p className="mt-1 text-[10px] leading-relaxed text-mute">{MODEL_IMAGE_SHOWCASE.length} samples from the supplied Drive folders. Model labels follow each folder name.</p>
        </div>
        <span aria-live="polite" className="rounded-full border border-line bg-panel2 px-2.5 py-1 text-[9px] text-mute">{activeModel === "all" && !showAll ? `Showing ${visibleImages.length} of ${images.length}` : `Showing ${images.length}`}</span>
      </div>

      {FLUX_CAR_COLOR_EDIT.length === 2 && <div className="mt-5">
        <ImageEditSlider
          reference={FLUX_CAR_COLOR_EDIT[0]}
          variants={[FLUX_CAR_COLOR_EDIT[1]]}
          title="FLUX 3 · car color edit"
          description="Drag across the image to compare the same car edited from blue to orange."
          sliderLabel="Compare FLUX 3 blue and orange car edits"
          aspectClass="aspect-video"
        />
      </div>}

      {NANO_BANANA_COMPONENT_EDITS.length > 1 && <div className="mt-5 grid gap-3 lg:grid-cols-[1.3fr_.7fr]">
        <ImageEditSlider
          reference={NANO_BANANA_COMPONENT_EDITS[0]}
          variants={NANO_BANANA_COMPONENT_EDITS.slice(1)}
          title="Nano Banana · component edits"
          description="Drag the divider to compare the same product across the supplied edit samples."
          sliderLabel="Compare Nano Banana component edit samples"
        />
        {NANO_BANANA_TURN_EDIT && <article className="overflow-hidden rounded-xl border border-line bg-panel">
          <div className="p-3 sm:p-4">
            <h4 className="text-xs font-semibold text-ink">Nano Banana · 4-view product turn</h4>
            <p className="mt-1 text-[10px] leading-relaxed text-mute">Four views of the same product are grouped in one turn-edit sheet.</p>
          </div>
          <a href={NANO_BANANA_TURN_EDIT.src} target="_blank" rel="noreferrer" aria-label={`Open full-size image: ${NANO_BANANA_TURN_EDIT.alt}`} className="relative block aspect-[4/3] bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
            <Image src={NANO_BANANA_TURN_EDIT.src} alt={NANO_BANANA_TURN_EDIT.alt} fill sizes="(max-width: 1024px) 100vw, 35vw" className="object-contain" loading="lazy" />
          </a>
          <p className="px-3 py-2.5 text-[9px] font-medium text-mute">Nano Banana 2</p>
        </article>}
      </div>}

      <div role="group" aria-label="Filter image samples by model" className="mt-4 flex flex-wrap gap-1.5">
        {MODEL_FILTERS.map((filter) => {
          const count = filter.id === "all" ? MODEL_IMAGE_SHOWCASE.length : MODEL_IMAGE_SHOWCASE.filter((image) => image.modelId === filter.id).length;
          return <button key={filter.id} type="button" aria-pressed={activeModel === filter.id} onClick={() => { setActiveModel(filter.id); setShowAll(true); setActiveIndex(0); }} className={`min-h-9 rounded-full border px-3 py-1.5 text-[9px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${activeModel === filter.id ? "border-accent/50 bg-accent/15 text-ink" : "border-line bg-panel2/70 text-mute hover:text-ink"}`}>
            {filter.label}<span className="ml-1 opacity-65">{count}</span>
          </button>;
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[9px] font-medium text-ink">Explore the collection</p>
          <p className="mt-0.5 text-[9px] text-mute">Select a card or swipe to bring it into focus.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => move(-1)} aria-label="Previous image" disabled={visibleImages.length < 2} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-panel2/80 text-ink shadow-lg backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-panel disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"><ChevronLeft size={17} /></button>
          <button type="button" onClick={() => move(1)} aria-label="Next image" disabled={visibleImages.length < 2} className="grid h-11 w-11 place-items-center rounded-full border border-line bg-panel2/80 text-ink shadow-lg backdrop-blur-md transition hover:-translate-y-0.5 hover:bg-panel disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"><ChevronRight size={17} /></button>
        </div>
      </div>

      <div
        className="relative mt-2 h-[280px] overflow-hidden rounded-2xl bg-gradient-to-b from-panel2/50 via-panel/20 to-transparent sm:h-[480px] lg:h-[500px]"
        onMouseEnter={() => setIsInteracting(true)}
        onMouseLeave={() => setIsInteracting(false)}
        onFocusCapture={() => setIsInteracting(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsInteracting(false);
        }}
        onTouchStart={(event) => { (event.currentTarget as HTMLDivElement).dataset.touchStartX = String(event.touches[0]?.clientX ?? 0); }}
        onTouchEnd={(event) => {
          const start = Number((event.currentTarget as HTMLDivElement).dataset.touchStartX ?? 0);
          const delta = (event.changedTouches[0]?.clientX ?? start) - start;
          if (Math.abs(delta) > 45) move(delta < 0 ? 1 : -1);
        }}
        aria-label="Stacked image carousel"
      >
        {visibleImages.map((image, index) => {
          const offset = index - safeActiveIndex;
          const distance = Math.abs(offset);
          if (distance > 2) return null;
          const hasTransparentBackground = isTransparentShowcaseImage(image);
          const alt = hasTransparentBackground ? `${image.alt}, transparent background` : image.alt;
          const scale = distance === 0 ? 1 : distance === 1 ? 0.84 : 0.70;
          const opacity = distance === 0 ? 1 : distance === 1 ? 0.9 : 0.65;
          const brightness = distance === 0 ? 1 : distance === 1 ? 0.82 : 0.65;
          return <article
            key={image.id}
            className={`group absolute left-1/2 top-1/2 w-[82%] max-w-[600px] overflow-hidden rounded-2xl border border-white/15 bg-panel shadow-[0_26px_70px_-30px_rgba(0,0,0,0.8),0_8px_24px_-14px_rgba(0,0,0,0.55)] ring-1 ring-black/5 transition-[transform,opacity,filter,box-shadow] duration-[520ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none sm:w-[66%] ${distance === 2 ? "max-sm:hidden" : ""} ${distance === 0 ? "z-30" : distance === 1 ? "z-20" : "z-10"} ${distance > 0 ? "cursor-pointer hover:brightness-100" : ""}`}
            style={{
              transform: `translate(calc(-50% + ${offset * 42}%), -50%) scale(${scale})`,
              opacity,
              filter: `brightness(${brightness}) saturate(${distance === 0 ? 1 : 0.88})`,
              transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            <div className="relative aspect-[4/3] overflow-hidden" style={hasTransparentBackground ? {
              backgroundColor: "#f8fafc",
              backgroundImage: "conic-gradient(#cbd5e1 25%, #f8fafc 0 50%, #cbd5e1 0 75%, #f8fafc 0)",
              backgroundSize: "16px 16px",
            } : { backgroundColor: "var(--c-panel2)" }}>
              <Image src={image.src} alt={alt} fill sizes="(max-width: 640px) 82vw, 66vw" className="object-contain" priority={distance === 0} loading={distance === 0 ? "eager" : "lazy"} />
              <button type="button" onClick={() => setActiveIndex(index)} aria-label={`Show ${image.model}`} aria-pressed={distance === 0} tabIndex={distance === 0 ? -1 : 0} className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
                <span className="sr-only">Bring this image to the center</span>
              </button>
              {hasTransparentBackground && <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/70 px-2 py-1 text-[8px] font-semibold text-white">Transparent background</span>}
              <a href={image.src} target="_blank" rel="noreferrer" tabIndex={distance === 0 ? 0 : -1} aria-label={`Open full-size image: ${alt}`} className="absolute right-3 top-3 z-20 grid h-9 w-9 place-items-center rounded-full border border-white/25 bg-black/45 text-white opacity-0 shadow-lg backdrop-blur-md transition hover:bg-black/70 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><ArrowUpRight size={15} /></a>
              {distance === 0 && <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-black/85 via-black/35 to-transparent px-3 pb-3 pt-12 sm:px-5 sm:pb-5 sm:pt-16">
                <p className="max-w-full whitespace-normal break-words text-center text-sm font-semibold leading-snug tracking-tight text-white sm:text-base [overflow-wrap:anywhere]">{image.model}</p>
              </div>}
            </div>
          </article>;
        })}
      </div>

      <div className="mx-auto mt-3 h-1 w-full max-w-[240px] overflow-hidden rounded-full bg-panel2" role="progressbar" aria-label="Carousel position" aria-valuemin={1} aria-valuemax={Math.max(visibleImages.length, 1)} aria-valuenow={safeActiveIndex + 1}>
        <div className="h-full rounded-full bg-accent transition-[width] duration-500 ease-out" style={{ width: `${((safeActiveIndex + 1) / Math.max(visibleImages.length, 1)) * 100}%` }} />
      </div>

      {activeModel === "all" && images.length > INITIAL_COUNT && <button type="button" onClick={() => { setShowAll((value) => !value); setActiveIndex(0); }} aria-expanded={showAll} className="mx-auto mt-4 flex min-h-10 items-center justify-center rounded-lg border border-line bg-panel px-4 text-xs font-semibold text-ink transition hover:bg-panel2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        {showAll ? "Show fewer images" : `Show all ${images.length} images`}
      </button>}
    </section>
  );
}
