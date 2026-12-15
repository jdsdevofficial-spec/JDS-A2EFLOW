import { describe, expect, it } from "vitest";
import { fitBox, fitsInViewport } from "../src/lib/fit";

/**
 * Percentage layouts read percentages of the wrong axis — a maxHeight inside a 340px node
 * does nothing, so it collapsed to 0 and the media vanished.
 */

const RATIO = { "9:16": 9 / 16, "16:9": 16 / 9, "1:1": 1, "4:5": 4 / 5, "21:9": 21 / 9 };

describe("the box always fits the budget", () => {
  it("fits every common ratio in a square budget", () => {
    for (const [name, r] of Object.entries(RATIO)) {
      const b = fitBox(r, 340);
      expect(b.width, `${name} width`).toBeLessThanOrEqual(340);
      expect(b.height, `${name} height`).toBeLessThanOrEqual(340);
    }
  });

  it("a 9:16 clip is tall and narrow, not 340px wide", () => {
    const b = fitBox(RATIO["9:16"], 340);
    expect(b.height).toBe(340);
    expect(b.width).toBe(191); // 340 × 9/16
  });

  it("a 16:9 clip is wide and short", () => {
    const b = fitBox(RATIO["16:9"], 360);
    expect(b.width).toBe(360);
    expect(b.height).toBe(203);
  });

  it("keeps the media's own shape — height/width matches the ratio", () => {
    for (const [name, r] of Object.entries(RATIO)) {
      const b = fitBox(r, 500);
      expect(b.width / b.height, name).toBeCloseTo(r, 1);
    }
  });

  it("falls back to a square before the media reports its size", () => {
    expect(fitBox(undefined, 200)).toEqual({ width: 200, height: 200 });
    expect(fitBox(0, 200)).toEqual({ width: 200, height: 200 });
    expect(fitBox(NaN, 200)).toEqual({ width: 200, height: 200 });
  });
});

describe("the full-screen viewer", () => {
  // The close button and the video controls both need room; a portrait clip must still fit.
  it("fits a portrait video inside a laptop viewport with the controls visible", () => {
    const vw = 1280, vh = 720, pad = 80;
    const b = fitBox(RATIO["9:16"], vh - pad);
    expect(fitsInViewport(b, vw - pad, vh - pad)).toBe(true);
    expect(b.height).toBe(640);
  });

  it("fits on a short phone screen too", () => {
    const vw = 390, vh = 664, pad = 40;
    for (const r of Object.values(RATIO)) {
      const b = fitBox(r, Math.min(vw, vh) - pad);
      expect(fitsInViewport(b, vw - pad, vh - pad), `ratio ${r}`).toBe(true);
    }
  });
});
