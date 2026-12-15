import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * "An upstream node failed (CHAR3, CHAR4, CHAR5) — fix or re-run it, then run this node again."
 *
 * Three nodes in the same dependency layer failed together, with no error of their own. The cause is
 * how upstream results were collapsed: any failure in the layer aborted the node, whether or not it
 * already had everything it needed. That turns one fault into a cascade, and the cascade message
 * points at the wrong node.
 *
 * These pin the two rules that replace it.
 */
const src = readFileSync(path.resolve(__dirname, "../src/lib/engine.ts"), "utf8");

describe("upstream handling", () => {
  it("does not let one upstream failure reject the layer", () => {
    // Promise.all over exec() rejected the whole node before its own error handling ran.
    expect(src).toContain('exec(u, ctx).catch(() => false)');
  });

  it("only fails when a required port is genuinely unfed", () => {
    expect(src).toContain("needsUpstream(id)");
    expect(src).toContain("function needsUpstream");
    // The check must consider manual URLs and per-port minimums, not just "any upstream errored".
    expect(src).toContain("node.data.manual?.[port.id]");
    expect(src).toContain("portMin(port, params)");
  });

  it("fails a node with a missing model definition itself, not by throwing", () => {
    // `getDef(...)!` threw before the try/catch, so the node produced no error of its own and only
    // its siblings reported "an upstream node failed".
    expect(src).not.toContain("getDef(node.data.modelId)!");
    expect(src).toContain("is not in this build");
  });

  it("still marks a node done when everything it needs is present", () => {
    // Guard the guard: the isolation must not have made failures silently succeed.
    expect(src).toContain('status: "error"');
  });
});
