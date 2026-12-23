"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import Image from "next/image";
import type { ModelImageShowcaseItem } from "./model-image-showcase-data";

type ImageEditSliderProps = {
  reference: ModelImageShowcaseItem;
  variants: ModelImageShowcaseItem[];
  title: string;
  description: string;
  sliderLabel: string;
  referenceLabel?: string;
  variantLabel?: (variant: ModelImageShowcaseItem) => string;
  aspectClass?: string;
};

/** Draggable reveal slider for comparing supplied image-edit samples. */
export function ImageEditSlider({
  reference,
  variants,
  title,
  description,
  sliderLabel,
  referenceLabel = reference.model,
  variantLabel = (variant) => variant.model,
  aspectClass = "aspect-[4/3]",
}: ImageEditSliderProps) {
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const [position, setPosition] = useState(50);
  const activePointer = useRef<number | null>(null);
  const activeVariant = variants.find((variant) => variant.id === variantId) ?? variants[0];
  if (!activeVariant) return null;

  const updateFromPointer = (clientX: number, bounds: DOMRect) => {
    if (!bounds.width) return;
    setPosition(Math.min(95, Math.max(5, ((clientX - bounds.left) / bounds.width) * 100)));
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    activePointer.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event.clientX, event.currentTarget.getBoundingClientRect());
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId) return;
    updateFromPointer(event.clientX, event.currentTarget.getBoundingClientRect());
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <section aria-labelledby={`${sliderLabel}-title`} className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="p-3 sm:p-4">
        <h4 id={`${sliderLabel}-title`} className="text-xs font-semibold text-ink">{title}</h4>
        <p className="mt-1 text-[10px] leading-relaxed text-mute">{description}</p>
      </div>
      <div
        data-testid="image-comparison-surface"
        className={`relative ${aspectClass} select-none overflow-hidden bg-[#e8e8e6] [touch-action:pan-y]`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <Image src={reference.src} alt={`${reference.model} ${reference.caption}, ${referenceLabel}`} fill sizes="(max-width: 768px) 100vw, 50vw" className="pointer-events-none object-contain" priority />
        <div className="pointer-events-none absolute inset-0" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
          <Image src={activeVariant.src} alt={`${activeVariant.model} ${activeVariant.caption}, ${variantLabel(activeVariant)}`} fill sizes="(max-width: 768px) 100vw, 50vw" className="pointer-events-none object-contain" />
        </div>
        <span className="pointer-events-none absolute left-2 top-2 max-w-[48%] whitespace-normal break-words rounded-md bg-black/75 px-1.5 py-1 text-center text-[8px] font-semibold leading-tight text-white sm:px-2 sm:text-[9px] [overflow-wrap:anywhere]">{referenceLabel}</span>
        <span className="pointer-events-none absolute right-2 top-2 max-w-[48%] whitespace-normal break-words rounded-md bg-black/75 px-1.5 py-1 text-center text-[8px] font-semibold leading-tight text-white sm:px-2 sm:text-[9px] [overflow-wrap:anywhere]">{variantLabel(activeVariant)}</span>
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.3)]" style={{ left: `${position}%` }}>
          <span className="absolute left-1/2 top-1/2 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/80 bg-black/70 text-white shadow-lg"><span className="text-sm leading-none">↔</span></span>
        </div>
      </div>
      <div className="space-y-3 p-3 sm:p-4">
        <label className="block text-[9px] font-medium text-mute">
          <span className="mb-1.5 flex justify-between"><span>{referenceLabel}</span><span>{variantLabel(activeVariant)}</span></span>
          <input
            type="range"
            min={5}
            max={95}
            value={position}
            aria-label={sliderLabel}
            aria-valuetext={`${Math.round(position)}% showing ${variantLabel(activeVariant)}`}
            onChange={(event) => setPosition(Number(event.target.value))}
            className="h-5 w-full cursor-ew-resize accent-emerald-400"
          />
        </label>
        {variants.length > 1 && <div role="group" aria-label={`Choose comparison for ${title}`} className="flex flex-wrap gap-1.5">
          {variants.map((variant) => <button
            key={variant.id}
            type="button"
            aria-pressed={activeVariant.id === variant.id}
            onClick={() => { setVariantId(variant.id); setPosition(50); }}
            className={`min-h-8 rounded-full border px-2.5 text-[9px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${activeVariant.id === variant.id ? "border-accent/50 bg-accent/15 text-ink" : "border-line bg-panel2 text-mute hover:text-ink"}`}
          >{variantLabel(variant)}</button>)}
        </div>}
      </div>
    </section>
  );
}
