import { describe, expect, it } from "vitest";
import { DURATIONS, durationsFor } from "../src/lib/videoDurations";

describe("video duration choices", () => {
  it("offers declared model choices up to the active maximum", () => {
    expect(durationsFor("hailuo-2.3", 10)).toEqual([6, 10]);
    expect(durationsFor("hailuo-2.3", 8)).toEqual([6]);
    expect(durationsFor("veo-3.1", 7)).toEqual([]);
  });

  it("does not turn duration options into local price or billing assumptions", () => {
    expect(Object.keys(DURATIONS)).toContain("kling-4.0");
    expect(DURATIONS["kling-4.0"]).toEqual([3, 5, 10, 15, 20, 25, 30]);
  });
});
