import { afterEach, describe, expect, it, vi } from "vitest";
import {
  auth,
  clearAccountBalanceCache,
  DEFAULT_BASE,
  probeAccount,
  readAccountBalanceCache,
  saveAccountBalanceCache,
  setAuth,
  wipeLocalWorkspace,
} from "../src/lib/api";

const probe = (patch: Record<string, unknown> = {}) => ({ raw: {}, tried: [{ path: "/v1/user/remainingCoins", ok: true }], ...patch }) as any;

afterEach(() => {
  clearAccountBalanceCache();
  setAuth("", DEFAULT_BASE);
  vi.unstubAllGlobals();
});

describe("persistent Cheap.dev wallet balance", () => {
  it("stores only an actual reported wallet value and restores it for the same API host", () => {
    setAuth("sk_test", DEFAULT_BASE);
    const saved = saveAccountBalanceCache(probe({ balanceUsd: 1.23, coins: 45 }));
    expect(saved?.balanceUsd).toBe(1.23);
    expect(readAccountBalanceCache()).toMatchObject({ balanceUsd: 1.23, coins: 45, baseUrl: DEFAULT_BASE });

    // Saving the same account settings (e.g. reopening the token dialog) preserves its cache.
    setAuth("sk_test", DEFAULT_BASE);
    expect(readAccountBalanceCache()?.balanceUsd).toBe(1.23);
  });

  it("never turns a null response into a zero balance", async () => {
    setAuth("sk_test", DEFAULT_BASE);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: 0, data: { balance_usd: null, coins: null } }), { status: 200 })));
    const result = await probeAccount();
    expect(result.balanceUsd).toBeUndefined();
    expect(result.coins).toBeUndefined();
    expect(saveAccountBalanceCache(result)).toBeNull();
    expect(readAccountBalanceCache()).toBeNull();
  });

  it("invalidates the cached balance when the API token or host changes", () => {
    setAuth("sk_test", DEFAULT_BASE);
    saveAccountBalanceCache(probe({ balanceUsd: 5 }));
    setAuth("sk_new", DEFAULT_BASE);
    expect(readAccountBalanceCache()).toBeNull();

    saveAccountBalanceCache(probe({ coins: 12 }));
    setAuth("sk_new", "https://api.example.test");
    expect(readAccountBalanceCache()).toBeNull();
    expect(auth.baseUrl).toBe("https://api.example.test");
  });

  it("clears the wallet cache when local account credentials are wiped", () => {
    setAuth("sk_test", DEFAULT_BASE);
    saveAccountBalanceCache(probe({ balanceUsd: 9 }));
    wipeLocalWorkspace();
    expect(readAccountBalanceCache()).toBeNull();
    expect(auth.apiKey).toBe("");
  });
});
