/**
 * Fit a media box inside a square budget without cropping it.
 *
 * The bug this exists for: media was laid out with `width: 100%` plus a max height, so a
 * 9:16 clip became a 1080px-tall element in a 340px node and overflowed (or was cropped).
 * The rule here is simple — the ratio decides which side is constrained.
 */
export interface FitBox {
  width: number;
  height: number;
}

export function fitBox(ratio: number | undefined, max: number): FitBox {
  if (!ratio || !Number.isFinite(ratio) || ratio <= 0) return { width: max, height: max };
  return ratio >= 1
    ? { width: max, height: Math.round(max / ratio) }
    : { width: Math.round(max * ratio), height: max };
}

/** Does the box fit inside a viewport, given the space the chrome takes? */
export function fitsInViewport(box: FitBox, vw: number, vh: number): boolean {
  return box.width <= vw && box.height <= vh;
}

/**
 * The longest-side budget that makes media of `ratio` fit inside a `w × h` box.
 *
 * `fitBox` sizes from a longest-side budget; this derives that budget from a real box, so media
 * grows with a resized node instead of sitting at a fixed pixel cap. Landscape is bound by the
 * box width, portrait by its height; an unknown ratio takes the square-ish safe side until the
 * media reports its real one.
 */
export function fitInBox(ratio: number | undefined, box: { w: number; h: number }): number {
  const w = Math.max(1, box.w);
  const h = Math.max(1, box.h);
  if (!ratio || !Number.isFinite(ratio) || ratio <= 0) return Math.min(w, h);
  return ratio >= 1 ? Math.min(w, h * ratio) : Math.min(h, w / ratio);
}
