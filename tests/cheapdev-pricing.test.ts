import { afterEach, describe, expect, it, vi } from "vitest";
import { featurePricing } from "../src/lib/api";

afterEach(() => {
  localStorage.removeItem("a2e-flow:prices");
  vi.unstubAllGlobals();
});

describe("Cheap.dev public USD price catalog", () => {
  it("keeps only the live USD amount and billing unit, ignoring obsolete credit fields", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      code: 0,
      data: {
        prices: {
          a2e_v3_2k: { usd: 0.12, credits: 25, unit: "per_image" },
          seedance_per_second: { usd: "0.08", coins: 4, unit: "per_second" },
          kling_multiplier: { usd: 0.05, multiplier: 1.5, unit: "multiplier" },
        },
      },
    }), { status: 200, headers: { "cache-control": "max-age=60" } }));
    vi.stubGlobal("fetch", fetchMock);

    const table = await featurePricing(true);

    expect(fetchMock).toHaveBeenCalledWith("https://cheap.dev/dev/pricing", expect.objectContaining({
      headers: { Accept: "application/json" },
    }));
    expect(table.usdPrices).toEqual({ a2e_v3_2k: 0.12, seedance_per_second: 0.08 });
    expect(table.units).toEqual({ a2e_v3_2k: "per_image", seedance_per_second: "per_second", kling_multiplier: "multiplier" });
    expect("prices" in table).toBe(false);
  });

  it("ignores bare numeric entries without an explicit USD field or unit", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      code: 0,
      data: { prices: { image_2k: { usd: 0.12, unit: "per_image" }, video: 0.4 } },
    }), { status: 200 })));

    const table = await featurePricing(true);
    expect(table.usdPrices).toEqual({ image_2k: 0.12 });
    expect(table.units).toEqual({ image_2k: "per_image" });
  });
});
