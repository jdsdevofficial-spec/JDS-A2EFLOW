import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The A2E prompt enhancer, wired into the canvas.
 *
 * Pins the integration contract: the call goes to the documented endpoint
 * (`POST /v1/common/prompt_extension` — prompt-only, any model, no task and no
 * charge) with the prompt under `prompt` and `type` when the model kind is
 * known; the documented response is `data.prompt`/`data.prompt_localized`, with
 * tolerant fallbacks; the write-back replaces the node's
 * prompt through the store (undoable); and the gates hold — no key opens the
 * key modal, /demo makes zero A2E calls, an empty box is a no-op.
 */

const posted: { path: string; body: any }[] = [];

vi.mock("../src/lib/api", () => ({
  DEFAULT_BASE: "https://cheap.dev",
  probeDuration: async () => 5,
  probeImage: async () => ({ w: 1024, h: 1024 }),
  probeAudioSeconds: async () => 5,
  featurePricing: async () => ({ prices: {} }),
  quote: async () => ({ coins: 25 }),
  uploadFile: vi.fn(async () => "https://cdn.test/upload.png"),
  a2e: vi.fn(async (path: string, init?: any) => {
    posted.push({ path, body: init?.body });
    if (path.includes("prompt_extension")) return { code: 0, data: { prompt: "enhanced text", prompt_localized: "enhanced text" } };
    return { code: 0, data: {} };
  }),
  A2EError: class extends Error { status = 0; },
  TaskFailed: class extends Error {},
  guessType: () => "image",
  looksLikeMedia: () => true,
  sleep: async () => undefined,
  setAuth: vi.fn(),
  auth: { apiKey: "sk", baseUrl: "https://api.test" },
}));

const graph = async () => {
  const { useStore } = await import("../src/lib/store");
  useStore.getState().set({ apiKeySet: true, runtime: {} } as any);
  useStore.getState().load({
    name: "t",
    nodes: [
      { id: "p", type: "prompt", position: { x: 0, y: 0 }, data: { text: "a fox" } },
      { id: "m", type: "model", position: { x: 400, y: 0 }, data: { modelId: "a2e-image", params: { prompt: "a fox", negative_prompt: "blurry" }, manual: {} } },
      { id: "e", type: "prompt", position: { x: 0, y: 300 }, data: { text: "   " } },
    ],
    edges: [],
  } as any, { force: true });
  return useStore;
};

// Stubbed AFTER the store is imported: the store's module init registers
// window listeners when a window exists, so the stub must not be visible yet.
const at = (path: string) => vi.stubGlobal("window", { location: { pathname: path } });

beforeEach(() => {
  posted.length = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the A2E prompt enhancer", () => {
  it("calls the documented endpoint with the prompt and extracts the enhanced text", async () => {
    await graph();
    at("/");
    const { enhanceText, extractEnhanced } = await import("../src/lib/enhance");

    expect(await enhanceText("a fox")).toBe("enhanced text");
    expect(posted.length).toBe(1);
    expect(posted[0].path).toBe("/v1/common/prompt_extension");
    expect(posted[0].body).toEqual({ prompt: "a fox" });

    // extraction contract — the documented data.prompt wins, prompt_localized is
    // the fallback, and the historical shapes all still work
    expect(extractEnhanced({ code: 0, data: { prompt: "p1", prompt_localized: "loc" } })).toBe("p1");
    expect(extractEnhanced({ code: 0, data: { prompt_localized: "p1b" } })).toBe("p1b");
    expect(extractEnhanced({ code: 0, data: { enhanced_prompt: "p2" } })).toBe("p2");
    expect(extractEnhanced({ code: 0, data: { extended_prompt: "p3" } })).toBe("p3");
    expect(extractEnhanced({ code: 0, data: "p4" })).toBe("p4");
    expect(extractEnhanced("p5")).toBe("p5");
    expect(extractEnhanced({ code: 0, data: {} })).toBe(null);
    expect(extractEnhanced({ code: 0 })).toBe(null);
  });

  it("enhancing a prompt node replaces its text — and the call is one, with the node's own text", async () => {
    const useStore = await graph();
    at("/");
    const { enhancePromptNode } = await import("../src/lib/enhance");
    await enhancePromptNode("p");
    expect(posted.length).toBe(1);
    expect(posted[0].body).toEqual({ prompt: "a fox" });
    expect(useStore.getState().nodes.find((n) => n.id === "p")!.data.text).toBe("enhanced text");
  });

  it("enhances a model node's positive prompt port — and never the negative prompt", async () => {
    const useStore = await graph();
    at("/");
    const { enhanceModelPrompt, isPositivePromptKey } = await import("../src/lib/enhance");
    await enhanceModelPrompt("m", "prompt");
    expect(posted.length).toBe(1);
    expect(posted[0].body).toEqual({ prompt: "a fox", type: "image" });
    const m = useStore.getState().nodes.find((n) => n.id === "m")!;
    expect(m.data.params.prompt).toBe("enhanced text");
    expect(m.data.params.negative_prompt).toBe("blurry");

    expect(isPositivePromptKey("prompt")).toBe(true);
    expect(isPositivePromptKey("input.prompt")).toBe(true);
    expect(isPositivePromptKey("negative_prompt")).toBe(false);
    expect(isPositivePromptKey(undefined)).toBe(false);
  });

  it("the gates hold: /demo never calls A2E, no key opens the modal, empty input is a no-op", async () => {
    const useStore = await graph();
    const { enhancePromptNode } = await import("../src/lib/enhance");

    at("/demo");
    await enhancePromptNode("p");
    expect(posted.length).toBe(0);
    expect(useStore.getState().nodes.find((n) => n.id === "p")!.data.text).toBe("a fox");

    at("/");
    useStore.getState().set({ apiKeySet: false } as any);
    await enhancePromptNode("p");
    expect(posted.length).toBe(0);
    expect(useStore.getState().modal).toBe("key");

    useStore.getState().set({ apiKeySet: true, modal: null } as any);
    await enhancePromptNode("e"); // whitespace-only box
    expect(posted.length).toBe(0);
    expect(useStore.getState().nodes.find((n) => n.id === "e")!.data.text).toBe("   ");
  });
});
