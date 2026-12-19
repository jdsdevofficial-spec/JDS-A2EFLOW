import { beforeEach, describe, expect, it } from "vitest";
import { MODELS, defaultParams } from "../src/lib/registry";
import { buildRequest } from "../src/lib/build";
import { fresh, makeNode, useStore } from "./helpers";
import type { FlowNode } from "../src/lib/types";

beforeEach(fresh);
const def = MODELS.find((m) => m.kind === "video" && m.ports.some((p) => p.id === "prompt" && p.textKey))!;
function synthetic(prompt = "A quiet sunset over the sea"): FlowNode {
  const params = defaultParams(def);
  const port = def.ports.find((p) => p.id === "prompt")!;
  if (port.textKey) params[port.textKey] = prompt;
  return { id: `ws:${def.id}`, type: "model", position: { x: 0, y: 0 }, data: { modelId: def.id, title: def.name, params, manual: {} } } as FlowNode;
}

describe("per-model workspace request isolation", () => {
  it("builds the synthetic node without changing canvas nodes, edges, or runtime", async () => {
    const store = useStore.getState();
    const canvas = makeNode("model", { x: 7, y: 9 }, { modelId: def.id });
    store.addNode(canvas);
    const before = structuredClone({ nodes: useStore.getState().nodes, edges: useStore.getState().edges, runtime: useStore.getState().runtime });
    await buildRequest(synthetic().id, false, { node: synthetic() });
    expect({ nodes: useStore.getState().nodes, edges: useStore.getState().edges, runtime: useStore.getState().runtime }).toEqual(before);
  });

  it("builds a valid request body from a selected model and prompt", async () => {
    const node = synthetic();
    const { body, error } = await buildRequest(node.id, false, { node });
    expect(error).toBeUndefined();
    expect(body).toBeTruthy();
    expect(JSON.stringify(body)).toContain("A quiet sunset over the sea");
  });

  it("blocks a required prompt when empty", async () => {
    const node = synthetic("");
    const { error } = await buildRequest(node.id, false, { node });
    expect(error).toMatch(/prompt.*required/i);
  });
});
