import { describe, expect, it } from "vitest";

/**
 * Duration options per mode must match what the compatible API accepts.
 *
 * The API takes a fixed set of lengths per mode and rejects anything else with a bare
 * "Validation Failed": reference mode takes 3/4/5/10/15 s only (the node's validator says so), text
 * takes 5/10/15, while the image modes' slider and the extend control do reach 20. A control that
 * offers a length the API rejects wastes a generation; a control that hides a length the API
 * accepts makes it unreachable.
 *
 * Pinned as options rather than as a source string: the field definition is dynamic (options depend
 * on the mode), so only the rendered option list is the real answer.
 */

const optionsFor = async (params: Record<string, unknown>): Promise<{ value: string; label: string }[]> => {
  const { getDef, normalizeParams } = await import("../src/lib/registry");
  const def = getDef("a2e-video")!;
  const p = normalizeParams(def, params);
  const f = def.fields.find((x) => x.key === "video_time_sel")!;
  const opts = typeof f.options === "function" ? f.options(p) : (f.options ?? []);
  return opts as { value: string; label: string }[];
};

describe("A2E Video duration", () => {
  it("offers no 20 s in reference mode, where the API accepts only 3/4/5/10/15", async () => {
    const opts = await optionsFor({ gmode: "reference-to-video" });
    expect(opts.map((o) => o.value)).toEqual(["3", "4", "5", "10", "15"]);
  });

  it("offers 20 s in first-last-frame mode, which also accepts it", async () => {
    // First-last-frame uses the video_time slider, not the select, so check that range instead.
    const { getDef } = await import("../src/lib/registry");
    const def = getDef("a2e-video")!;
    const f = def.fields.find((x) => x.key === "video_time")!;
    expect(f.max).toBe(20);
  });

  it("keeps 20 s off text mode, where the API rejects anything but 5/10/15", async () => {
    const opts = await optionsFor({ gmode: "text-to-video" });
    expect(opts.map((o) => o.value)).toEqual(["5", "10", "15"]);
  });

  it("still offers the short lengths, so nothing was traded away", async () => {
    const opts = await optionsFor({ gmode: "reference-to-video" });
    expect(opts.map((o) => o.value)).toEqual(["3", "4", "5", "10", "15"]);
  });


});
