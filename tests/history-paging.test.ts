import { describe, expect, it, vi } from "vitest";

/**
 * Account history paging.
 *
 * The scan used to take whatever one default page the family returned (the documented default
 * is 20 records). A busy few days — exactly A2E's result-retention window — silently pushed
 * newer records off the end of page one: the a2e site showed videos the panel had never heard
 * of. A full-ish first page is now followed by numbered pages, aligned to the page size the
 * family itself used, bounded to 4 pages; a family that refuses paging keeps its first page.
 */

const asked: string[] = [];
let failPaging = false;

vi.mock("../src/lib/api", () => ({
  a2e: vi.fn(async (path: string) => {
    asked.push(path);
    if (path.includes("userImage2Video")) {
      const pageNum = Number(/pageNum=(\d+)/.exec(path)?.[1] ?? 1);
      if (pageNum >= 2 && failPaging) throw new Error("Cannot GET " + path);
      if (pageNum === 1 && !path.includes("?")) {
        // Bare probe = the family's default page: 20 records, a full page.
        return {
          data: {
            records: Array.from({ length: 20 }, (_, i) => ({
              _id: `p${i + 1}`,
              current_status: "completed",
              createdAt: new Date().toISOString(),
              coins: 5,
              result_url: `https://cdn.test/p${i + 1}.mp4`,
            })),
          },
        };
      }
      if (pageNum === 2) {
        return {
          data: {
            records: Array.from({ length: 5 }, (_, i) => ({
              _id: `p${i + 21}`,
              current_status: "completed",
              createdAt: new Date().toISOString(),
              coins: 5,
              result_url: `https://cdn.test/p${i + 21}.mp4`,
            })),
          },
        };
      }
      return { data: { records: [] } };
    }
    // Every other family answers with a short page — nothing to paginate.
    return {
      data: {
        records: [1, 2, 3].map((i) => ({
          _id: `${path}#${i}`,
          current_status: "completed",
          createdAt: new Date().toISOString(),
          coins: 1,
          result_url: `https://cdn.test/other-${i}.png`,
        })),
      },
    };
  }),
  A2EError: class extends Error { status = 404; },
}));

describe("account history pagination", () => {
  it("follows a full first page and stops on a short one", async () => {
    asked.length = 0;
    failPaging = false;
    const { syncHistory } = await import("../src/lib/history");
    const h = await syncHistory();
    const mine = h.items.filter((i) => i.family.endsWith("userImage2Video"));
    expect(mine.length).toBe(25); // 20 + 5, both pages merged
    expect(mine.map((i) => i.id)).toContain("p25");
    expect(asked.some((p) => p.includes("userImage2Video") && p.includes("pageNum=2"))).toBe(true);
    // Page two came back short (5 < 20) — page three is never asked for.
    expect(asked.some((p) => p.includes("userImage2Video") && p.includes("pageNum=3"))).toBe(false);
  }, 30_000);

  it("a family that refuses paging params keeps its first page", async () => {
    asked.length = 0;
    failPaging = true;
    const { syncHistory } = await import("../src/lib/history");
    const h = await syncHistory();
    const mine = h.items.filter((i) => i.family.endsWith("userImage2Video"));
    expect(mine.length).toBe(20); // page one intact, no crash, no phantom rows
  }, 30_000);

  it("families with short pages are asked exactly once", async () => {
    asked.length = 0;
    failPaging = false;
    const { syncHistory } = await import("../src/lib/history");
    await syncHistory();
    const paged = asked.filter((p) => p.includes("pageNum") && !p.includes("userImage2Video"));
    expect(paged).toEqual([]);
  }, 30_000);
});
