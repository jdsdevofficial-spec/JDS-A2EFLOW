import { describe, expect, it } from "vitest";
import { urlsIn } from "../src/lib/history";

/**
 * Which URLs in a task record are the deliverable.
 *
 * Reported as "grok finished images still not listed in history". The records were arriving — the
 * scanner was discarding the field that holds the picture. `image_url` was in the skip list, yet A2E's
 * own schemas name `data.image_url` and `data.result_image_url` as the result of a text-to-image task.
 * Meanwhile `input_images` was collected, so a record with only a reference photo produced a row and a
 * record with only a generated picture produced none.
 */
const rec = (extra: Record<string, any>) => ({ _id: "x", current_status: "completed", ...extra });
const urls = (r: any, kind?: any) => urlsIn(r, kind ?? "image").map((u) => u.url);

describe("an image task's result", () => {
  it("is found under `image_url`, the field A2E documents for it", () => {
    expect(urls(rec({ image_url: "https://cdn.test/out.png" }))).toEqual(["https://cdn.test/out.png"]);
  });

  it("is found under `result_image_url` and `image_urls` too", () => {
    expect(urls(rec({ result_image_url: "https://cdn.test/r.png" }))).toEqual(["https://cdn.test/r.png"]);
    expect(urls(rec({ image_urls: ["https://cdn.test/o.png"] }))).toEqual(["https://cdn.test/o.png"]);
  });

  it("lists the picture once when the family repeats it under three names", () => {
    const shouted = rec({
      image_url: "https://cdn.test/out.png",
      image_urls: ["https://cdn.test/out.png"],
      result_image_url: "https://cdn.test/out.png",
    });
    expect(urls(shouted)).toEqual(["https://cdn.test/out.png"]);
  });
});

describe("an input is never a download", () => {
  it("does not offer the reference photo that produced the image", () => {
    expect(urls(rec({ input_images: ["https://cdn.test/in.png"] }))).toEqual([]);
    // …nor when it sits beside the real result.
    const both = rec({ image_url: "https://cdn.test/out.png", input_images: ["https://cdn.test/in.png"] });
    expect(urls(both)).toEqual(["https://cdn.test/out.png"]);
  });
});

describe("a video task's poster frame", () => {
  it("is not listed as a deliverable, even though it lives under `image_url`", () => {
    const v = rec({ image_url: "https://cdn.test/poster.png", video_url: "https://cdn.test/v.mp4" });
    expect(urlsIn(v, "video").map((u) => u.url)).toEqual(["https://cdn.test/v.mp4"]);
  });

  it("is not confused with a reference still under `image_urls`", () => {
    const v = rec({ image_urls: ["https://cdn.test/ref.png"], video_url: "https://cdn.test/v.mp4" });
    expect(urlsIn(v, "video").map((u) => u.url)).toEqual(["https://cdn.test/v.mp4"]);
  });
});

describe("which records count as finished", () => {
  it("accepts the finished states however A2E capitalises or pads them", async () => {
    const { isFinished } = await import("../src/lib/history");
    for (const s of ["completed", "Completed", "COMPLETED", " success ", "succeeded", "Succeed"]) {
      expect(isFinished({ current_status: s }), s).toBe(true);
    }
  });

  it("reads `status` when there is no `current_status`", async () => {
    const { isFinished } = await import("../src/lib/history");
    expect(isFinished({ status: "Completed" })).toBe(true);
    expect(isFinished({ status: "processing" })).toBe(false);
  });

  it("drops failures and cancellations instead of listing them as results", async () => {
    const { isFinished } = await import("../src/lib/history");
    for (const s of ["failed", "Failed", "canceled", "blocked", "error", "expired"]) {
      expect(isFinished({ current_status: s }), s).toBe(false);
    }
  });

  it("keeps a record that carries no status at all", async () => {
    // A finished record from a family that omits the field is still a finished record; hiding it was
    // the earlier behaviour and it made those families look empty.
    const { isFinished } = await import("../src/lib/history");
    expect(isFinished({ _id: "x" })).toBe(true);
    expect(isFinished({ _id: "x", current_status: "" })).toBe(true);
  });
});

describe("hosted-file expiry resolution", () => {
  const DAY = 86_400_000;
  const NOW = Date.parse("2026-12-16T12:00:00Z");

  it("reads Happy Wan's result_url_expires_at timestamp", async () => {
    const { resolveExpiry } = await import("../src/lib/history");
    const target = NOW + 3 * DAY;
    const out = resolveExpiry({ result_url_expires_at: new Date(target).toISOString() }, NOW, NOW);
    expect(out.expiresAt).toBe(target);
    expect(out.expiresInDays).toBeCloseTo(3, 5);
    expect(out.expired).toBeUndefined();
  });

  it("reads Seed Audio's expiration_time and marks past deadlines expired", async () => {
    const { resolveExpiry } = await import("../src/lib/history");
    const future = NOW + 2 * DAY;
    expect(resolveExpiry({ expiration_time: new Date(future).toISOString() }, NOW, NOW)).toMatchObject({
      expiresAt: future,
      expired: undefined,
    });
    const past = NOW - DAY;
    expect(resolveExpiry({ expiration_time: new Date(past).toISOString() }, NOW - 4 * DAY, NOW)).toMatchObject({
      expiresAt: past,
      expired: true,
    });
  });

  it("derives expiry from expiration_days or expirationDays using createdAt", async () => {
    const { resolveExpiry } = await import("../src/lib/history");
    const created = NOW - DAY;
    const seed = resolveExpiry({ expiration_days: 3 }, created, NOW);
    expect(seed.expiresAt).toBe(created + 3 * DAY);
    expect(seed.expiresInDays).toBeCloseTo(2, 5);

    const kling = resolveExpiry({ expirationDays: 7 }, created, NOW);
    expect(kling.expiresAt).toBe(created + 7 * DAY);
    expect(kling.expiresInDays).toBeCloseTo(6, 5);
  });

  it("does not invent a deadline from expirationDays when createdAt is missing", async () => {
    const { resolveExpiry } = await import("../src/lib/history");
    expect(resolveExpiry({ expiration_days: 3 }, undefined, NOW)).toEqual({
      expiresAt: undefined,
      expiresInDays: undefined,
      expired: undefined,
    });
  });

  it("prefers explicit timestamps and remainingDays over total retention period", async () => {
    const { resolveExpiry } = await import("../src/lib/history");
    const created = NOW - 2 * DAY;
    const explicit = NOW + 5 * DAY;
    const out = resolveExpiry(
      { expirationDate: new Date(explicit).toISOString(), expirationDays: 3, remainingDays: 4 },
      created,
      NOW,
    );
    expect(out.expiresAt).toBe(explicit);
    expect(out.expiresInDays).toBe(4);
  });
});
