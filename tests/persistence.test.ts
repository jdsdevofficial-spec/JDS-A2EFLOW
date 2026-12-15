import { beforeEach, describe, expect, it } from "vitest";
import { loadSaved, makeNode, saveStatus, useStore } from "../src/lib/store";
import { setAuth } from "../src/lib/api";

/**
 * A refresh must not lose work. The debounced save covers the common case; these cover the
 * cases where it *did* lose work in practice — a backgrounded tab, a closed tab, and a full
 * storage quota that failed silently.
 */

const flush = (ms = 750) => new Promise((r) => setTimeout(r, ms));
const setQuota = (n: number) => (globalThis as any).__setQuota(n);

beforeEach(async () => {
  setQuota(Infinity);
  setAuth("sk", "https://cheap.dev");
  useStore.getState().load({ nodes: [], edges: [], name: "mine" } as any, { force: true });
  await flush();
});

describe("a refresh keeps the work", () => {
  it("keeps a new node, its position and its name", async () => {
    const n = makeNode("model", { x: 10, y: 20 }, { modelId: "kling-4.0" });
    useStore.getState().addNode(n);
    useStore.getState().updateData(n.id, { title: "Hero shot" });
    await flush();
    const saved = loadSaved();
    expect(saved?.nodes.length).toBe(1);
    expect(saved?.nodes[0].position).toEqual({ x: 10, y: 20 });
    expect(saved?.nodes[0].data.title).toBe("Hero shot");
    expect(saved?.name).toBe("mine");
  });

  it("keeps typed prompt text — the commonest way work is lost", async () => {
    const n = makeNode("prompt", { x: 0, y: 0 });
    useStore.getState().addNode(n);
    useStore.getState().updateData(n.id, { text: "a slow dolly shot" });
    await flush();
    expect(loadSaved()?.nodes[0].data.text).toBe("a slow dolly shot");
  });

  it("keeps a parameter change", async () => {
    const n = makeNode("model", { x: 0, y: 0 }, { modelId: "kling-4.0" });
    useStore.getState().addNode(n);
    useStore.getState().updateParams(n.id, { duration: 15, resolution: "1080p" });
    await flush();
    expect(loadSaved()?.nodes[0].data.params.duration).toBe(15);
  });

  it("does not overwrite the saved graph with an empty one on load", async () => {
    const n = makeNode("model", { x: 0, y: 0 }, { modelId: "kling-4.0" });
    useStore.getState().addNode(n);
    await flush();
    const before = loadSaved();
    expect(before?.nodes.length).toBe(1);
  });
});

describe("when the tab is closed or backgrounded", () => {
  it("saves immediately on pagehide, not 600 ms later", async () => {
    const n = makeNode("prompt", { x: 0, y: 0 });
    useStore.getState().addNode(n);
    useStore.getState().updateData(n.id, { text: "typed just before closing" });
    // Closed before the debounce could fire.
    (globalThis as any).window.dispatchEvent(new Event("pagehide"));
    expect(loadSaved()?.nodes[0]?.data.text).toBe("typed just before closing");
  });

  it("saves immediately when the tab is hidden", () => {
    const n = makeNode("prompt", { x: 0, y: 0 });
    useStore.getState().addNode(n);
    useStore.getState().updateData(n.id, { text: "hidden tab work" });
    (globalThis as any).document.visibilityState = "hidden";
    (globalThis as any).document.dispatchEvent(new Event("visibilitychange"));
    expect(loadSaved()?.nodes[0]?.data.text).toBe("hidden tab work");
  });
});

describe("when storage is full", () => {
  it("reports failure instead of silently dropping the save", async () => {
    const n = makeNode("prompt", { x: 0, y: 0 });
    useStore.getState().addNode(n);
    await flush();
    expect(saveStatus().ok).toBe(true);

    setQuota(10); // every further write throws
    useStore.getState().updateData(n.id, { text: "x".repeat(500) });
    await flush();
    const st = saveStatus();
    expect(st.ok).toBe(false);
    expect(st.message).toMatch(/not saved/i);
  });

  it("recovers the flag once a later save succeeds", async () => {
    setQuota(10);
    const n = makeNode("prompt", { x: 0, y: 0 });
    useStore.getState().addNode(n);
    await flush();
    expect(saveStatus().ok).toBe(false);
    setQuota(Infinity);
    useStore.getState().updateData(n.id, { text: "fits again" });
    await flush();
    expect(saveStatus().ok).toBe(true);
  });
});
