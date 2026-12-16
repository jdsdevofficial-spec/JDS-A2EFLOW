import { describe, expect, it } from "vitest";
import type { Edge } from "@xyflow/react";
import { connCandidates, outCandidates, canConnect, useStore } from "../src/lib/store";
import type { FlowNode } from "../src/lib/types";

/**
 * The connection picker's toggles render exactly what connCandidates offers.
 * A toggle that promises a connection `connect` refuses is the same class of
 * bug as a limit counter that counts something the request never sends.
 */

const prompt = (id: string, text = "hi"): FlowNode =>
  ({ id, type: "prompt", position: { x: 0, y: 0 }, data: { text } }) as any;
const imgSet = (id: string, title?: string): FlowNode =>
  ({ id, type: "media", position: { x: 0, y: 0 }, data: { media: "image", items: [], title } }) as any;
const model = (id: string, modelId: string, title?: string): FlowNode =>
  ({ id, type: "model", position: { x: 0, y: 0 }, data: { modelId, params: {}, title } }) as any;
const edge = (source: string, target: string, targetHandle: string, id = `e-${source}`): Edge =>
  ({ id, source, target, sourceHandle: "out", targetHandle }) as any;

// wan-2.6: image + text inputs (used throughout the render tests too).
const T = "image";
const target = () => model("m", "wan-2.6");

describe("connCandidates", () => {
  it("offers only nodes whose output matches the port", () => {
    const nodes: FlowNode[] = [target(), imgSet("a"), prompt("p"), model("mo", "tts")];
    const imgs = connCandidates(nodes, [], "m", T);
    expect(imgs.map((c) => c.id)).toEqual(["a"]);
    const texts = connCandidates(nodes, [], "m", "prompt");
    expect(texts.map((c) => c.id)).toEqual(["p"]);
  });

  it("marks the connected source and puts it first", () => {
    const nodes: FlowNode[] = [target(), imgSet("z"), imgSet("a")];
    const es: Edge[] = [edge("z", "m", T)];
    const cands = connCandidates(nodes, es, "m", T);
    expect(cands[0]).toMatchObject({ id: "z", connected: "e-z" });
    expect(cands[1]).toMatchObject({ id: "a", connected: null, addable: true });
  });

  it("never offers self, and connected sources are not addable again", () => {
    const nodes: FlowNode[] = [target(), imgSet("a")];
    const es: Edge[] = [edge("a", "m", T)];
    const cands = connCandidates(nodes, es, "m", T);
    expect(cands.every((c) => c.id !== "m")).toBe(true);
    expect(cands.find((c) => c.id === "a")!.addable).toBe(false);
  });

  it("refuses a source that would create a loop, matching canConnect", () => {
    // m runs first and its image feeds back into its own image port via relay.
    const nodes: FlowNode[] = [model("m", "wan-2.6"), model("r", "upscale"), imgSet("a")];
    const es: Edge[] = [edge("m", "r", "image"), edge("r", "m", T)];
    const viaRelay = canConnect(nodes, es, { source: "m", target: "m", targetHandle: T } as any);
    expect(viaRelay).toBe(false);
    // An image set feeding m remains fine.
    expect(canConnect(nodes, es, { source: "a", target: "m", targetHandle: T } as any)).toBe(true);
  });

  it("keeps a single-seat port swappable: the free source is offered", () => {
    // AI Upscale's "source" port is max-1: canConnect itself allows a new source
    // (connect() seats it by replacement), so the toggle must offer it too —
    // and must NOT re-offer the incumbent.
    const nodes: FlowNode[] = [model("m", "upscale"), imgSet("a1"), imgSet("a2")];
    const es: Edge[] = [edge("a1", "m", "source")];
    const cands = connCandidates(nodes, es, "m", "source");
    const a1 = cands.find((c) => c.id === "a1")!;
    const a2 = cands.find((c) => c.id === "a2")!;
    const swap = canConnect(nodes, es, { source: "a2", target: "m", targetHandle: "source" } as any);
    expect(swap).toBe(true);
    expect(a2.addable).toBe(true);
    expect(a1.connected).toBe("e-a1");
    expect(a1.addable).toBe(false);
  });

  it("a media set's first attached file becomes the toggle thumbnail", () => {
    const n = imgSet("a", "Refs");
    (n.data as any).items = [{ id: "i1", preview: "blob:x", status: "done" }];
    const c = connCandidates([target(), n], [], "m", T).find((x) => x.id === "a")!;
    expect(c).toMatchObject({ title: "Refs", thumb: "blob:x" });
  });
});

