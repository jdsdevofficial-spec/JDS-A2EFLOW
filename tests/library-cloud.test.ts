/**
 * Saved workflows are database-backed.
 *
 * The workflow library used to present only this browser's localStorage rows
 * ("Workflow library (this browser)") even though the account mirror existed.
 * Named saves now migrate up to the Supabase `workflows` table, the library
 * hydrates from it on open, and the UI can claim "your account" only when the
 * account read actually landed — with the unconfigured case naming its fix
 * (re-run supabase/schema.sql) instead of showing an empty list.
 */
import { beforeEach, describe, expect, it } from "vitest";

const tick = () => new Promise((r) => setTimeout(r, 0));

/** Matches the exact call chains sync.ts makes against the Supabase client. */
const fakeClient = (opts: {
  user?: { id: string } | null;
  rows?: { name: string; data: unknown }[];
  selectError?: { code?: string; message?: string } | null;
  upsertError?: { code?: string; message?: string } | null;
  throws?: boolean;
}) => {
  const upserts: { name: string }[] = [];
  return {
    upserts,
    auth: { getUser: async () => ({ data: { user: opts.user ?? null } }) },
    from: () => ({
      select: () => ({
        neq: () => ({
          order: async () => {
            if (opts.throws) throw new Error("fetch failed");
            return { data: opts.rows ?? [], error: opts.selectError ?? null };
          },
        }),
      }),
      upsert: async (row: { name: string }) => {
        if (opts.throws) throw new Error("fetch failed");
        upserts.push(row);
        return { error: opts.upsertError ?? null };
      },
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
  } as any;
};

const LIB = "a2e-flow:library";
const wf = (name: string, marker?: string) => ({ name, nodes: [], edges: [], marker } as any);

beforeEach(() => {
  localStorage.clear();
});

describe("the workflow library is database-backed", () => {
  it("migrates local-only saves up to the account and merges the account list (account wins)", async () => {
    localStorage.setItem(
      LIB,
      JSON.stringify({ localOnly: wf("localOnly", "local"), shared: wf("shared", "local") }),
    );
    const client = fakeClient({
      user: { id: "u1" },
      rows: [
        { name: "shared", data: wf("shared", "cloud") },
        { name: "fromCloud", data: wf("fromCloud") },
      ],
    });
    const { setSyncClient } = await import("../src/lib/sync");
    const { library, saveStatus } = await import("../src/lib/store");
    setSyncClient(client);

    const merged = await library.hydrate();
    await tick();

    // Local-only saves migrate up; the account copy of a shared name wins
    // instead of being re-pushed over itself.
    expect(client.upserts.map((u: { name: string }) => u.name)).toEqual(["localOnly"]);
    expect((merged.shared as any).marker).toBe("cloud");
    expect(merged.fromCloud).toBeTruthy();
    expect(merged.localOnly).toBeTruthy();
    // The merge is cached locally so the library works offline next time.
    expect(JSON.parse(localStorage.getItem(LIB)!).fromCloud).toBeTruthy();
    // The read landed — the UI may say "your account".
    expect(saveStatus().cloud).toBe("saved");
  });

  it("names why the account library is unavailable instead of showing an empty list", async () => {
    localStorage.setItem(LIB, JSON.stringify({ local: wf("local") }));
    const { setSyncClient } = await import("../src/lib/sync");
    const { library, saveStatus } = await import("../src/lib/store");

    // The table was never created on this project — same fix as cloud saves.
    const broken = fakeClient({
      user: { id: "u1" },
      selectError: { code: "42P01", message: 'relation "public.workflows" does not exist' },
    });
    setSyncClient(broken);
    const list = await library.hydrate();
    await tick();
    expect(Object.keys(list)).toEqual(["local"]); // local stays the fallback list
    expect(broken.upserts.length).toBe(0); // and nothing is pushed into the void
    expect(saveStatus().cloud).toBe("failed");
    expect(saveStatus().cloudMessage).toContain("supabase/schema.sql");

    // Signed out is not a failure — there is simply no account to read.
    setSyncClient(fakeClient({ user: null }));
    await library.hydrate();
    await tick();
    expect(saveStatus().cloud).toBe("off");
  });
});
