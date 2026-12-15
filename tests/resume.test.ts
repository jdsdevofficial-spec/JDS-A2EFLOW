import { beforeEach, describe, expect, it } from "vitest";
import { loadSaved, makeNode, persistWorkflow, useStore } from "../src/lib/store";
import { setAuth } from "../src/lib/api";
import { resumeInterrupted } from "../src/lib/engine";

/**
 * A refresh in the middle of a generation.
 *
 * The old behaviour: runtime lived only in memory, so the node came back idle, the polling
 * loop was gone, and the finished video was never collected — although the task may still have been charged.
 * These tests hold the task ids through a "reload" and check that polling reattaches instead
 * of submitting a second task.
 */

let polled: string[] = [];
let posts: string[] = [];
let status = "processing";

function fakeServer() {
  polled = [];
  posts = [];
  status = "processing";
  (globalThis as any).fetch = async (url: any, init: any = {}) => {
    const u = String(url);
    if ((init.method ?? "GET") === "POST") posts.push(u);
    if (u.includes("/klingVideo/")) {
      polled.push(u);
      const done = status === "completed";
      return {
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () =>
          JSON.stringify({
            code: 0,
            data: done
              ? { _id: "task_abc123", current_status: "completed", result_video_url: "https://cdn.test/out.mp4", coins: 250 }
              : { _id: "task_abc123", current_status: "processing" },
          }),
      } as any;
    }
    return { ok: true, status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ code: 0, data: {} }) } as any;
  };
}

const node = (taskIds: string[]) => {
  useStore.getState().load({ nodes: [], edges: [], name: "w" } as any, { force: true });
  const n = makeNode("model", { x: 0, y: 0 }, { modelId: "kling-4.0" });
  useStore.getState().addNode(n);
  if (taskIds.length) {
    useStore.getState().setRuntime(n.id, { status: "processing", taskIds, startedAt: Date.now() - 5000, message: "Task queued" });
  }
  return n;
};

beforeEach(() => {
  setAuth("sk", "https://cheap.dev");
  useStore.getState().set({ apiKeySet: true });
  fakeServer();
});

describe("a run in flight survives a reload", () => {
  it("is written to storage with its task ids", () => {
    const n = node(["task_abc123"]);
    persistWorkflow();
    const saved = loadSaved();
    expect(saved?.runs?.[n.id]).toBeTruthy();
    expect(saved?.runs?.[n.id].taskIds).toEqual(["task_abc123"]);
    expect(saved?.runs?.[n.id].modelId).toBe("kling-4.0");
  });

  it("comes back as 'resuming', not idle", () => {
    const n = node(["task_abc123"]);
    persistWorkflow();
    const saved = loadSaved()!;
    useStore.getState().load(saved, { force: true }); // the reload
    const rt = useStore.getState().runtime[n.id];
    expect(rt.status).toBe("resuming");
    expect(rt.taskIds).toEqual(["task_abc123"]);
  });

  it("reattaches to the same task instead of submitting a new one", async () => {
    const n = node(["task_abc123"]);
    persistWorkflow();
    useStore.getState().load(loadSaved()!, { force: true });

    status = "completed";
    await resumeInterrupted();

    expect(posts, "no new generation may be started").toEqual([]);
    expect(polled.some((u) => u.includes("task_abc123"))).toBe(true);
    const rt = useStore.getState().runtime[n.id];
    expect(rt.status).toBe("done");
    expect(rt.results?.[0].url).toBe("https://cdn.test/out.mp4");
    expect(rt.coins).toBe(250);
    expect(useStore.getState().log.at(-1)?.msg).toContain("charged $2.50");
  });

  it("keeps waiting when the task has not finished yet", async () => {
    const n = node(["task_abc123"]);
    persistWorkflow();
    useStore.getState().load(loadSaved()!, { force: true });
    // The first poll says "processing", so resume keeps waiting; abort it quickly.
    const p = resumeInterrupted();
    await new Promise((r) => setTimeout(r, 60));
    expect(posts).toEqual([]);
    expect(useStore.getState().runtime[n.id]?.status).not.toBe("error");
    // Don't leave a 5s poll loop running for the rest of the suite.
    const { stopAll } = await import("../src/lib/engine");
    stopAll();
    await p.catch(() => undefined);
  });

  it("does not resurrect a run that already had results", () => {
    const n = node([]);
    useStore.getState().setRuntime(n.id, { status: "done", results: [{ type: "video", url: "https://cdn.test/old.mp4" }] });
    persistWorkflow();
    useStore.getState().load(loadSaved()!, { force: true });
    expect(useStore.getState().runtime[n.id].status).toBe("done");
    expect(useStore.getState().runtime[n.id].results?.[0].url).toBe("https://cdn.test/old.mp4");
  });
});