/**
 * Only 1 prompt node can be connected to a prompt input. The seat is on the WIRE:
 * a second connect swaps the source (the app's one-slot language), while the texts a
 * single wire carries are untouched — a Prompt Parser's header handle is pinned to
 * carry every prompt at once, and that must survive this cap.
 */
describe("prompt inputs are single-seat", () => {
  const load = (nodes: FlowNode[], edges: Edge[] = []) =>
    useStore.setState({ nodes, edges });

  it("a second prompt node swaps the wire instead of stacking", () => {
    load([target(), prompt("p1"), prompt("p2")]);
    const { connect } = useStore.getState();
    connect({ source: "p1", sourceHandle: "out", target: "m", targetHandle: "prompt" });
    connect({ source: "p2", sourceHandle: "out", target: "m", targetHandle: "prompt" });
    const wires = useStore.getState().edges.filter((e) => e.target === "m" && e.targetHandle === "prompt");
    expect(wires).toHaveLength(1);
    expect(wires[0]!.source).toBe("p2");
  });

  it("offers the free prompt node and hides the incumbent, like every other single seat", () => {
    const es = [edge("p1", "m", "prompt")];
    const cands = connCandidates([target(), prompt("p1"), prompt("p2")], es, "m", "prompt");
    expect(cands.find((c) => c.id === "p1")!.addable).toBe(false);
    expect(cands.find((c) => c.id === "p2")!.addable).toBe(true);
  });

  it("keeps one parser wire carrying every prompt — the seat caps wires, not texts", async () => {
    const parser = {
      id: "pa",
      type: "parser",
      position: { x: 0, y: 0 },
      data: { text: `[prompt one]\n[prompt two]`, parse: { mode: "separator", separator: "[", bracketBlocks: true } },
    } as any as FlowNode;
    // One header wire, two parsed prompts, both delivered — a list cap here would
    // silently throw prompt two away.
    load([target(), parser], [{ id: "e", source: "pa", sourceHandle: "out", target: "m", targetHandle: "prompt" } as any]);
    const { buildRequest } = await import("../src/lib/build");
    const body = (await buildRequest("m", true)).body;
    expect(String(body.prompt)).toContain("prompt one");
    expect(String(body.prompt)).toContain("prompt two");
  });
});

describe("outCandidates", () => {
  it("lists only compatible target nodes and ports for an output handle", () => {
    const preview = { id: "pv", type: "preview", position: { x: 0, y: 0 }, data: {} } as any as FlowNode;
    const nodes: FlowNode[] = [imgSet("a"), prompt("p"), model("m", "wan-2.6"), model("t", "tts"), preview];
    const imgOuts = outCandidates(nodes, [], "a", "out");
    expect(imgOuts.map((c) => `${c.id}:${c.targetHandle}`).sort()).toEqual(["m:image", "pv:in"]);

    const txtOuts = outCandidates(nodes, [], "p", "out");
    expect(txtOuts.some((c) => c.id === "m" && c.targetHandle === "prompt")).toBe(true);
    expect(txtOuts.some((c) => c.id === "t" && c.targetHandle === "prompt")).toBe(true);
    expect(txtOuts.some((c) => c.id === "pv" && c.targetHandle === "in")).toBe(true);
    expect(txtOuts.some((c) => c.id === "a")).toBe(false);
    expect(txtOuts.some((c) => c.id === "p")).toBe(false);
  });

  it("marks connected target ports first and flags single-seat swaps", () => {
    const nodes: FlowNode[] = [prompt("p1"), prompt("p2"), model("m1", "wan-2.6"), model("m2", "wan-2.6")];
    const es: Edge[] = [edge("p1", "m1", "prompt", "e1"), edge("p2", "m2", "prompt", "e2")];
    const outs = outCandidates(nodes, es, "p1", "out");
    expect(outs[0]).toMatchObject({ id: "m1", targetHandle: "prompt", connected: "e1", replaces: false });
    const m2 = outs.find((c) => c.id === "m2" && c.targetHandle === "prompt")!;
    expect(m2).toMatchObject({ connected: null, addable: true, replaces: true });
  });

  it("refuses targets that would create a loop", () => {
    const nodes: FlowNode[] = [model("m", "wan-2.6"), model("r", "upscale")];
    const es: Edge[] = [edge("m", "r", "source")];
    const outs = outCandidates(nodes, es, "r", "out");
    const back = outs.find((c) => c.id === "m" && c.targetHandle === "image");
    expect(back).toMatchObject({ connected: null, addable: false });
  });
});
