import { describe, expect, it } from "vitest";
import { makeNode, portMaxFor } from "../src/lib/store";
import { MODELS } from "../src/lib/registry";

/**
 * Unknown model ids must never crash the app.
 *
 * A saved workflow can reference a model that no longer exists (removed, or
 * gated out of this build). `makeNode` and `portMaxFor` used to assert
 * `getDef(...)!` — one stale id threw a TypeError on every render of that node
 * and dropped the user on the error page. Both now degrade gracefully; these
 * pins keep it that way. (The rest of the codebase already uses
 * `getDef(...)?.` — this file covers the two places that didn't.)
 */

const GONE = "no-such-model-any-more";

describe("unknown model ids degrade, never crash", () => {
  it("makeNode keeps the id and creates the node with empty params", () => {
    const n = makeNode("model", { x: 0, y: 0 }, { modelId: GONE });
    expect(n.type).toBe("model");
    expect((n.data as any).modelId).toBe(GONE);
    expect((n.data as any).params).toEqual({});
  });

  it("portMaxFor falls back to the port's static max", () => {
    const n = makeNode("model", { x: 0, y: 0 }, { modelId: GONE });
    const cap = portMaxFor(n, { id: "in", type: "image", label: "Input", max: 4 });
    expect(cap).toBe(4);
    // …and a port without a static max still returns a usable number.
    const loose = portMaxFor(n, { id: "in", type: "image", label: "Input", max: undefined as unknown as number });
    expect(Number.isFinite(loose)).toBe(true);
    expect(loose).toBe(1);
  });

  it("a real model still gets its default params and computed caps", () => {
    const real = MODELS[0];
    const n = makeNode("model", { x: 0, y: 0 }, { modelId: real.id });
    expect((n.data as any).modelId).toBe(real.id);
    // defaultParams fills something for a known def — not the empty fallback.
    expect(Object.keys((n.data as any).params).length).toBeGreaterThan(0);
  });
});
