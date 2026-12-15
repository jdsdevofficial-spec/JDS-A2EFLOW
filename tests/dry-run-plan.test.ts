import { describe, expect, it } from "vitest";
import { createDryRunPlan } from "../src/lib/dryRun";
import { makeNode } from "../src/lib/store";
import type { RuntimeState } from "../src/lib/types";

const model = (id: string, name: string) => ({
  ...makeNode("model", { x: 0, y: 0 }, { modelId: "a2e-image" }),
  id,
  data: { modelId: "a2e-image", title: name, params: {} },
});

describe("graph-level dry-run plan", () => {
  it("orders upstream models first and walks through utility nodes", () => {
    const upstream = model("upstream", "First image");
    const prompt = makeNode("prompt", { x: 0, y: 0 });
    prompt.id = "prompt";
    const downstream = model("downstream", "Video");
    const plan = createDryRunPlan(
      [downstream, prompt, upstream],
      [{ source: "upstream", target: "prompt" }, { source: "prompt", target: "downstream" }],
      {},
    );
    expect(plan.steps.map((step) => step.id)).toEqual(["upstream", "downstream"]);
    expect(plan.steps[1].dependencies).toEqual(["upstream"]);
  });

  it("distinguishes ready, reusable, blocked, and honestly priced work", () => {
    const ready = model("ready", "Ready");
    const reuse = model("reuse", "Reuse");
    const blocked = model("blocked", "Blocked");
    const runtime: Record<string, RuntimeState> = {
      ready: { status: "idle", quote: 5 },
      reuse: { status: "done", results: [{ type: "image", url: "https://asset.test/out.png" }], quote: 9 },
    };
    const plan = createDryRunPlan([ready, reuse, blocked], [], runtime, (id) => id === "blocked" ? { ok: false, reason: "Prompt is required" } : { ok: true });
    expect(plan.steps.map((step) => step.state)).toEqual(["ready", "reuse", "blocked"]);
    expect(plan.ready).toBe(1);
    expect(plan.reuse).toBe(1);
    expect(plan.blocked).toBe(1);
    expect(plan.estimatedCost).toBe(5);
  });

  it("does not present partial prices as a total and reports dependency cycles", () => {
    const a = model("a", "A");
    const b = model("b", "B");
    const unpriced = createDryRunPlan([a, b], [], { a: { status: "idle", quote: 5 }, b: { status: "idle" } });
    expect(unpriced.estimatedCost).toBeUndefined();
    expect(unpriced.unpriced).toBe(1);
    const cyclic = createDryRunPlan([a, b], [{ source: "a", target: "b" }, { source: "b", target: "a" }], {});
    expect(cyclic.cycle).toBe(true);
  });
});
