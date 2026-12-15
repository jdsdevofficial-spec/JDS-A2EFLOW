import { describe, expect, it } from "vitest";
import { exactModelName, exactModelTier, MODEL_PARAM_KEYS } from "../src/lib/modelName";
import { MODELS, getDef } from "../src/lib/registry";

/**
 * Result labels must name the exact model, not the family. "GPT Image" covers seven models and
 * "Nano Banana" five — a label that stops at the family throws away the one fact you need when two
 * outputs sit side by side and look different.
 */
describe("exact model naming", () => {
  it("resolves the tier parameter to its declared label", () => {
    const def = getDef("nano-banana")!;
    expect(exactModelName(def, { model: "nano-banana-pro" })).toBe("Nano Banana · Nano Banana Pro");
    expect(exactModelName(def, { model: "nano-banana-2-lite" })).toBe("Nano Banana · Nano Banana 2 Lite");
  });

  it("picks the right kind of parameter for each family shape", () => {
    // image families use `model`, video some use `model_version`, A2E Image uses `model_type`.
    expect(exactModelTier(getDef("gpt-image")!, { model: "gpt-image-2.6-flare" })).toBe("gpt-image-2.6-flare");
    expect(exactModelTier(getDef("a2e-image")!, { model_type: "a2e-v3" })).toBe("A2E v3");
    expect(exactModelTier(getDef("a2e-video")!, { model_version: "a2e-v2-flash" })).toContain("v2 Flash");
  });

  it("falls back to the family name when there is no tier parameter", () => {
    const single = MODELS.find((m) => !m.fields.some((f) => (MODEL_PARAM_KEYS as readonly string[]).includes(f.key)));
    if (single) expect(exactModelName(single, {})).toBe(single.name);
  });

  it("falls back to the raw value when an option declares no label", () => {
    // gpt-image declares bare strings, so the value *is* the name — but it must still appear.
    expect(exactModelName(getDef("gpt-image")!, { model: "gpt-image-2" })).toContain("gpt-image-2");
  });

  it("never renders an empty or undefined label", () => {
    for (const def of MODELS) {
      const out = exactModelName(def, {});
      expect(out.length).toBeGreaterThan(0);
      expect(out).not.toContain("undefined");
      expect(out).not.toContain("NaN");
    }
  });

  it("resolves every declared default to something inside its own option list", () => {
    // The label is only as good as this: a default naming a value that isn't offered would ship a
    // label straight from the raw value, which is the failure this feature exists to avoid.
    for (const def of MODELS) {
      const field = def.fields.find((f) => (MODEL_PARAM_KEYS as readonly string[]).includes(f.key));
      if (!field || typeof field.options === "function") continue;
      const values = (field.options as any[]).map((o) => String(o.value));
      expect(values, `${def.id}.${field.key} default`).toContain(String(field.def));
    }
  });

  it("is stable across calls (cached, not recomputed into a different answer)", () => {
    const def = getDef("a2e-image")!;
    const a = exactModelName(def, { model_type: "a2e-v2" });
    const b = exactModelName(def, { model_type: "a2e-v2" });
    expect(a).toBe(b);
  });
});

describe("history labelling", () => {
  it("no longer tags rows as coming from history", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(__dirname + "/../src/components/DownloadsPanel.tsx", "utf8");
    expect(src).not.toContain(">history</span>");
    // The source field existed only to drive that badge.
    expect(src).not.toMatch(/source: "run" \| "history"/);
  });
});
