import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The reported bug, in the reported shape.
 *
 * A canvas with the reference group already finished, the character group finished, and the video
 * group never run. The scope menu said **10 nodes** and the press sent **10 requests** — including the
 * five that already had results. "Why 10 nodes will be run if the first group of nodes had been run
 * already?"
 *
 * The answer was a one-word bug in `runNodes`: it forced every id it was given. A plan's job is to say
 * what the scope *covers*; whether each covered node needs a request is `exec`'s job, and `exec` had
 * known how to answer since the first day. These tests count POSTs against a stub, because the only
 * proof that credits were not spent is the absence of a request.
 *
 * The second half is the references: a node that cannot run must be named **before** the press, not
 * discovered as a quiet skip afterwards.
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
    return { code: 0, data: { _id: "t", current_status: "completed", result_image_url: `https://cdn.test/i${seq}.png`, coins: 25 } };
  }),
  A2EError: class extends Error { status = 0; },
  TaskFailed: class extends Error {},
  guessType: () => "image",
  looksLikeMedia: () => true,
  sleep: async () => undefined,
  setAuth: vi.fn(),
  auth: { apiKey: "sk", baseUrl: "https://api.test" },
}));

const frame = (id: string, x: number, y: number, title: string) => ({ id, type: "frame", position: { x, y }, width: 620, height: 460, data: { title } }) as any;
const model = (id: string, x: number, y: number) => ({ id, type: "model", position: { x, y }, width: 300, height: 300, data: { modelId: "a2e-image", params: {}, manual: {} } }) as any;

/**
 * Three groups, wired left to right:
 *   REFERENCES (r1, r2) → CHARACTERS (c1, c2, c3) → VIDEOS (v1)
 * Plus a shared parser feeding every prompt, so no node is dormant by accident.
 */
async function canvas() {
  const { useStore } = await import("../src/lib/store");
  useStore.getState().set({ apiKeySet: true, runtime: {} } as any);
  useStore.getState().load({
    name: "t",
    nodes: [
      { id: "p", type: "parser", position: { x: -400, y: 0 }, data: { text: "[a fox]|[a wolf]|[a bear]", parse: { mode: "separator", separator: "[", bracketBlocks: true } } },
      frame("gr", 0, 0, "REFERENCES"),
      frame("gc", 700, 0, "CHARACTERS"),
      frame("gv", 1400, 0, "VIDEOS"),
      model("r1", 30, 40), model("r2", 30, 240),
      model("c1", 730, 40), model("c2", 730, 160), model("c3", 730, 280),
      model("v1", 1430, 40),
    ],
    edges: [
      ...["r1", "r2", "c1", "c2", "c3", "v1"].map((t, i) => ({ id: `p${i}`, source: "p", sourceHandle: `out-${i % 3}`, target: t, targetHandle: "prompt" })),
      { id: "e1", source: "r1", sourceHandle: "out", target: "c1", targetHandle: "images" },
      { id: "e2", source: "r2", sourceHandle: "out", target: "c2", targetHandle: "images" },
      { id: "e3", source: "c1", sourceHandle: "out", target: "v1", targetHandle: "images" },
      { id: "e4", source: "c2", sourceHandle: "out", target: "v1", targetHandle: "images" },
      { id: "e5", source: "c3", sourceHandle: "out", target: "v1", targetHandle: "images" },
    ],
  } as any, { force: true });
  return useStore;
}

beforeEach(() => { posted.length = 0; seq = 0; });

