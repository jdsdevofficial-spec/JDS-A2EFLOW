import { makeNode, useStore, type Workflow } from "../src/lib/store";
import { setAuth } from "../src/lib/api";
import type { FlowNode } from "../src/lib/types";

export { useStore, makeNode };

/** Start every test from an empty canvas with a fake key so quotes/requests build. */
export function fresh() {
  useStore.getState().load({ nodes: [], edges: [], name: "test" } as Workflow, { force: true });
  setAuth("sk_test", "https://cheap.dev");
  useStore.getState().set({ apiKeySet: true, modal: null });
  useStore.getState().set({ log: [] });
}

export function model(modelId: string, params: Record<string, any> = {}): FlowNode {
  const n = makeNode("model", { x: 0, y: 0 }, { modelId });
  n.data.params = { ...n.data.params, ...params };
  useStore.getState().addNode(n);
  return n;
}

/** Attach a text prompt node, which most models require before a body can be built. */
export function withPrompt(node: FlowNode, text = "a cinematic shot, 35mm") {
  const p = makeNode("prompt", { x: -400, y: 0 });
  p.data.text = text;
  useStore.getState().addNode(p);
  useStore.getState().connect({ source: p.id, target: node.id, targetHandle: "prompt", sourceHandle: null } as any);
  return node;
}
