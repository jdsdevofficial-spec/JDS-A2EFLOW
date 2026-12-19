import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  configured: true,
  clientGen: 0,
  client: {
    auth: {
      getUser: vi.fn(async () => ({ data: { user: { id: "user-1" } }, error: null as any })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
  },
  setSyncClient: vi.fn(() => { mocks.clientGen += 1; }),
  pushWorkflow: vi.fn(async () => ({ ok: true as const })),
  pullWorkflow: vi.fn(async () => null as any),
  pullWorkflowMeta: vi.fn(async () => null as any),
  pushSettings: vi.fn(async () => undefined),
  pullSettings: vi.fn(async () => null),
  pullLibrary: vi.fn(async () => ({ outcome: { ok: true as const }, rows: {} })),
}));

vi.mock("../src/lib/supabase/env", () => ({ supabaseConfigured: () => mocks.configured }));
const createClientMock = vi.fn((_config?: unknown) => mocks.client);
vi.mock("../src/lib/supabase/client", () => ({ createClient: (config?: unknown) => createClientMock(config) }));
vi.mock("../src/lib/api", () => ({ auth: { apiKey: "" }, setAuth: vi.fn(), wipeLocalWorkspace: vi.fn() }));
vi.mock("../src/lib/sync", () => ({
  CURRENT_KEY: "__current__",
  setSyncClient: mocks.setSyncClient,
  syncClientGeneration: () => mocks.clientGen,
  pushWorkflow: mocks.pushWorkflow,
  pullWorkflow: mocks.pullWorkflow,
  pullWorkflowMeta: mocks.pullWorkflowMeta,
  pushSettings: mocks.pushSettings,
  pullSettings: mocks.pullSettings,
  pullLibrary: mocks.pullLibrary,
  deleteWorkflow: vi.fn(async () => true),
  lastCloudError: vi.fn(() => undefined),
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
  mocks.client.auth.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
  mocks.pushWorkflow.mockResolvedValue({ ok: true });
  mocks.pullWorkflow.mockResolvedValue(null);
  mocks.pullWorkflowMeta.mockResolvedValue(null);
  mocks.pushSettings.mockResolvedValue(undefined);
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
    expect(mocks.pullWorkflowMeta).not.toHaveBeenCalled();
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({
      name: "My canvas",
      nodes: [expect.objectContaining({ data: expect.objectContaining({ prompt: "existing work" }) })],
    }));
  });

  it("restores the account canvas when no local save existed at app startup", async () => {
    const cloud = workflow("Cloud canvas", "from account");
    mocks.pullWorkflowMeta.mockResolvedValue({ workflow: cloud, updatedAt: Date.now() } as any);
    const { useStore } = await import("../src/lib/store");
    const starter = workflow("Starter", "default");
    useStore.getState().load(starter as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    await bootstrapSync(null);

    expect(useStore.getState().name).toBe("Cloud canvas");
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({ name: "Cloud canvas" }));
  });

  it("adopts a strictly newer cloud canvas over an older local copy", async () => {
    const local = workflow("Older local", "stale");
    const cloud = workflow("Newer cloud", "from other device");
    localStorage.setItem("a2e-flow:workflow", JSON.stringify(local));
    localStorage.setItem("a2e-flow:workflow-at", String(1_000_000));
    mocks.pullWorkflowMeta.mockResolvedValue({ workflow: cloud, updatedAt: 1_010_000 } as any);
    const { useStore } = await import("../src/lib/store");
    useStore.getState().load(local as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    await bootstrapSync(local as any);

    expect(mocks.pullWorkflowMeta).toHaveBeenCalledWith("__current__");
    expect(useStore.getState().name).toBe("Newer cloud");
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({ name: "Newer cloud" }));
  });

  it("keeps the browser canvas when signing in if the account has no newer copy", async () => {
    // The graph carried into sign-in (the demo canvas, or local first-session
    // work) must survive bootstrap: an older or empty account row never
    // replaces a non-empty local canvas — only a strictly newer cloud copy wins.
    const local = workflow("Demo graph", "carried into sign-in");
    localStorage.setItem("a2e-flow:workflow", JSON.stringify(local));
    localStorage.setItem("a2e-flow:workflow-at", String(2_000_000));
    mocks.pullWorkflowMeta.mockResolvedValue({
      workflow: workflow("Older cloud", "stale"),
      updatedAt: 1_000_000,
    } as any);
    const { useStore } = await import("../src/lib/store");
    useStore.getState().load(local as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    await bootstrapSync(local as any);

    expect(useStore.getState().name).toBe("Demo graph");
    // The kept local copy is what mirrors back up to the account.
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({ name: "Demo graph" }));
  });

  it("holds cloud pushes during bootstrap so edits wait until cloud/local resolution finishes", async () => {
    const cloud = workflow("Cloud canvas", "from account");
    let finishPull!: (value: any) => void;
    mocks.pullWorkflowMeta.mockReturnValueOnce(new Promise((resolve) => { finishPull = resolve; }) as any);
    const { useStore, persistWorkflow } = await import("../src/lib/store");
    useStore.getState().load(workflow("Starter", "default") as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    const bootstrap = bootstrapSync(null);
    await vi.waitFor(() => expect(mocks.pullWorkflowMeta).toHaveBeenCalled());
    // While bootstrap is resolving, cloud writes are held.
    persistWorkflow();
    expect(mocks.pushWorkflow).not.toHaveBeenCalled();

    finishPull({ workflow: cloud, updatedAt: 2_000_000 });
    await bootstrap;

    expect(useStore.getState().name).toBe("Cloud canvas");
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({ name: "Cloud canvas" }));
  });

  it("does not replace edits made while the account canvas is loading", async () => {
    const cloud = workflow("Cloud canvas", "from account");
    let finishPull!: (value: any) => void;
    mocks.pullWorkflowMeta.mockReturnValueOnce(new Promise((resolve) => { finishPull = resolve; }) as any);
    const { useStore } = await import("../src/lib/store");
    useStore.getState().load(workflow("Starter", "default") as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    const bootstrap = bootstrapSync(null);
    await vi.waitFor(() => expect(mocks.pullWorkflowMeta).toHaveBeenCalled());
    useStore.getState().updateData("node-1", { prompt: "my new edit" });
    finishPull({ workflow: cloud, updatedAt: 2_000_000 });
    await bootstrap;

    expect(useStore.getState().name).toBe("Starter");
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({
      name: "Starter",
      nodes: [expect.objectContaining({ data: expect.objectContaining({ prompt: "my new edit" }) })],
    }));
  });

  it("uses server-passed Supabase config when browser env vars are absent", async () => {
    mocks.configured = false;
    createClientMock.mockClear();
    const { useStore } = await import("../src/lib/store");
    useStore.getState().load(workflow("Starter", "default") as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    await bootstrapSync(null, { url: "https://example.supabase.co", key: "sb_publishable_123" });

    expect(createClientMock).toHaveBeenCalledWith({ url: "https://example.supabase.co", key: "sb_publishable_123" });
    expect(mocks.setSyncClient).toHaveBeenCalledWith(mocks.client);
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({ name: "Starter" }));
  });

  it("restores the account canvas when the local save is empty", async () => {
    const cloud = workflow("Cloud canvas", "from account");
    mocks.pullWorkflowMeta.mockResolvedValue({ workflow: cloud, updatedAt: Date.now() } as any);
    const { useStore } = await import("../src/lib/store");
    useStore.getState().load({ name: "Untitled workflow", nodes: [], edges: [] } as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    await bootstrapSync({ name: "Untitled workflow", nodes: [], edges: [] } as any);

    expect(mocks.pullWorkflowMeta).toHaveBeenCalledWith("__current__");
    expect(useStore.getState().name).toBe("Cloud canvas");
  });

  it("does not push the previous user's canvas when the signed-in account switches", async () => {
    localStorage.setItem("a2e-flow:user", "user-old");
    const oldLocal = workflow("Old user canvas", "secret");
    const { useStore } = await import("../src/lib/store");
    useStore.getState().load(oldLocal as any, { force: true });

    const { bootstrapSync } = await import("../src/lib/bootstrap");
    await bootstrapSync(oldLocal as any);

    expect(mocks.pullWorkflowMeta).toHaveBeenCalledWith("__current__");
    expect(mocks.pushWorkflow).toHaveBeenCalledWith("__current__", expect.objectContaining({
      name: "Untitled workflow",
      nodes: [],
    }));
  });

  it("surfaces bootstrap auth errors instead of failing silently", async () => {
    mocks.client.auth.getUser.mockResolvedValueOnce({ data: { user: null } as any, error: { message: "Auth backend timeout" } });
    const { bootstrapSync } = await import("../src/lib/bootstrap");
    const { saveStatus } = await import("../src/lib/store");

    await bootstrapSync(null);

    expect(saveStatus().cloud).toBe("failed");
    expect(saveStatus().cloudMessage).toContain("Auth backend timeout");
  });
});
