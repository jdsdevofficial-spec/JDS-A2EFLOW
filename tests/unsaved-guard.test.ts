import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { makeNode, useStore, workflowUnsaved } from "../src/lib/store";

const wf = (name: string, n: number) => ({
  name,
  nodes: Array.from({ length: n }, (_, i) => makeNode("note", { x: i * 10, y: 0 })),
  edges: [],
});

describe("unsaved-work guard", () => {
  it("a freshly loaded workflow is safe", () => {
    useStore.getState().load(wf("A", 1), { force: true });
    expect(workflowUnsaved()).toBe(false);
  });

  it("edits after loading make it unsaved", () => {
    useStore.getState().load(wf("A", 1), { force: true });
    useStore.setState((s) => ({ nodes: [...s.nodes, makeNode("prompt", { x: 5, y: 5 })] }));
    expect(workflowUnsaved()).toBe(true);
  });

  it("switching with unsaved edits asks first and keeps the current workflow", () => {
    useStore.getState().load(wf("A", 1), { force: true });
    useStore.setState((s) => ({ nodes: [...s.nodes, makeNode("prompt", { x: 5, y: 5 })] }));
    expect(useStore.getState().load(wf("B", 2))).toBe(false);
    const s = useStore.getState();
    expect(s.modal).toBe("unsaved");
    expect(s.name).toBe("A");
    expect(s.pendingLoad?.name).toBe("B");
    // and force completes the switch
    expect(useStore.getState().load(wf("B", 2), { force: true })).toBe(true);
    expect(useStore.getState().name).toBe("B");
    expect(useStore.getState().modal).toBe(null);
    expect(workflowUnsaved()).toBe(false);
  });

  it("switching without edits goes straight through", () => {
    useStore.getState().load(wf("A", 1), { force: true });
    useStore.getState().load(wf("B", 2));
    expect(useStore.getState().name).toBe("B");
    expect(useStore.getState().modal).toBe(null);
  });

  it("template and library open actions keep the unsaved decision visible", () => {
    const source = readFileSync(new URL("../src/components/Overlays.tsx", import.meta.url), "utf8");
    expect(source).toContain("if (!S().load(t.build())) return;");
    expect(source).toContain("if (!S().load(wf)) return;");
  });

  it("an empty canvas is never 'unsaved'", () => {
    useStore.getState().load({ name: "Empty", nodes: [], edges: [] }, { force: true });
    expect(workflowUnsaved()).toBe(false);
    useStore.getState().load(wf("B", 1));
    expect(useStore.getState().name).toBe("B");
  });
});
