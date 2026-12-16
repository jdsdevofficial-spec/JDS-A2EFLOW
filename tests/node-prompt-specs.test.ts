import { describe, expect, it } from "vitest";
import { promptSpecs } from "../src/lib/nodeSpecs";
import { getDef } from "../src/lib/registry";
import { readDirectives } from "../src/lib/directives";

/**
 * A prompt's settings, reflected on the node that receives it.
 *
 * The parser hands one block to many models, so "9:16 vertical, 3 seconds, 8K" is a different
 * statement at every node: honoured here, not offered there, refused on a node set by hand. The rule
 * the user set is the second half of that — **stick to the set parameters** — so a node that already
 * has a value keeps it, and the row says so instead of looking applied.
 *
 * These pin the three outcomes against real registry models, because the failure mode is a plausible
 * value going somewhere the model never published.
 */

const BLOCK = "medium shot, handheld, photorealistic, 9:16 vertical, 3 seconds, 8K resolution.";
const specs = (modelId: string, params: Record<string, unknown>, text = BLOCK) =>
  promptSpecs(getDef(modelId)!, params, text);
const by = (rows: ReturnType<typeof specs>, label: string) => rows.find((r) => r.label === label)!;

describe("reading a resolution out of a prompt", () => {
  it("finds the forms people write", () => {
    const kinds = (t: string) => readDirectives(t).filter((d) => d.kind === "resolution").map((d) => d.value);
    expect(kinds("a fox, 8K")).toEqual(["8K"]);
    expect(kinds("a fox, 4k".toUpperCase())).toEqual(["4K"]);
    expect(kinds("a fox in 1080p")).toEqual(["1080P"]);
    expect(kinds("render at 2K resolution")).toEqual(["2K"]);
  });

  it("does not read ordinary words as resolutions", () => {
    // "8-bit", "3 000", "2 keys" and a bare "9" are not resolutions, and inventing one would set a
    // model to a value its own list may not even contain.
    for (const t of ["an 8-bit palette", "3 000 birds", "2 keys on a piano", "three shots", "24 fps"]) {
      expect(readDirectives(t).filter((d) => d.kind === "resolution"), t).toEqual([]);
    }
  });
});

describe("applying a prompt's settings to a node", () => {
  it("sets a resolution the model offers, in the model's own spelling", () => {
    // Kling Image 4.0 publishes "8k" lower-case; the prompt said "8K". The request must carry the
    // model's spelling, not the prose's.
    const rows = specs("kling-image", { model: "kling-image-4.0", output_type: "single" });
    const r = by(rows, "Resolution");
    expect(r.status).toBe("applied");
    expect(r.asked).toBe("8K");
  });

  it("refuses 8K on a model that tops out at 2K, and names what it does offer", () => {
    // The reported case, almost word for word. Not rounded up, not sent anyway: refused, with the
    // model's own list in the row.
    const r = by(specs("kling-image", { model: "kling-image-3.0" }), "Resolution");
    expect(r.status).toBe("unsupported");
    expect(r.reason).toContain("1k");
    expect(r.reason).toContain("2k");
    expect(r.reason).not.toContain("8k");
  });

  it("says a model has no resolution control at all, rather than pretending", () => {
    const r = by(specs("grok-image", {}), "Resolution");
    expect(r.status).toBe("unsupported");
    expect(r.reason).toMatch(/no resolution control/);
  });

  it("keeps the node's value when the prompt asks for something else", () => {
    // "Stick to the set parameters": A2E Video's image mode accepts 3 s, the node is set to 8, and the
    // prompt says 3. Expressible, and simply not what was asked — the node keeps 8, the row says both.
    const r = by(specs("a2e-video", { gmode: "image-to-video", video_time: "8" }), "Duration");
    expect(r.status).toBe("conflict");
    expect(r.field).toBe("video_time");  // the slider the image modes show
    expect(r.current).toBe("8");
    expect(r.asked).toBe("3 s");
  });

  it("refuses a duration the model's list does not contain, even though it has the control", () => {
    // Wan 2.5 offers 5 or 10 and nothing else, so 3 s is not a setting it can take. Refused with the
    // list, never rounded to 5.
    const r = by(specs("wan-2.5", { mode: "image-to-video", duration: "10" }), "Duration");
    expect(r.status).toBe("unsupported");
    expect(r.reason).toBe("this model offers 5, 10");
  });

  it("does not call it a conflict when the model simply has no such control", () => {
    // This was a real defect: the refusal was matched by comparing a formatted value ("3s") to a
    // label ("3 s"), the match failed, and "no duration control" was reported as a conflict against a
    // node value of "—". The three outcomes have to be distinguishable or the row is noise.
    const r = by(specs("a2e-image", { model_type: "a2e-v3" }), "Duration");
    expect(r.status).toBe("unsupported");
    expect(r.reason).toMatch(/no duration control/);
    expect(r.current).toBeUndefined();
  });

  it("applies an aspect ratio written in camelCase too", () => {
    // Veo 3.1 stores its ratio as `aspectRatio`. The key list was snake_case only, so a prompt asking
    // for 16:9 on Veo was silently ignored and reported as "no aspect-ratio control".
    const r = by(specs("veo-3.1", {}, "a city at dusk, 16:9 landscape"), "Aspect ratio");
    expect(r.status).toBe("applied");
  });

  it("reads nothing from an empty prompt, and no row for a prompt with no settings", () => {
    expect(specs("seedream", { model_version: "5.5" }, "")).toEqual([]);
    expect(specs("seedream", { model_version: "5.5" }, "a fox curled asleep in fresh snow")).toEqual([]);
  });

  it("names the control that is actually on screen, not a hidden sibling", () => {
    // A2E Video has two duration controls: `video_time` for image modes, `video_time_sel` for
    // text-to-video. Picking by "first key present in defaults" named the hidden slider while the
    // value went to the visible one, so the mark would have landed on a control that is not shown.
    const r = by(specs("a2e-video", { gmode: "text-to-video" }), "Duration");
    expect(r.field).toBe("video_time_sel");
  });

  it("marks which control each row belongs to, so the field can be marked too", () => {
    const rows = specs("seedream", { model_version: "5.5" });
    expect(by(rows, "Aspect ratio").field).toBe("aspect_ratio");
    expect(by(rows, "Aspect ratio").value).toBe("9:16");
    expect(by(rows, "Resolution").field).toBe("resolution");
  });

  it("treats a pinned default value as a conflict instead of applied", () => {
    const rows = promptSpecs(
      getDef("a2e-image")!,
      { model_type: "a2e-v3", aspect_ratio: "1:1" },
      "portrait 9:16",
      ["aspect_ratio"],
    );
    expect(by(rows, "Aspect ratio")).toMatchObject({ status: "conflict", current: "1:1", field: "aspect_ratio" });
  });
});
