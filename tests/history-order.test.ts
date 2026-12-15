import { describe, expect, it, vi } from "vitest";
import { parseWhen } from "../src/lib/history";

/**
 * The Downloads list is newest-first, and the screenshot that prompted this had 44-minute-old rows
 * above 12-minute-old ones. Sorting was correct in code, so the fault was in what it sorted by:
 * `Date.parse` returns NaN for an epoch number or numeric string, and a NaN timestamp sorts to the
 * *bottom* of a newest-first list — which reads as a sort bug, not a parse bug.
 *
 * These pin the parsing, the ordering rule, and the fact that the tier parameter is found wherever
 * A2E happens to put it.
 */

const mk = (n: number, when: unknown, extra: Record<string, unknown> = {}) => ({
  id: `r${n}`, _id: `r${n}`, current_status: "completed",
  result_url: `https://cdn.example/${n}.mp4`,
  createdAt: when,
  ...extra,
});

// Records are served per family, keyed by the requested path. Serving every record to whichever
// family happened to scan first would test the wrong definition.
let byFamily: Record<string, any[]> = {};
const served = new Set<string>();
vi.mock("../src/lib/api", () => ({
  a2e: vi.fn(async (path: string) => {
    if (served.has(path)) return { all_records: [] };
    served.add(path);
    // `recordsOf` reads the payload directly or under `data`; the extra pages return empty so
    // pagination terminates.
    return { all_records: byFamily[path] ?? [] };
  }),
  A2EError: class extends Error { status = 0; },
}));

const load = async (rows: any[], family = "/v1/userImage2Video") => {
  // The sync asks the family's documented history verb and falls through the others, so the records
  // are served at every candidate path. Which verb a family uses is pinned in
  // tests/history-endpoints.test.ts; these tests are about ordering, not routing.
  const paths = [`${family}/allRecords`, `${family}/list`, `${family}/records`];
  byFamily = Object.fromEntries(paths.map((p) => [p, rows]));
  served.clear();
  vi.resetModules();
  const { syncHistory } = await import("../src/lib/history");
  return syncHistory();
};

describe("parseWhen", () => {
  it("accepts ISO strings, epoch milliseconds, epoch seconds and numeric strings", () => {
    const iso = "2026-12-02T01:42:00.000Z";
    const ms = Date.parse(iso);
    expect(parseWhen(iso)).toBe(ms);
    expect(parseWhen(ms)).toBe(ms);
    expect(parseWhen(String(ms))).toBe(ms);
    expect(parseWhen(Math.floor(ms / 1000))).toBe(ms); // seconds, not a 1970 date
  });

  it("returns undefined rather than NaN for junk, so it can't sort as epoch 0", () => {
    for (const junk of [undefined, null, "", "not a date", NaN, 0, -5, {}]) {
      expect(parseWhen(junk as any), String(junk)).toBeUndefined();
    }
  });
});

describe("history ordering", () => {
  it("puts the newest first regardless of the timestamp shape A2E used", async () => {
    const now = Date.now();
    // Deliberately mixed shapes, out of order, including old rows.
    const h = await load([
      mk(1, new Date(now - 44 * 60_000).toISOString()),   // 44 min ago, ISO
      mk(2, Math.floor((now - 20_000) / 1000)),           // 20 s ago, epoch SECONDS
      mk(3, now - 3 * 86_400_000),                        // 3 days ago, epoch MS
      mk(4, String(now - 12 * 60_000)),                   // 12 min ago, numeric string
    ]);
    const times = h.items.map((i) => i.createdAt!);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(h.items[0].id).toBe("r2");   // 20 seconds ago
    expect(h.items[1].id).toBe("r4");   // 12 minutes ago
    expect(h.items[2].id).toBe("r1");   // 44 minutes ago
    expect(h.items[3].id).toBe("r3");   // 3 days ago
  });

  it("orders rows with no timestamp last, never as 1970", async () => {
    const now = Date.now();
    const h = await load([mk(1, undefined), mk(2, now - 60_000), mk(3, "garbage")]);
    expect(h.items.map((i) => i.id)).toEqual(["r2", "r1", "r3"].sort((a, b) => (a === "r2" ? -1 : b === "r2" ? 1 : 0)));
    expect(h.items[0].id).toBe("r2");
    expect(h.items.slice(1).every((i) => i.createdAt === undefined || Number.isFinite(i.createdAt))).toBe(true);
  });

  it("is stable for records sharing a timestamp", async () => {
    const t = Date.now();
    const a = await load([mk(1, t), mk(2, t), mk(3, t)]);
    const b = await load([mk(3, t), mk(1, t), mk(2, t)]);
    expect(a.items.map((i) => i.id)).toEqual(b.items.map((i) => i.id));
  });
});

describe("exact model on history rows", () => {
  it("finds the selector inside a params bucket", async () => {
    const h = await load([mk(1, Date.now(), { params: { model_version: "a2e-v2-flash" } })]);
    expect(h.items[0].model).toBe("A2E v2 Flash");
  });

  it("finds it at the top level of the record", async () => {
    // Some families echo the selector directly on the record — this used to fall back to the family.
    const h = await load([mk(1, Date.now(), { model_version: "a2e-v2" })]);
    expect(h.items[0].model).not.toBe("A2E Video");
    expect(h.items[0].model).toContain("v2");
  });

  it("finds it one level down, in an envelope object", async () => {
    const h = await load([mk(1, Date.now(), { request_data: { params: { model_type: "a2e-v3" } } })]);
    expect(h.items[0].model).toContain("v3");
  });

  it("falls back to the family name when the record really carries no selector", async () => {
    const h = await load([mk(1, Date.now())]);
    expect(h.items[0].model).toBe("A2E Video");
  });
});
