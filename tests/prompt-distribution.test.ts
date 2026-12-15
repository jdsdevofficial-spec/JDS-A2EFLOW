import { describe, expect, it, beforeEach } from "vitest";
import { distribute, parsePrompts } from "../src/lib/prompts";
import { outputCount, textsForEdge } from "../src/lib/build";
import { useStore } from "../src/lib/store";

/**
 * The workflow that failed: a Prompt Parser holding **3** prompts, wired to **5** text→image nodes.
 *
 * Two things were wrong. The parser only exposed three output addresses, and the build refused any
 * connection pointing at a fourth — "the connected output #4 no longer exists" — so the five nodes
 * could never run even though the graph was drawn correctly and every prompt was valid.
 *
 * The fix: prompts are distributed across the wired addresses (cycling), and a parser always
 * publishes at least as many addresses as are wired to it.
 */
const PASTE = `A [prompt one]
B [prompt two]
C [prompt three]`;

const parserNode = (parse: Record<string, unknown> = {}) => ({
  id: "p", type: "parser", position: { x: 0, y: 0 },
  data: { text: PASTE, parse: { mode: "separator", separator: "[", joinLines: true, stripBullets: true, dedupe: true, caseInsensitive: true, limit: 0, ...parse } },
});
const modelNode = (id: string, y: number) => ({ id, type: "model", position: { x: 400, y }, data: { modelId: "a2e-image", params: {}, manual: {} } });
const edge = (target: string, i: number) => ({ id: `e${i}`, source: "p", sourceHandle: `out-${i}`, target, targetHandle: "prompt" });

const build = (n: number) => {
  useStore.getState().load({
    name: "t",
    nodes: [parserNode(), ...Array.from({ length: n }, (_, i) => modelNode(`m${i}`, i * 200))] as any,
    edges: Array.from({ length: n }, (_, i) => edge(`m${i}`, i)) as any,
  });
};

describe("distribute", () => {
  it("leaves an address past the end empty by default", () => {
    // Three prompts, four nodes: the fourth is not filled with prompt #1.
    expect([0, 1, 2, 3].map((i) => distribute(["a", "b", "c"], i))).toEqual(["a", "b", "c", ""]);
  });

  it("cycles instead, when the node asks for it", () => {
    expect([0, 1, 2, 3, 4].map((i) => distribute(["a", "b", "c"], i, "cycle"))).toEqual(["a", "b", "c", "a", "b"]);
  });

  it("can clamp instead, when the caller asks", () => {
    expect([0, 1, 2, 3].map((i) => distribute(["a", "b", "c"], i, "clamp"))).toEqual(["a", "b", "c", "c"]);
  });

  it("is empty for an empty list rather than undefined", () => {
    expect(distribute([], 7)).toBe("");
  });
});

describe("a parser feeding more nodes than it has prompts", () => {
  beforeEach(() => useStore.getState().load({ name: "t", nodes: [], edges: [] }));

  it("publishes an address for every wired handle", () => {
    build(5);
    expect(outputCount("p")).toBe(5); // was 3, which is what broke the workflow
  });

  it("gives the first three nodes a prompt and leaves the rest empty", () => {
    build(5);
    const got = [0, 1, 2, 3, 4].map((i) => textsForEdge("p", `out-${i}`)[0]);
    expect(got).toEqual(["prompt one", "prompt two", "prompt three", "", ""]);
    // The old contract was "every address gets something". It is now the opposite, deliberately:
    // a node must not be billed for a prompt nobody wrote for it.
  });

  it("can be told to cycle instead, per node", () => {
    useStore.getState().load({
      name: "t",
      nodes: [parserNode({ overflow: "cycle" }), ...Array.from({ length: 4 }, (_, i) => modelNode(`m${i}`, i * 200))] as any,
      edges: Array.from({ length: 4 }, (_, i) => edge(`m${i}`, i)) as any,
    });
    expect([0, 1, 2, 3].map((i) => textsForEdge("p", `out-${i}`)[0])).toEqual(["prompt one", "prompt two", "prompt three", "prompt one"]);
  });

  it("still gives 1:1 prompts when there are enough of them", () => {
    build(3);
    expect([0, 1, 2].map((i) => textsForEdge("p", `out-${i}`)[0])).toEqual(["prompt one", "prompt two", "prompt three"]);
  });

  it("does not change what the parser actually parsed", () => {
    build(5);
    const node = useStore.getState().nodes.find((n) => n.id === "p")!;
    expect(parsePrompts(String(node.data.text), (node.data as any).parse).prompts).toHaveLength(3);
  });
});
