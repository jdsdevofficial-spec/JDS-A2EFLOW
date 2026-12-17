import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/**
 * The expiry was invisible not because it was missing but because the whole meta line was
 * `truncate` and sat *after* the model name — so "· 3 days left" was clipped to "· 3 day…".
 *
 * A layout-regression guard: the row must not go back to a single truncating meta line that
 * contains the expiry.
 */
const src = readFileSync(__dirname + "/../src/components/DownloadsPanel.tsx", "utf8");

describe("download row layout", () => {
  // Anchor on the rendered row, not the earlier `baseName` helper that also mentions nodeName.
  const rowStart = src.indexOf('className="truncate text-[10px] font-medium text-ink">{baseName(it)}');
  const row = src.slice(rowStart, rowStart + 1900);

  it("keeps the expiry out of the truncating line", () => {
    // The name line may truncate; the line holding the expiry must not.
    const expiryLine = row.slice(row.indexOf("when(it.at)"));
    expect(expiryLine.slice(0, 400)).not.toContain("truncate");
  });

  it("gives the model name the flexible width and the expiry a fixed one", () => {
    expect(row).toContain('className="min-w-0 truncate">{it.nodeName}');
    // shrink-0 + whitespace-nowrap is what stops "3 days left" being broken or cut.
    expect(row).toMatch(/shrink-0 whitespace-nowrap[^"]*"[^>]*title=\{e\.full\}/);
  });

  it("renders the expiry whatever the day count, not only inside a 3-day window", () => {
    // The old guard hid everything above three days — and everything below zero.
    expect(row).not.toContain("expiresInDays <= 3");
    expect(row).toContain("expiry(it)");
  });

  it("shows the remaining days as words a person reads at a glance", () => {
    expect(src).toContain('"1 day left"');
    expect(src).toContain("days left");
    expect(src).toContain('"expires today"');
    expect(src).toContain('"expired"');
  });
});

describe("expiry sources", () => {
  it("derives days from the expiration date when no day count is sent", () => {
    // A2E often omits remainingDays while still sending expirationDate; the fallback is what makes
    // the countdown visible at all.
    const h = readFileSync(__dirname + "/../src/lib/history.ts", "utf8");
    expect(h).toContain("(expires - now) / 86_400_000");
    expect(h).toContain("isExpired");
  });

  it("accepts several spellings of the expiry field", () => {
    const h = readFileSync(__dirname + "/../src/lib/history.ts", "utf8");
    for (const k of ["expirationDate", "expiration_date", "result_url_expires_at", "expiration_time", "expiration_days", "expirationDays", "expireAt", "expiresAt"]) {
      expect(h).toContain(k);
    }
  });
});
