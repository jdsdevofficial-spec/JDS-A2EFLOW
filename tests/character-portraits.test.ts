import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/lib/engine", () => ({
  runNodes: vi.fn(async () => {}),
  quoteNode: vi.fn(async () => {}),
}));

import { runNodes } from "../src/lib/engine";
import { collectPortraitsInto } from "../src/lib/store";
import { fresh, makeNode, model, useStore } from "./helpers";

/**
 * Character portraits: a Nano Banana run built from the profile's identity, tagged
 * `collectInto` so the engine lands its images back on the profile as reference items.
 */

const runMock = () => vi.mocked(runNodes);

beforeEach(() => {
  fresh();
  runMock().mockClear();
});

function character(withItems = true) {
  const ch = makeNode("character", { x: 0, y: 0 });
  ch.data.title = "Detective Ray";
  ch.data.description = "Late-40s, scarred cheek, charcoal coat";
  if (withItems) ch.data.items = [{ id: "i1", url: "https://x.test/old.jpg", name: "old.jpg", preview: "https://x.test/old.jpg" }];
  useStore.getState().addNode(ch);
  return ch;
}

describe("createCharacterPortraits", () => {
  it("builds prompt + Nano Banana, anchored by existing refs, and runs the image node", async () => {
    fresh();
    const ch = character(true);

    const imgId = useStore.getState().createCharacterPortraits(ch.id)!;
    expect(imgId).toBeTruthy();

    const st = useStore.getState();
    const img = st.nodes.find((n) => n.id === imgId)!;
    expect(img.type).toBe("model");
    expect(img.data.modelId).toBe("nano-banana");
    expect(img.data.collectInto).toBe(ch.id);
    expect(img.data.params).toMatchObject({ aspect_ratio: "3:4" });

    const prompt = st.nodes.find((n) => n.type === "prompt" && String(n.data.label).startsWith("Portrait prompt"))!;
    expect(prompt).toBeTruthy();
    expect(String(prompt.data.text)).toContain("Detective Ray");
    expect(String(prompt.data.text)).toContain("scarred cheek");

    const intoImg = st.edges.filter((e) => e.target === imgId);
    expect(intoImg.map((e) => e.targetHandle).sort()).toEqual(["images", "prompt"]);
    expect(intoImg.some((e) => e.source === ch.id && e.targetHandle === "images")).toBe(true);

    await vi.waitFor(() => expect(runMock()).toHaveBeenCalled());
    expect(runMock()).toHaveBeenCalledWith([imgId], false, [imgId]);
  });

  it("skips the profile edge when there are no reference photos yet", () => {
    fresh();
    const ch = character(false);

    const imgId = useStore.getState().createCharacterPortraits(ch.id)!;

    const intoImg = useStore.getState().edges.filter((e) => e.target === imgId);
    expect(intoImg.map((e) => e.targetHandle)).toEqual(["prompt"]);
  });

  it("refuses anything that is not a Character profile", () => {
    fresh();
    const m = model("nano-banana");
    expect(useStore.getState().createCharacterPortraits(m.id)).toBeNull();
    expect(runMock()).not.toHaveBeenCalled();
  });
});

describe("collectPortraitsInto", () => {
  it("adds new portraits to the profile and never duplicates a URL", () => {
    fresh();
    const ch = character(true);

    const added = collectPortraitsInto(ch.id, ["https://x.test/new.jpg", "https://x.test/old.jpg"]);
    expect(added).toBe(true);

    const items = useStore.getState().nodes.find((n) => n.id === ch.id)!.data.items as any[];
    expect(items).toHaveLength(2);
    expect(items.map((i) => i.url)).toEqual(["https://x.test/old.jpg", "https://x.test/new.jpg"]);
    expect(items[1].name).toContain("detective-ray-portrait");

    // Same URLs again → nothing new, no mutation claim.
    expect(collectPortraitsInto(ch.id, ["https://x.test/new.jpg"])).toBe(false);
    expect((useStore.getState().nodes.find((n) => n.id === ch.id)!.data.items as any[])).toHaveLength(2);
  });

  it("is a no-op for unknown nodes and empty lists", () => {
    fresh();
    const ch = character(true);
    expect(collectPortraitsInto("missing", ["https://x.test/a.jpg"])).toBe(false);
    expect(collectPortraitsInto(ch.id, [])).toBe(false);
    expect(collectPortraitsInto(model("nano-banana").id, ["https://x.test/a.jpg"])).toBe(false);
  });
});
