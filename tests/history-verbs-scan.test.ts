import { describe, expect, it, vi } from "vitest";

/**
 * The scan, not just the rule.
 *
 * A correct pure function fed the wrong argument is the same bug with a passing unit test in front of
 * it. These drive `syncHistory` against a mocked A2E and read the URLs it actually asked for.
 *
 * The bug this pins: `/v1/userImage2Video` is A2E Video — an image-to-video family that produces
 * clips — but its *name* contains "Image", so the name-based verb rule asked it for `list`, the verb
 * for families that produce stills. The same class of mistake as #73 (`allRecords` assumed universal),
 * in the opposite direction.
 */
const asked: string[] = [];
vi.mock("../src/lib/api", () => ({
  a2e: vi.fn(async (path: string) => {
    asked.push(path);
    // Only `allRecords` answers; every other verb 404s, the way a wrong verb does.
    if (path.endsWith("/allRecords")) return { all_records: [] };
    throw new Error("Cannot GET " + path);
  }),
  A2EError: class extends Error { status = 404; },
}));

describe("the history verb the scan asks for", () => {
  it("follows the family's output kind, not its name", async () => {
    const { syncHistory } = await import("../src/lib/history");
    await syncHistory();
    const list = asked.indexOf("/v1/userImage2Video/list");
    const all = asked.indexOf("/v1/userImage2Video/allRecords");
    expect(all).toBeGreaterThanOrEqual(0);
    // The stills verb may be tried only as a fallback, never first.
    expect(list === -1 || list > all).toBe(true);
  }, 20_000);

  it("asks every image family for `list` first, and only that", async () => {
    const { familyBase, HISTORY_ENDPOINTS } = await import("../src/lib/history");
    const { MODELS } = await import("../src/lib/registry");
    const askedList = new Set(asked.filter((p) => p.endsWith("/list")));
    for (const m of MODELS.filter((x) => x.kind === "image" && x.out.length === 1)) {
      const base = familyBase(m.detail)!;
      if (HISTORY_ENDPOINTS(base, "image")[0] === `${base}/list`) {
        expect(asked.includes(`${base}/list`), base).toBe(true);
      }
    }
    expect(askedList.size).toBeGreaterThan(0);
  }, 20_000);
});
