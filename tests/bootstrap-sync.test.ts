import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  configured: true,
  client: { auth: { getUser: vi.fn(async () => ({ data: { user: { id: "user-1" } } })) } },
  setSyncClient: vi.fn(),
  pushWorkflow: vi.fn(async () => ({ ok: true as const })),
  pullWorkflow: vi.fn(async () => null as any),
  pullSettings: vi.fn(async () => null),
  pullLibrary: vi.fn(async () => ({ outcome: { ok: true as const }, rows: {} })),
}));

vi.mock("../src/lib/supabase/env", () => ({ supabaseConfigured: () => mocks.configured }));
vi.mock("../src/lib/supabase/client", () => ({ createClient: () => mocks.client }));
vi.mock("../src/lib/api", () => ({ auth: { apiKey: "" }, setAuth: vi.fn(), wipeLocalWorkspace: vi.fn() }));
vi.mock("../src/lib/sync", () => ({
  CURRENT_KEY: "__current__",
  setSyncClient: mocks.setSyncClient,
  pushWorkflow: mocks.pushWorkflow,
  pullWorkflow: mocks.pullWorkflow,
  pullSettings: mocks.pullSettings,
  pullLibrary: mocks.pullLibrary,
  deleteWorkflow: vi.fn(async () => true),
}));

const workflow = (name: string, prompt: string) => ({
  schemaVersion: 1,
  name,
  nodes: [{ id: "node-1", type: "input", position: { x: 0, y: 0 }, data: { prompt } }],
  edges: [],
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.configured = true;
  mocks.client.auth.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  mocks.pushWorkflow.mockResolvedValue({ ok: true });
  mocks.pullWorkflow.mockResolvedValue(null);
  mocks.pullSettings.mockResolvedValue(null);
  mocks.pullLibrary.mockResolvedValue({ outcome: { ok: true }, rows: {} });
});

describe("signed-in canvas bootstrap sync", () => {
  it("uploads an existing browser canvas to the account without waiting for another edit", async () => {
    const local = workflow("My canvas", "existing work");
    localStorage.setItem("a2e-flow:workflow", JSON.stringify(local));
    const { useStore } = await import("../src/lib/store");
    useStore.getState().load(local as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    await bootstrapSync(local as any);

    expect(mocks.setSyncClient).toHaveBeenCalledOnce();
    expect(mocks.pullWorkflow).not.toHaveBeenCalled();
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({
      name: "My canvas",
      nodes: [expect.objectContaining({ data: expect.objectContaining({ prompt: "existing work" }) })],
    }));
  });

  it("restores the account canvas when no local save existed at app startup", async () => {
    const cloud = workflow("Cloud canvas", "from account");
    mocks.pullWorkflow.mockResolvedValue(cloud as any);
    const { useStore } = await import("../src/lib/store");
    const starter = workflow("Starter", "default");
    useStore.getState().load(starter as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    await bootstrapSync(null);

    expect(useStore.getState().name).toBe("Cloud canvas");
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({ name: "Cloud canvas" }));
  });

  it("does not replace edits made while the account canvas is loading", async () => {
    const cloud = workflow("Cloud canvas", "from account");
    let finishPull!: (value: typeof cloud) => void;
    mocks.pullWorkflow.mockReturnValueOnce(new Promise((resolve) => { finishPull = resolve; }) as any);
    const { useStore } = await import("../src/lib/store");
    useStore.getState().load(workflow("Starter", "default") as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    const bootstrap = bootstrapSync(null);
    await vi.waitFor(() => expect(mocks.pullWorkflow).toHaveBeenCalled());
    useStore.getState().updateData("node-1", { prompt: "my new edit" });
    finishPull(cloud);
    await bootstrap;

    expect(useStore.getState().name).toBe("Starter");
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({
      name: "Starter",
      nodes: [expect.objectContaining({ data: expect.objectContaining({ prompt: "my new edit" }) })],
    }));
  });
});
