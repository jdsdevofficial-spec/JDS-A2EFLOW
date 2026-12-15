import { beforeEach, describe, expect, it } from "vitest";
import { subworkflowLibrary, useStore } from "../src/lib/store";
import { makeNode } from "../src/lib/store";

beforeEach(() => {
  localStorage.removeItem("a2e-flow:subworkflows");
  useStore.getState().load({ name: "source", nodes: [], edges: [] }, { force: true });
});

describe("reusable subworkflows", () => {
  it("saves selected nodes with internal wires and inserts them with fresh identities", () => {
    const prompt = makeNode("prompt", { x: 0, y: 0 });
    prompt.id = "prompt-source";
    const model = makeNode("model", { x: 300, y: 0 }, { modelId: "a2e-image" });
    model.id = "model-source";
    useStore.getState().load({
      name: "source",
      nodes: [prompt, model],
      edges: [{ id: "internal", source: prompt.id, target: model.id, targetHandle: "prompt" }],
    }, { force: true });
    useStore.setState((state) => ({ nodes: state.nodes.map((node) => ({ ...node, selected: true })) }));
    expect(useStore.getState().saveSelectedSubworkflow("Reusable prompt-to-image")).toBe(true);
    const saved = subworkflowLibrary.list()["Reusable prompt-to-image"];
    expect(saved.nodes).toHaveLength(2);
    expect(saved.edges).toHaveLength(1);

    useStore.getState().load({ name: "target", nodes: [makeNode("note", { x: 0, y: 0 })], edges: [] }, { force: true });
    const existing = useStore.getState().nodes[0].id;
    useStore.getState().insertSubworkflow(saved);
    const nodes = useStore.getState().nodes;
    const inserted = nodes.filter((node) => node.id !== existing);
    const ids = new Set(inserted.map((node) => node.id));
    expect(inserted).toHaveLength(2);
    expect(ids.has("prompt-source")).toBe(false);
    expect(useStore.getState().edges).toHaveLength(1);
    expect(ids.has(useStore.getState().edges[0].source)).toBe(true);
    expect(ids.has(useStore.getState().edges[0].target)).toBe(true);
  });

  it("does not save when the name is empty or nothing is selected", () => {
    expect(useStore.getState().saveSelectedSubworkflow(" ")).toBe(false);
    expect(useStore.getState().saveSelectedSubworkflow("Empty")).toBe(false);
    expect(subworkflowLibrary.list()).toEqual({});
  });
});
