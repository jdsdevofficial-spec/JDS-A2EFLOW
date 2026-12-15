import { describe, expect, it } from "vitest";
import { parsePrompts } from "../src/lib/prompts";

/**
 * Pasted reference blocks: `LABEL — NAME [the actual prompt]`, one per paragraph.
 *
 * Splitting on `[` alone strands the leading label at the head of the previous segment and glues the
 * *next* label onto the tail of this one — so the label was sent to the model as part of the prompt.
 * Reported from a real paste; this is the exact text.
 */
const PASTE = `REFERENCES:

LOCATION — CRETACEOUS RAINFOREST DAWN [Photorealistic environment reference. Dense canopy. Film grain 10%.]

T-REX — TREX-JUV-01 [Photorealistic 3/4 front-left full body portrait. Juvenile male. Living animal.]

PARASAUROLOPHUS — PARA-ADULT-01 [Photorealistic 3/4 front-right full body portrait. Adult. Living animal.]`;

const opts = (o: Record<string, unknown> = {}) =>
  ({ mode: "separator", separator: "[", joinLines: true, stripBullets: true, dedupe: true, caseInsensitive: true, limit: 0, ...o }) as any;

describe("bracketed reference blocks", () => {
  it("drops the header before the first bracket", () => {
    const { prompts } = parsePrompts(PASTE, opts());
    expect(prompts).toHaveLength(3);
    expect(prompts[0]).not.toContain("REFERENCES");
    expect(prompts[0].toLowerCase()).not.toContain("location");
  });

  it("does not glue the next label onto the previous prompt", () => {
    const { prompts } = parsePrompts(PASTE, opts());
    // The old behaviour left "…Film grain 10%.] T-REX — TREX-JUV-01" as prompt #2.
    expect(prompts[0]).not.toContain("T-REX");
    expect(prompts[1]).not.toContain("PARASAUROLOPHUS");
    expect(prompts[2]).not.toContain("T-REX");
  });

  it("removes the closing bracket", () => {
    const { prompts } = parsePrompts(PASTE, opts());
    for (const p of prompts) expect(p.endsWith("]")).toBe(false);
  });

  it("keeps each prompt's own text intact and in order", () => {
    const { prompts } = parsePrompts(PASTE, opts());
    expect(prompts[0]).toContain("environment reference");
    expect(prompts[1]).toContain("front-left");
    expect(prompts[2]).toContain("front-right");
  });

  it("can be turned off to keep the labels", () => {
    const { prompts } = parsePrompts(PASTE, opts({ bracketBlocks: false }));
    expect(prompts).toHaveLength(4);
    expect(prompts[0]).toContain("REFERENCES");
  });

  it("also handles { } blocks", () => {
    const text = `A {first prompt}\nB {second prompt}`;
    const { prompts } = parsePrompts(text, opts({ separator: "{" }));
    expect(prompts).toEqual(["first prompt", "second prompt"]);
  });

  it("takes an unclosed final bracket to the end", () => {
    const text = `A [first]\nB [second still going`;
    const { prompts } = parsePrompts(text, opts());
    expect(prompts).toEqual(["first", "second still going"]);
  });

  it("does not change behaviour for a non-bracket separator", () => {
    // `---` lists must be untouched by the bracket logic.
    const text = "one\n---\ntwo\n---\nthree";
    const { prompts } = parsePrompts(text, opts({ separator: "---" }));
    expect(prompts).toEqual(["one", "two", "three"]);
  });

  it("leaves text that has no brackets alone", () => {
    const text = "just one prompt with [an aside] in the middle";
    const { prompts } = parsePrompts(text, opts({ separator: "[[[" }));
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("an aside");
  });

  it("is on by default for separator mode", () => {
    // The option must not depend on the caller remembering to set it.
    const { prompts } = parsePrompts(PASTE, opts({ bracketBlocks: undefined }));
    expect(prompts).toHaveLength(3);
  });

  it("strips the label from a single block too, not just from a list", () => {
    // `LOCATION — NAME [prompt]` on its own kept its label: the split loop only accepted a result of
    // more than one part, so a one-line reference list sent the label into the model as prompt text.
    const one = parsePrompts("LOCATION — RIVERBED [a shallow river at dawn]", { mode: "separator", separator: "[", bracketBlocks: true });
    expect(one.prompts).toEqual(["a shallow river at dawn"]);
  });
});
