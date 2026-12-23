import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { apiKeySlots, createRedeemCode, hashRedeemCode, isValidRedeemBudget, normalizeRedeemCode, ownerEmailAllowed, pooledApiKey } from "../src/lib/redeem/server";

const saved = new Map<string, string | undefined>();
function setEnv(key: string, value?: string) {
  if (!saved.has(key)) saved.set(key, process.env[key]);
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
}

afterEach(() => {
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  saved.clear();
});

describe("pooled redeem-code server helpers", () => {
  it("generates codes with the advertised format and hashes them case-insensitively", () => {
    const code = createRedeemCode();
    expect(code).toMatch(/^FLOW-[23456789A-HJ-NP-Z]{4}(?:-[23456789A-HJ-NP-Z]{4}){3}$/);
    expect(normalizeRedeemCode(code.toLowerCase())).toBe(code.replace(/-/g, ""));
    expect(hashRedeemCode(code)).toBe(hashRedeemCode(code.toLowerCase()));
  });

  it("discovers only configured apiN server variables without exposing their values", () => {
    setEnv("api1", "first-secret");
    setEnv("API2", "second-secret");
    setEnv("API3", "");
    setEnv("API_KEY", "not-a-slot");
    expect(apiKeySlots()).toEqual([{ name: "api1", configured: true }, { name: "api2", configured: true }]);
    expect(pooledApiKey("api1")).toBe("first-secret");
    expect(pooledApiKey("api2")).toBe("second-secret");
    expect(pooledApiKey("api_key")).toBeNull();
  });

  it("accepts only whole-number budgets from 1 through 99,999", () => {
    for (const amount of [1, 100, 99_999]) expect(isValidRedeemBudget(amount)).toBe(true);
    for (const amount of [0, -1, 0.01, 99_999.5, 100_000, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(isValidRedeemBudget(amount)).toBe(false);
    }
  });

  it("compares owner emails case-insensitively against the private allowlist", () => {
    setEnv("OWNER_DASHBOARD_EMAILS", "owner@example.test, second@example.test");
    expect(ownerEmailAllowed("OWNER@example.test")).toBe(true);
    expect(ownerEmailAllowed("stranger@example.test")).toBe(false);
    expect(ownerEmailAllowed(null)).toBe(false);
  });
});
