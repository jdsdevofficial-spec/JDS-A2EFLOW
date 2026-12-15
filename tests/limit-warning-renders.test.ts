import { beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider } from "@xyflow/react";
import { JSDOM } from "jsdom";

/**
 * The warning has to be on the screen, not only in the build.
 *
 * A limit that refuses the request without ever showing a number leaves the user to guess which of
 * several prompts is too long, in a graph where the text may have arrived through a wire they cannot
 * see the length of. These mount the real node and read the rendered text, because a passing unit
 * test on `textLimits` proves nothing about what a person looking at the canvas can see.
 */

async function mount(nodeId: string, nodes: any[], edges: any[] = [], explicitDef?: any) {
  const { useStore } = await import("../src/lib/store");
  const { ModelNode } = await import("../src/components/ModelNode");
  const { getDef } = await import("../src/lib/registry");

  useStore.getState().set({ runtime: {} });
  useStore.getState().load({ name: "t", nodes, edges } as any, { force: true });

  const dom = new JSDOM("<div id='root'></div>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.ResizeObserver = (dom.window as any).ResizeObserver ?? class { observe() {} unobserve() {} disconnect() {} };
  g.IS_REACT_ACT_ENVIRONMENT = true;

  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  const node = useStore.getState().nodes.find((n) => n.id === nodeId)!;
  await act(async () => {
    root.render(
      createElement(
        ReactFlowProvider,
        null,
        // `def` is normally attached by the canvas wrapper, so it is passed the same way here.
        createElement(ModelNode as any, { id: nodeId, data: node.data, selected: false, def: explicitDef ?? getDef(node.data.modelId), type: "model", dragging: false, zIndex: 1, isConnectable: true, positionAbsoluteX: 0, positionAbsoluteY: 0 } as any),
      ),
    );
  });
  // The storyboard warning is measured against a preview build inside an effect, so the first paint is
  // not the answer for those cases.
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return { text: container.textContent ?? "", html: container.innerHTML, root };
}

const IMG = "https://cdn.test/start.png";
const wanNode = (params: Record<string, any> = {}) => ({
  id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "wan-2.6", params, manual: { image: IMG } },
});
const promptNode = (id: string, text: string, y = 0) => ({ id, type: "prompt", position: { x: 0, y }, data: { text } });

beforeEach(() => {});

describe("every limit in the registry", () => {
  /**
   * The sweep. A limit that is declared, measured and enforced but never painted is the failure this
   * whole file exists for, and it hides in exactly the models nobody opens by hand.
   *
   * It also catches the way that failure was almost introduced: asking a build where a box lands made
   * Seed Audio's build iterate `i.refImage`, which was absent, and the throw happened inside render —
   * one node, no error boundary, blank canvas. Every model in the registry now renders here.
   */
  // Every model in the registry rendered once each: slow on CI runners, and a timeout here
  // cascades into empty renders for the rest of the file.
  it("is painted on the node, for all of them", { timeout: 60_000 }, async () => {
    const { MODELS, defaultParams, normalizeParams } = await import("../src/lib/registry");
    const { textLimits } = await import("../src/lib/limits");
    const missing: string[] = [];
    for (const def of MODELS) {
      const params = normalizeParams(def, defaultParams(def));
      const want = textLimits(def, params).map((l) => l.max.toLocaleString());
      if (!want.length) continue;
      // `mount` loads the node into the store, so the component reads the same node it renders.
      const { text } = await mount("m", [
        { id: "m", type: "model", position: { x: 0, y: 0 }, data: { modelId: def.id, params, manual: {} } },
      ], [], def);
      const shown = [...text.matchAll(/(\d[\d,]*) \/ (\d[\d,]*)/g)].map((x) => x[2]);
      const absent = want.filter((w) => !shown.includes(w));
      if (absent.length) missing.push(`${def.id}: ${absent.join(",")}`);
    }
    expect(missing).toEqual([]);
  });
});

describe("a limit that follows the selected model", () => {
  it("shows Z-Image's 2,500 and nothing at all for the other A2E tiers on the same node", async () => {
    const node = (model_type: string) => ({
      id: "m", type: "model", position: { x: 400, y: 0 },
      data: { modelId: "a2e-image", params: { model_type, prompt: "a fox" }, manual: {} },
    });
    const z = await mount("m", [node("zimage")]);
    expect(z.text).toContain("5 / 2,500");
    // Switching the same node to an undocumented tier must remove the counter, not keep the last one.
    const v3 = await mount("m", [node("a2e-v3")]);
    expect(v3.text).not.toContain("/ 2,500");
  });

  it("changes the counter when the version changes", async () => {
    // The same node, two versions: Kling Image 3.0 takes 2,000, 4.0 takes 50,000. A limit read once at
    // mount would keep showing the first number after the user switched.
    const gpt = (model: string) => ({
      id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "kling-image", params: { model, prompt: "a fox" }, manual: {} },
    });
    const three = await mount("m", [gpt("kling-image-3.0")]);
    expect(three.text).toContain("5 / 2,000");
    const four = await mount("m", [gpt("kling-image-4.0")]);
    expect(four.text).toContain("5 / 50,000");
  });
});

