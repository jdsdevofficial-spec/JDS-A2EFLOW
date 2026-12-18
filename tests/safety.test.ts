import { describe, expect, it } from "vitest";
import { MODELS } from "../src/lib/registry";
import {
  BLOCKED_FIELD_KEYS,
  BLOCKED_MODEL_IDS,
  gateModels,
  stripBlockedBody,
  type AnyModel,
} from "../src/lib/safety";

/**
 * The gated build is a deliverable offered for sale, so its guarantees are tested rather than
 * assumed.
 *
 * Two states are legitimate and the suite passes in both:
 *
 *  - **Working tree** (models present): the gate functions are exercised directly.
 *  - **Stripped tree** (`scripts/strip-for-safe-build.mjs --apply` ran): the blocked models and
 *    fields are gone from the source, so the "did the gate work" assertions are vacuous and the
 *    state assertion takes over.
 *
 * A test that only passed in one state would either break the safe build or hide a broken gate.
 */

/** Minimal model shaped like the registry's, for testing the pure functions. */
const fake = (id: string, keys: string[]): AnyModel =>
  ({ id, name: id, group: "Test", kind: "tool", fields: keys.map((key) => ({ key, type: "toggle" as const, label: key })) }) as AnyModel;

describe("gate functions", () => {
  // An empty block list has no models to gate: the model list is already clean, and the mechanism
  // is exercised in the source repository that ships it. Asserting removal here would fail against
  // a correct build. The field/body strips key on BLOCKED_FIELD_KEYS — independent of the model
  // list — so they get their own switch.
  const gating = BLOCKED_MODEL_IDS.length > 0;
  const gatingFields = BLOCKED_FIELD_KEYS.length > 0;

  it.skipIf(!gating)("removes blocked models and keeps the rest", () => {
    const list = [fake("keep-me", []), fake(BLOCKED_MODEL_IDS[0], []), fake("also-keep", [])];
    const out = gateModels(list);
    expect(out.map((m) => m.id)).toEqual(["keep-me", "also-keep"]);
  });

  it.skipIf(!gatingFields)("strips filter-disabling fields from surviving models", () => {
    const out = gateModels([fake("x", ["prompt", ...BLOCKED_FIELD_KEYS])]);
    expect(out[0].fields.map((f) => f.key)).toEqual(["prompt"]);
  });

  it.skipIf(!gatingFields)("does not mutate its input", () => {
    const list = [fake("x", [...BLOCKED_FIELD_KEYS])];
    gateModels(list);
    expect(list[0].fields).toHaveLength(BLOCKED_FIELD_KEYS.length);
  });

  it.skipIf(!gatingFields)("strips a filter-disabling key from an outgoing request body", () => {
    // A restored workflow or an imported graph could still carry the value.
    const body: Record<string, unknown> = { prompt: "x" };
    for (const k of BLOCKED_FIELD_KEYS) body[k] = true;
    expect(stripBlockedBody(body)).toEqual({ prompt: "x" });
  });

  it("is a complete canvas in a build with no blocked models", () => {
    if (!gating) expect(MODELS.every((m) => !BLOCKED_MODEL_IDS.includes(m.id))).toBe(true);
  });

  it.skipIf(!gatingFields)("keeps the provider's own flag on A2E models' requests", () => {
    const body: Record<string, unknown> = { prompt: "x", force_generate: true };
    expect(stripBlockedBody(body, "A2E")).toEqual({ prompt: "x", force_generate: true });
  });

  it("leaves non-objects alone", () => {
    expect(stripBlockedBody(null)).toBe(null);
    expect(stripBlockedBody("body" as never)).toBe("body");
  });
});

describe("repository state", () => {
  it("offers only the owner-approved likeness models", () => {
    // Owner override (2026-12-16): actor swap and head swap are back in the product; face swap and
    // virtual try-on stay out. The stripped tree carries none of them, so both states pass.
    const likeness = ["faceSwap", "headSwap", "actorSwap", "tryOn"];
    const approved = new Set(["actorSwap", "headSwap"]);
    const offered = likeness.filter((id) => MODELS.some((m) => m.id === id));
    expect(offered.every((id) => approved.has(id)), `unapproved likeness model offered: ${offered.join(", ")}`).toBe(true);
    expect(offered).not.toContain("faceSwap");
    expect(offered).not.toContain("tryOn");
    for (const m of MODELS) {
      if (m.group === "A2E") continue; // the provider's own force_generate lives here, on purpose
      for (const f of m.fields) expect(BLOCKED_FIELD_KEYS).not.toContain(f.key);
    }
  });

  it("keeps a full-featured canvas", () => {
    expect(MODELS.length).toBeGreaterThan(35);
  });

  it("offers the provider's own force_generate only on A2E models", () => {
    // Owner's call (2026-12-05): the flag is A2E's documented parameter on its own models —
    // restored there — and no other model may carry it. Z-Image rides on the A2E Image node but
    // is not an A2E model, so its toggle is hidden by the field's `show` gate.
    const holders = MODELS.filter((m) => m.fields.some((f) => f.key === "force_generate")).map((m) => m.id);
    expect(holders.sort()).toEqual(["a2e-image", "a2e-video"]);
  });
});
