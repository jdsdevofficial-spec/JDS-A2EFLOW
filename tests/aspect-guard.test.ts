import { describe, expect, it } from "vitest";
import { aspectMismatch, requestedRatio } from "../src/lib/fit";

/**
 * Result cards flag a rendered aspect that drifted from what the node asked for —
 * the post-render half of the audit's pre-run `aspect_mismatch` check.
 */

describe("requestedRatio", () => {
  it("reads whichever ratio param the model uses", () => {
    expect(requestedRatio({ aspect_ratio: "16:9" })).toEqual({ value: 16 / 9, label: "16:9" });
    expect(requestedRatio({ ratio: "9:16" })).toEqual({ value: 9 / 16, label: "9:16" });
    expect(requestedRatio({ aspect_ratio: "1:1" })).toEqual({ value: 1, label: "1:1" });
    expect(requestedRatio({ aspect_ratio: "2.39:1" })?.value).toBeCloseTo(2.39, 5);
  });

  it("treats auto-style values and missing params as no claim", () => {
    expect(requestedRatio({ aspect_ratio: "auto" })).toBeNull();
    expect(requestedRatio({ ratio: "adaptive" })).toBeNull();
    expect(requestedRatio({ ratio: "source" })).toBeNull();
    expect(requestedRatio({})).toBeNull();
    expect(requestedRatio(undefined)).toBeNull();
    expect(requestedRatio({ aspect_ratio: "wide-ish" })).toBeNull();
    // aspect_ratio wins when a model happens to carry both.
    expect(requestedRatio({ aspect_ratio: "16:9", ratio: "1:1" })?.label).toBe("16:9");
  });
});

describe("aspectMismatch", () => {
  it("stays quiet within tolerance and on either side of a missing value", () => {
    expect(aspectMismatch(16 / 9, 16 / 9)).toBe(false);
    expect(aspectMismatch(1.7, 16 / 9)).toBe(false); // 4.3% drift — inside 6%
    expect(aspectMismatch(undefined, 16 / 9)).toBe(false);
    expect(aspectMismatch(1.777, null)).toBe(false);
    expect(aspectMismatch(0, 1)).toBe(false);
  });

  it("flags a real drift in either direction", () => {
    expect(aspectMismatch(1, 16 / 9)).toBe(true); // square delivered for widescreen
    expect(aspectMismatch(9 / 16, 16 / 9)).toBe(true); // portrait delivered for widescreen
    expect(aspectMismatch(1.5, 16 / 9)).toBe(true); // 3:2 delivered for 16:9
  });
});