describe("a scoped run does not re-bill what already finished", () => {
  it("sends only the nodes that need a request — the reported 10-of-15 case", async () => {
    const useStore = await canvas();
    const { runNodes } = await import("../src/lib/engine");
    const { planRun } = await import("../src/lib/groupRun");

    // The reference group has been run.
    await runNodes(["r1", "r2"], false, ["r1", "r2"]);
    expect(posted.length).toBe(2);

    posted.length = 0;
    const plan = planRun(useStore.getState().nodes, useStore.getState().edges, "group", ["gr", "gc", "gv"]);
    // The scope covers everything…
    expect(plan.ids.sort()).toEqual(["c1", "c2", "c3", "r1", "r2", "v1"]);
    // …but the run sends only what has no result.
    await runNodes(plan.ids, false, plan.ids.filter((id) => useStore.getState().runtime[id]?.status !== "done"));
    expect(posted.length).toBe(4); // c1, c2, c3, v1 — not r1, r2 again
  });

  it("keeps a finished node even when the caller hands over every planned id", async () => {
    // This is the exact call the menu used to make: the whole plan, with no distinction. `runNodes`
    // must not read "here are the ids" as "run all of them".
    const useStore = await canvas();
    const { runNodes } = await import("../src/lib/engine");
    await runNodes(["r1"], false, ["r1"]);
    expect(posted.length).toBe(1);

    posted.length = 0;
    await runNodes(["r1", "r2"], false);
    expect(posted.length).toBe(1); // only r2; r1 was already done
    expect(useStore.getState().runtime.r1.status).toBe("done");
  });

  it("reuses an entire finished group when running the next one", async () => {
    await canvas();
    const { runNodes, runScope } = await import("../src/lib/engine").then(async (m) => ({ ...m, runScope: (m as any).runScope }));
    void runScope;
    // Run references, then characters: characters needs r1/r2 as inputs, but they are done.
    await runNodes(["r1", "r2"], false, ["r1", "r2"]);
    posted.length = 0;
    await runNodes(["r1", "r2", "c1", "c2", "c3"], false);
    expect(posted.length).toBe(3);
  });

  it("still redoes everything when asked to — that is what Run workflow means", async () => {
    await canvas();
    const { runNodes } = await import("../src/lib/engine");
    await runNodes(["r1", "r2"], false, ["r1", "r2"]);
    posted.length = 0;
    await runNodes(["r1", "r2"], true); // `all`
    expect(posted.length).toBe(2);
  });
});

describe("the estimate is the sent work, not the covered work", () => {
  it("counts finished nodes as reuse, and prices only what will be sent", async () => {
    const useStore = await canvas();
    const { runNodes } = await import("../src/lib/engine");
    const { finishedOf, scopeEstimate } = await import("../src/lib/groupRun");
    await runNodes(["r1", "r2"], false, ["r1", "r2"]);
    useStore.getState().setRuntime("r1", { quote: 40 });
    useStore.getState().setRuntime("r2", { quote: 40 });
    useStore.getState().setRuntime("c1", { quote: 25 });

    const ids = ["r1", "r2", "c1", "c2"];
    const done = (id: string) => useStore.getState().runtime[id]?.status === "done";
    const { willRun, reuse } = finishedOf(ids, done);
    expect(reuse.sort()).toEqual(["r1", "r2"]);
    expect(willRun.sort()).toEqual(["c1", "c2"]);

    // `c2` has no quote, so the honest total is "unknown" — not 25, which is what a sum over the
    // covered set would have produced once the finished nodes were (rightly) excluded.
    const e = scopeEstimate(willRun, (id) => useStore.getState().runtime[id]?.quote);
    expect(e.total).toBeUndefined();
    expect(scopeEstimate(["c1"], (id) => useStore.getState().runtime[id]?.quote).total).toBe(25);
  });
});

describe("a node whose reference is missing is named before the press", () => {
  it("reports it from the plan, with the port that has nothing behind it", async () => {
    const useStore = await canvas();
    const { planRun } = await import("../src/lib/groupRun");
    const { viability } = await import("../src/lib/dormant");
    const v = viability();
    const plan = planRun(useStore.getState().nodes, useStore.getState().edges, "group", ["gc"], (id) => v.get(id) ?? { ok: true });
    // Every character has a prompt and an image here, so nothing is blocked — and the plan says so
    // rather than leaving the field undefined.
    expect(plan.blocked).toEqual([]);
  });

  it("catches a required image port with no wire at all", async () => {
    const useStore = await canvas();
    const { planRun } = await import("../src/lib/groupRun");
    const { viability } = await import("../src/lib/dormant");
    // Pull the wire that feeds `c3`'s reference image: the node now has a prompt but no picture.
    useStore.getState().deleteEdge("p4");
    void useStore;
    const v = viability();
    const plan = planRun(useStore.getState().nodes, useStore.getState().edges, "group", ["gc"], (id) => v.get(id) ?? { ok: true });
    const blocked = plan.blocked.map((b) => b.id);
    expect(blocked).toContain("c3");
    const why = plan.blocked.find((b) => b.id === "c3")!.reason;
    expect(why).toMatch(/required but nothing reaches it/);
  });

  it("does not count a blocked node as work to run", async () => {
    // A node that will be skipped is not a request, so it must not be in the price either.
    const useStore = await canvas();
    const { planRun } = await import("../src/lib/groupRun");
    const { viability } = await import("../src/lib/dormant");
    useStore.getState().deleteEdge("p4");
    const v = viability();
    const plan = planRun(useStore.getState().nodes, useStore.getState().edges, "group", ["gc"], (id) => v.get(id) ?? { ok: true });
    const runnable = plan.ids.filter((id) => !plan.blocked.some((b) => b.id === id));
    expect(runnable).not.toContain("c3");
  });
});
