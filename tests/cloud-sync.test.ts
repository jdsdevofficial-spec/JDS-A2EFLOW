import { describe, expect, it, vi } from "vitest";

/**
 * Cloud saves for the signed-in account — and their visibility.
 *
 * "Canvases not saving on their account" was undiagnosable because every cloud
 * failure was swallowed (`void syncPush(...)`): the local save said "Saved" and
 * the account mirror could be dead for any reason — including the `workflows`
 * table never having been created on an older Supabase project. Push outcomes
 * now carry a reason, the save status folds it in, and the unconfigured case
 * names its own fix (re-run supabase/schema.sql).
 */

const fakeClient = (opts: {
  user?: { id: string } | null;
  error?: { code?: string; message?: string } | null;
  throws?: boolean;
}) =>
  ({
    auth: { getUser: async () => ({ data: { user: opts.user ?? null } }) },
    from: () => ({
      upsert: async () => {
        if (opts.throws) throw new Error("fetch failed");
        return { error: opts.error ?? null };
      },
    }),
  }) as any;

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("pushWorkflow outcomes", () => {
  it("maps each failure to the reason that says what to do about it", async () => {
    const { setSyncClient, pushWorkflow } = await import("../src/lib/sync");
    const wf = { name: "w", nodes: [], edges: [] } as any;

    setSyncClient(fakeClient({ user: { id: "u1" } }));
    expect(await pushWorkflow("w", wf)).toEqual({ ok: true });

    // The bug behind "canvases not saving on their account": the table (or its
    // unique key) is not there — old project, schema never run or drifted.
    setSyncClient(fakeClient({ user: { id: "u1" }, error: { code: "42P01", message: 'relation "public.workflows" does not exist' } }));
    expect(await pushWorkflow("w", wf)).toEqual({ ok: false, reason: "unconfigured" });

    setSyncClient(fakeClient({ user: { id: "u1" }, error: { message: "Could not find the 'user_id,name' columns of 'workflows' in the schema cache" } }));
    expect(await pushWorkflow("w", wf)).toEqual({ ok: false, reason: "unconfigured" });

    // An ON CONFLICT without the matching unique constraint also means "not set up".
    setSyncClient(fakeClient({ user: { id: "u1" }, error: { message: "there is no unique or exclusion constraint matching the ON CONFLICT specification" } }));
    expect(await pushWorkflow("w", wf)).toEqual({ ok: false, reason: "unconfigured" });

    setSyncClient(fakeClient({ user: { id: "u1" }, error: { code: "23505", message: "duplicate key" } }));
    expect(await pushWorkflow("w", wf)).toEqual({ ok: false, reason: "server" });

    setSyncClient(fakeClient({ user: null }));
    expect(await pushWorkflow("w", wf)).toEqual({ ok: false, reason: "signed-out" });

    setSyncClient(fakeClient({ user: { id: "u1" }, throws: true }));
    expect(await pushWorkflow("w", wf)).toEqual({ ok: false, reason: "offline" });

    // RLS / grant errors and PostgREST schema-cache misses also mean schema.sql needs re-running.
    setSyncClient(fakeClient({ user: { id: "u1" }, error: { code: "42501", message: "new row violates row-level security policy for table \"workflows\"" } }));
    expect(await pushWorkflow("w", wf)).toEqual({ ok: false, reason: "unconfigured" });

    setSyncClient(fakeClient({ user: { id: "u1" }, error: { code: "PGRST205", message: "Could not find the table 'public.workflows' in the schema cache" } }));
    expect(await pushWorkflow("w", wf)).toEqual({ ok: false, reason: "unconfigured" });
  });
});

