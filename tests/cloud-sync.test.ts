import { describe, expect, it } from "vitest";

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

  it("reports the same status for named library saves", async () => {
    const { setSyncClient } = await import("../src/lib/sync");
    const { library, saveStatus } = await import("../src/lib/store");
    setSyncClient(fakeClient({ user: { id: "u1" }, error: { code: "42P01", message: 'relation "public.workflows" does not exist' } }));
    library.save({ name: "named", nodes: [], edges: [] } as any);
    await tick();
    expect(saveStatus().cloud).toBe("failed");
  });
});
