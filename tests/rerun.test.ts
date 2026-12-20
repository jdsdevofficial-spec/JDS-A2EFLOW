import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * "If I don't like the result of one node, how do I rerun it?"
 *
 * The answer has to be cheap and it has to be safe. Cheap: a node with four images upstream must not
 * re-bill those four when you only want a different fifth. Safe: the result you dislike must not be
 * thrown away *before* the new one exists, and the results built on it must not be left on the canvas
 * looking current after it has been replaced.
 *
 * These drive the real executor against a mocked A2E, because the thing being bought is the request
 * count — a test that only asserted the store flag would not notice a second POST.
 */

const posted: string[] = [];
let seq = 0;

vi.mock("../src/lib/api", () => ({
  apiGateway: () => "cheapdev",
  DEFAULT_BASE: "https://cheap.dev",
  probeDuration: async () => 5,
  probeImage: async () => ({ w: 1024, h: 1024 }),
  probeAudioSeconds: async () => 5,
  featurePricing: async () => ({ prices: {} }),
  quote: async () => ({ coins: 25 }),
  a2e: vi.fn(async (path: string, init?: any) => {
    if (init?.method === "POST") {
      posted.push(path);
      seq++;
      return { code: 0, data: { _id: `task${seq}`, current_status: "processing" } };
    }
    // Detail: finished, with a fresh URL so a re-run is distinguishable from a reuse.
    return { code: 0, data: { _id: "task", current_status: "completed", result_image_url: `https://cdn.test/img-${seq}.png`, coins: 25 } };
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
      { id: "p", type: "parser", position: { x: 0, y: 0 }, data: { text: "[a fox in snow]", parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
      { id: "a", type: "model", position: { x: 300, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {} } },
      { id: "b", type: "model", position: { x: 600, y: 0 }, data: { modelId: "a2e-image", params: {}, manual: {} } },
    ],
    edges: [
      // Both image nodes take the shared prompt (a parser fans one block out to several models), and
      // `b` also takes `a`'s picture as its reference — so `b` both depends on `a` and has everything
      // else it needs to be a valid node on its own.
      { id: "e1", source: "p", sourceHandle: "out-0", target: "a", targetHandle: "prompt" },
      { id: "e2", source: "p", sourceHandle: "out-0", target: "b", targetHandle: "prompt" },
      { id: "e3", source: "a", sourceHandle: "out", target: "b", targetHandle: "images" },
    ],
  } as any, { force: true });
  return useStore;
};

beforeEach(() => {
  posted.length = 0;
  seq = 0;
});

describe("re-running one node", () => {
  it("pauses at an approval gate without posting, then continues only after approval", async () => {
    const useStore = await graph();
    useStore.getState().updateData("a", { approvalRequired: true });
    const { decideApproval, runNode } = await import("../src/lib/engine");
    const pending = runNode("a");
    await vi.waitFor(() => expect(useStore.getState().runtime.a.status).toBe("awaitingApproval"));
    expect(posted).toEqual([]);
    decideApproval("a", true);
    await pending;
    expect(posted).toHaveLength(1);
    expect(useStore.getState().runtime.a.status).toBe("done");
  });

  it("does not re-bill a finished upstream node", async () => {
    const useStore = await graph();
    const { runNode, rerunNode } = await import("../src/lib/engine");

    // First run of the second node pulls in the first, which has never run.
    await runNode("b");
    expect(posted.length).toBe(2); // a, then b — both genuinely needed
    const upstreamAsset = useStore.getState().runtime.a.results?.[0];
    const downstreamAsset = useStore.getState().runtime.b.results?.[0];
    expect(upstreamAsset?.assetId).toBeTruthy();
    expect(downstreamAsset?.lineage?.parentAssetIds).toContain(upstreamAsset?.assetId);
    expect(downstreamAsset?.lineage?.runId).toBe(upstreamAsset?.lineage?.runId);
    expect(useStore.getState().runSnapshots).toHaveLength(1);
    expect(useStore.getState().runSnapshots[0].status).toBe("done");

    posted.length = 0;
    await rerunNode("b");
    // Only the node itself is sent again: `a` already has a result, and regenerating it would be a
    // charge the user did not ask for on the gesture of disliking `b`.
    expect(posted.length).toBe(1);
    expect(useStore.getState().runtime.a.status).toBe("done");
  });

  it("is the same thing the node's Run again button does", async () => {
    // The button used to call `runNode`, which forces only the node but does not invalidate what came
    // after it. Both paths now go through `rerunNode`, so the canvas and the Inspector cannot differ.
    const src = await import("node:fs").then((fs) => fs.readFileSync(__dirname + "/../src/components/ModelNode.tsx", "utf8"));
    expect(src).toContain("rerunNode(id)");
    const panel = await import("node:fs").then((fs) => fs.readFileSync(__dirname + "/../src/components/RightPanel.tsx", "utf8"));
    expect(panel).toContain("rerunNode(id)");
  });

  it("marks what came after it as stale, without running it", async () => {
    const useStore = await graph();
    const { runNode, runNodes, rerunNode } = await import("../src/lib/engine");
    await runNodes(["a", "b"], true);
    await runNode("b");
    expect(useStore.getState().runtime.b.status).toBe("done");

    posted.length = 0;
    await rerunNode("a");
    // `b` was built from the picture `a` just replaced: it must not keep a "done" badge that looks
    // current, and it must not be re-run behind the user's back either.
    expect(posted.length).toBe(1);
    const rb = useStore.getState().runtime.b;
    expect(rb.status).toBe("idle");
    expect(rb.results).toBeUndefined();
    expect(rb.message).toContain("input was re-run");
  });

  it("keeps the old result when the re-run fails", async () => {
    const useStore = await graph();
    const { runNodes } = await import("../src/lib/engine");
    await runNodes(["a"], true);
    const before = useStore.getState().runtime.a.results?.length;
    expect(before).toBeGreaterThan(0);

    const api = await import("../src/lib/api");
    (api.a2e as any).mockImplementationOnce(async () => { throw new Error("A2E rejected the request"); });
    const { rerunNode } = await import("../src/lib/engine");
    await rerunNode("a");
    // A failed attempt is not a demolition: the picture the user had is still there to look at.
    expect(useStore.getState().runtime.a.status).toBe("error");
    expect(useStore.getState().runtime.a.results?.length).toBe(before);
  });

  it("refuses while the node is still running instead of double-spending", async () => {
    const useStore = await graph();
    useStore.getState().setRuntime("a", { status: "processing" });
    const { rerunNode } = await import("../src/lib/engine");
    await rerunNode("a");
    expect(posted).toEqual([]);
  });
});

describe("re-running a node and everything after it", () => {
  it("runs the node and what it feeds, and nothing that came before", async () => {
    const useStore = await graph();
    const { runNodes, rerunFrom } = await import("../src/lib/engine");
    await runNodes(["a"], true);
    posted.length = 0;

    await rerunFrom("a");
    // `a` again, then `b` because its input changed. The parser is not a model and costs nothing.
    expect(posted.length).toBe(2);
    expect(useStore.getState().runtime.b.status).toBe("done");
  });

  it("says how many nodes it covered", async () => {
    await graph();
    const { runNodes, rerunFrom } = await import("../src/lib/engine");
    await runNodes(["a"], true);
    const { useStore } = await import("../src/lib/store");
    const toast = vi.spyOn(useStore.getState(), "toast");
    await rerunFrom("a");
    expect(String(toast.mock.calls.at(-1)?.[0])).toMatch(/2 nodes/);
    toast.mockRestore();
  });
});
