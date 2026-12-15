import { describe, expect, it } from "vitest";
import { historyFailures, type HistorySync } from "../src/lib/history";

/**
 * The note under the Downloads list.
 *
 * A partial history scan is the most misleading state the panel can be in: the count looks complete,
 * the files that failed to list look like files that never existed. So the note has to name every
 * endpoint that refused and say why in words, not a status code.
 */
const sync = (rows: [string, string?, string?][]): HistorySync =>
  ({
    items: [], fetchedAt: 0,
    perFamily: rows.map(([family, error, reason]) => ({ family, model: "x", count: error ? 0 : 1, error, reason })),
  }) as HistorySync;

describe("explaining a partial history scan", () => {
  it("says nothing when every family answered", () => {
    expect(historyFailures(sync([["/v1/userNanoBanana/detail"], ["/v1/userGptImage/detail"]]))).toEqual([]);
  });

  it("groups several endpoints that failed for the same reason into one line", () => {
    const g = historyFailures(sync([
      ["/v1/userNanoBanana/detail", "404", "no history for this endpoint"],
      ["/v1/userGptImage/detail", "404", "no history for this endpoint"],
      ["/v1/userVeo/detail", "401", "your key is not allowed to read it"],
    ]));
    expect(g).toHaveLength(2);
    expect(g[0]).toEqual({ reason: "no history for this endpoint", families: ["userNanoBanana", "userGptImage"] });
    expect(g[1].reason).toBe("your key is not allowed to read it");
  });

  it("does not drop families past the fourth — it counts them", () => {
    // The old note printed two and an ellipsis, so which five were missing was unknowable.
    const rows: [string, string, string][] = ["a", "b", "c", "d", "e", "f"].map((k) => [`/v1/${k}/detail`, "404", "no history for this endpoint"]);
    const [group] = historyFailures(sync(rows));
    expect(group.families).toHaveLength(6);
    expect(group.families.join(",")).toContain("f");
  });
});