describe("the limit is visible on the node", () => {
  it("shows used and allowed under the prompt box, counting what will be sent", async () => {
    const { text } = await mount("m", [wanNode({ prompt: "a fox in snow" })]);
    expect(text).toContain("13 / 1,000"); // "a fox in snow"
  });

  it("says what will happen when a wired prompt is over, and by how much", async () => {
    const { text } = await mount(
      "m",
      [promptNode("p", "x".repeat(1100)), wanNode()],
      [{ id: "e", source: "p", sourceHandle: "out", target: "m", targetHandle: "prompt" }],
    );
    expect(text).toContain("1,100 / 1,000");
    expect(text).toContain("Wan rejects anything over 1,000");
    expect(text).toContain("100 to cut");
  });

  it("counts the wire, not only the box, when both are used", async () => {
    // 600 wired + a newline + 600 typed = 1,201 sent. Reading either alone would say "under".
    const { text } = await mount(
      "m",
      [promptNode("p", "y".repeat(600)), wanNode({ prompt: "z".repeat(600) })],
      [{ id: "e", source: "p", sourceHandle: "out", target: "m", targetHandle: "prompt" }],
    );
    expect(text).toContain("1,201 / 1,000");
    expect(text).toContain("201 to cut");
  });

  it("counts Wan 3.0's nested prompt, and calls it a prompt", async () => {
    // 3.0 sends `input: { prompt }`. A counter that only read a top-level key would sit at 0 / 20,000
    // while the request carried 21,000 characters.
    const { text } = await mount("m", [
      { id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "wan-3.0", params: { prompt: "q".repeat(21000) }, manual: {} } },
    ]);
    expect(text).toContain("21,000 / 20,000");
    expect(text).toContain("Wan 3.0 rejects anything over 20,000");
    expect(text).toContain("1,000 to cut");
    // The path is an implementation detail: the user wrote a prompt, not an `input.prompt`.
    expect(text).not.toContain("input.prompt");
  });

  it("names the storyboard shot that is too long, not the shared prompt", async () => {
    const { text } = await mount("m", [
      {
        id: "m", type: "model", position: { x: 400, y: 0 },
        data: {
          modelId: "kling-omni",
          params: {
            duration: 15, multi_shot: true, shot_type: "customize", prompt: "main",
            multi_prompt: [{ prompt: "a", duration: "5" }, { prompt: "b", duration: "5" }, { prompt: "z".repeat(3000), duration: "5" }],
          },
          manual: {},
        },
      },
    ]);
    expect(text).toContain("prompt #3");
    expect(text).toContain("3,000 / 2,500");
    expect(text).toContain("500 to cut");
  });

  it("allows 4.0's 26,000 characters, and shows the counter", async () => {
    const { text } = await mount("m", [
      { id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "kling-4.0", params: { prompt: "x".repeat(26000) }, manual: {} } },
    ]);
    expect(text).toContain("26,000 / 26,000");
    expect(text).not.toContain("to cut");
  });

  it("counts TTS on its own field, which is `msg` and not `prompt`", async () => {
    // The box is bound to `msg` and the request sends `msg`. A counter that only knew the two classic
    // prompt keys would sit at zero forever here.
    const { text } = await mount("m", [
      { id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "tts", params: { tts_id: "v1", msg: "a".repeat(120) }, manual: {} } },
    ]);
    expect(text).toContain("120 / 1,000");
  });

  it("shows Product Avatar's 200 under the optional extra prompt", async () => {
    const node = (prompt: string) => ({
      id: "m", type: "model", position: { x: 400, y: 0 },
      data: { modelId: "product-avatar", params: { prompt }, manual: { product: "https://cdn.test/p.png", person: "https://cdn.test/a.png" } },
    });
    const under = await mount("m", [node("x".repeat(150))]);
    expect(under.text).toContain("150 / 200");
    const over = await mount("m", [node("x".repeat(260))]);
    expect(over.text).toContain("260 / 200");
    expect(over.text).toContain("60 to cut");
  });

  it("counts Motion Transfer on the box it sends as positive_prompt", async () => {
    // The box is bound to `prompt` and the request sends `positive_prompt`. Pairing limit and box by
    // name would leave this counter stuck at zero.
    const { text } = await mount("m", [
      { id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "motion-transfer", params: { prompt: "x".repeat(150) }, manual: { image: "https://cdn.test/i.png", video: "https://cdn.test/v.mp4" } } },
    ]);
    expect(text).toContain("150 / 200");
  });

  it("warns on the box a renamed limit belongs to", async () => {
    const { text } = await mount("m", [
      { id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "motion-transfer", params: { prompt: "x".repeat(250) }, manual: { image: "https://cdn.test/i.png", video: "https://cdn.test/v.mp4" } } },
    ]);
    expect(text).toContain("250 / 200");
    // The strip has to name what to cut, or the number above is just alarm.
    expect(text).toMatch(/50 to cut/);
  });

  it("shows no counter at all for a model that publishes no limit", async () => {
    // A guessed number would be worse than silence: it teaches the user that amber means nothing.
    const { text } = await mount("m", [
      { id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "a2e-image", params: { prompt: "x".repeat(5000) }, manual: {} } },
    ]);
    expect(text).not.toContain("/ 1,000");
    expect(text).not.toContain("/ 5,000");
    expect(text).not.toContain("/ 500");
    expect(text).not.toContain("characters");
  });
});
