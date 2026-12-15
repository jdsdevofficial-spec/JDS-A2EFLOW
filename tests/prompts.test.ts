import { describe, expect, it } from "vitest";
import { DEFAULT_PARSE, MAX_PROMPTS, parsePrompts } from "../src/lib/prompts";

/**
 * The parser is how one prompt box feeds many nodes, so a bad split means the wrong text
 * lands on the wrong image. These are the shapes people actually paste.
 */

const parse = (text: string, opts: Record<string, any> = {}) =>
  parsePrompts(text, { ...DEFAULT_PARSE, ...opts }).prompts;

describe("splitting", () => {
  it("splits blank-line separated blocks", () => {
    expect(parse("a red car\n\nblue sky\n\nthree trees")).toEqual(["a red car", "blue sky", "three trees"]);
  });

  it("splits a numbered list and strips the numbers", () => {
    expect(parse("1. a red car\n2. blue sky\n3) three trees")).toEqual(["a red car", "blue sky", "three trees"]);
  });

  it("splits on a custom separator", () => {
    expect(parse("a red car --- blue sky", { separator: "---" })).toEqual(["a red car", "blue sky"]);
  });

  it("reads a JSON array of strings", () => {
    expect(parse('["a red car", "blue sky"]')).toEqual(["a red car", "blue sky"]);
  });

  it("reads one prompt per line when nothing else applies", () => {
    expect(parse("a red car\nblue sky")).toEqual(["a red car", "blue sky"]);
  });

  it("returns nothing for empty input instead of one blank prompt", () => {
    expect(parse("   \n\n ")).toEqual([]);
  });
});

describe("cleanup", () => {
  it("drops comment lines when asked", () => {
    expect(parse("# notes\na red car\n\n# more\nblue sky", { hashComments: true })).toEqual(["a red car", "blue sky"]);
  });

  it("de-duplicates, ignoring case by default", () => {
    expect(parse("a red car\n\nA Red Car\n\nblue sky")).toEqual(["a red car", "blue sky"]);
  });

  it("keeps line breaks inside a prompt when joinLines is off", () => {
    const prompts = parse("a red car\n\ncar #2\nshot from below", { joinLines: false });
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toBe("car #2\nshot from below");
    // …and joined into one line when the option is on (the default).
    expect(parse("a red car\n\ncar #2\nshot from below")[1]).toBe("car #2 shot from below");
  });

  it("honours the limit", () => {
    const text = Array.from({ length: 10 }, (_, i) => `prompt ${i}`).join("\n\n");
    expect(parse(text, { limit: 3 })).toHaveLength(3);
  });

  it("caps at MAX_PROMPTS so one paste cannot queue hundreds of generations", () => {
    const text = Array.from({ length: MAX_PROMPTS + 20 }, (_, i) => `prompt ${i}`).join("\n\n");
    expect(parse(text).length).toBeLessThanOrEqual(MAX_PROMPTS);
  });
});