describe("the save status carries the account-mirror state", () => {
  it("folds a dead cloud write into a visible, actionable status — without touching the local save", async () => {
    const { setSyncClient } = await import("../src/lib/sync");
    const { persistWorkflow, saveStatus, useStore } = await import("../src/lib/store");
    useStore.getState().load({ name: "t", nodes: [], edges: [] } as any, { force: true });

    setSyncClient(fakeClient({ user: { id: "u1" }, error: { code: "42P01", message: 'relation "public.workflows" does not exist' } }));
    persistWorkflow();
    await tick();
    expect(saveStatus().ok).toBe(true); // local write is fine
    expect(saveStatus().cloud).toBe("failed");
    expect(saveStatus().cloudMessage).toContain("supabase/schema.sql");
    expect(saveStatus().cloudMessage).toContain("42P01");

    // A subsequent local autosave must keep the cloud warning visible while the push is in flight.
    setSyncClient({
      auth: { getUser: async () => new Promise(() => {}) },
      from: () => ({ upsert: async () => ({ error: null }) }),
    } as any);
    persistWorkflow();
    expect(saveStatus().cloud).toBe("failed");
    expect(saveStatus().cloudMessage).toContain("42P01");

    // Network/CORS failures must surface instead of looking signed out.
    setSyncClient(fakeClient({ user: { id: "u1" }, throws: true }));
    persistWorkflow();
    await tick();
    expect(saveStatus().cloud).toBe("failed");
    expect(saveStatus().cloudMessage).toContain("fetch failed");

    setSyncClient(fakeClient({ user: { id: "u1" } }));
    persistWorkflow();
    await tick();
    expect(saveStatus().cloud).toBe("saved");
    expect(saveStatus().cloudMessage).toBeUndefined();

    // Signed out is not a failure — nothing to mirror.
    setSyncClient(fakeClient({ user: null }));
    persistWorkflow();
    await tick();
    expect(saveStatus().ok).toBe(true);
    expect(saveStatus().cloud).toBe("off");
  });

  it("still pushes current and named workflows to Supabase when localStorage is full", async () => {
    const { setSyncClient } = await import("../src/lib/sync");
    const { library, persistWorkflow, saveStatus } = await import("../src/lib/store");
    const upsert = vi.fn(async () => ({ error: null }));
    setSyncClient({
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
      from: () => ({ upsert }),
    } as any);

    const spy = vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      const err = new Error("quota exceeded");
      err.name = "QuotaExceededError";
      throw err;
    });
    try {
      persistWorkflow();
      library.save({ name: "named-quota", nodes: [], edges: [] } as any);
      await tick();
    } finally {
      spy.mockRestore();
    }

    expect(saveStatus().ok).toBe(false);
    expect(saveStatus().cloud).toBe("saved");
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ name: "__current__" }), { onConflict: "user_id,name" });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ name: "named-quota" }), { onConflict: "user_id,name" });
  });

  it("reports the same status for named library saves", async () => {
    const { setSyncClient } = await import("../src/lib/sync");
    const { library, saveStatus } = await import("../src/lib/store");
    setSyncClient(fakeClient({ user: { id: "u1" }, error: { code: "42P01", message: 'relation "public.workflows" does not exist' } }));
    library.save({ name: "named", nodes: [], edges: [] } as any);
    await tick();
    expect(saveStatus().cloud).toBe("failed");
  });

  it("prefers getSession() on writes to avoid an extra getUser() roundtrip before upsert", async () => {
    const { setSyncClient, pushWorkflow } = await import("../src/lib/sync");
    const getUser = vi.fn(async () => ({ data: { user: { id: "u1" } } }));
    const getSession = vi.fn(async () => ({ data: { session: { user: { id: "u1" } } } }));
    const upsert = vi.fn(async () => ({ error: null }));
    setSyncClient({ auth: { getSession, getUser }, from: () => ({ upsert }) } as any);

    expect(await pushWorkflow("__current__", { name: "w", nodes: [], edges: [] } as any)).toEqual({ ok: true });
    expect(getSession).toHaveBeenCalledOnce();
    expect(getUser).not.toHaveBeenCalled();
    expect(upsert).toHaveBeenCalledOnce();
  });

  it("coalesces overlapping current-workflow pushes into last-write-wins order", async () => {
    const { setSyncClient } = await import("../src/lib/sync");
    const { persistWorkflow, useStore } = await import("../src/lib/store");
    const savedNames: string[] = [];
    let releaseFirst!: () => void;
    const upsert = vi.fn(async (row: any) => {
      savedNames.push(row.data.name);
      if (savedNames.length === 1) await new Promise<void>((r) => { releaseFirst = r; });
      return { error: null };
    });
    setSyncClient({ auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) }, from: () => ({ upsert }) } as any);

    useStore.getState().load({ name: "v1", nodes: [], edges: [] } as any, { force: true });
    persistWorkflow();
    await tick();
    useStore.getState().setName("v2");
    persistWorkflow();
    useStore.getState().setName("v3");
    persistWorkflow();
    expect(upsert).toHaveBeenCalledTimes(1);

    releaseFirst();
    await vi.waitFor(() => expect(savedNames).toEqual(["v1", "v3"]));
  });

  it("skips debounced autosaves when only layout measurements or selection changed", async () => {
    vi.useFakeTimers();
    try {
      const { setSyncClient } = await import("../src/lib/sync");
      const { useStore } = await import("../src/lib/store");
      const upsert = vi.fn(async () => ({ error: null }));
      setSyncClient({ auth: { getSession: async () => ({ data: { session: { user: { id: "u1" } } } }) }, from: () => ({ upsert }) } as any);

      useStore.getState().load({
        name: "Starter",
        nodes: [{ id: "n1", type: "prompt", position: { x: 0, y: 0 }, data: { text: "hi" } }],
        edges: [],
      } as any, { force: true });
      useStore.getState().onNodesChange([{ id: "n1", type: "dimensions", dimensions: { width: 200, height: 100 } } as any]);
      useStore.getState().onNodesChange([{ id: "n1", type: "select", selected: true }]);
      await vi.advanceTimersByTimeAsync(700);
      expect(upsert).not.toHaveBeenCalled();

      // A real content edit triggers autosave normally.
      useStore.getState().updateData("n1", { text: "updated" });
      await vi.advanceTimersByTimeAsync(700);
      expect(upsert).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("parses updated_at in pullWorkflowMeta and falls back when the column is absent", async () => {
    const { setSyncClient, pullWorkflowMeta } = await import("../src/lib/sync");
    const ts = "2026-12-17T04:00:00.000Z";
    setSyncClient({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { data: { name: "Cloud", nodes: [], edges: [] }, updated_at: ts }, error: null }),
          }),
        }),
      }),
    } as any);
    const meta = await pullWorkflowMeta("__current__");
    expect(meta?.workflow.name).toBe("Cloud");
    expect(meta?.updatedAt).toBe(Date.parse(ts));

    setSyncClient({
      from: () => ({
        select: (cols: string) => ({
          eq: () => ({
            maybeSingle: async () =>
              cols.includes("updated_at")
                ? { data: null, error: { code: "42703", message: "column updated_at does not exist" } }
                : { data: { data: { name: "Legacy", nodes: [], edges: [] } }, error: null },
          }),
        }),
      }),
    } as any);
    const legacy = await pullWorkflowMeta("__current__");
    expect(legacy?.workflow.name).toBe("Legacy");
    expect(legacy?.updatedAt).toBeUndefined();
  });
});
