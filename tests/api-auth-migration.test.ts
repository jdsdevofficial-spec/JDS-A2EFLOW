import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = "a2e-flow:key";
const BASE = "a2e-flow:base";
const APPROVAL = "a2e-flow:trusted-api-origin";

afterEach(() => {
  localStorage.removeItem(KEY);
  localStorage.removeItem(BASE);
  localStorage.removeItem(APPROVAL);
  vi.resetModules();
});

describe("saved API credentials on upgrade", () => {
  it("does not activate a key saved for an unapproved custom host", async () => {
    localStorage.setItem(KEY, "sk_custom_secret");
    localStorage.setItem(BASE, "https://legacy-custom.example.test");
    localStorage.removeItem(APPROVAL);

    vi.resetModules();
    const { auth } = await import("../src/lib/api");
    expect(auth.apiKey).toBe("");
    expect(auth.baseUrl).toBe("https://legacy-custom.example.test");
    // Retain the value in local storage for the settings dialog; it must not be sent
    // until the user acknowledges the saved host.
    expect(localStorage.getItem(KEY)).toBe("sk_custom_secret");
  });

  it("clears obsolete local credit-rate overrides during upgrade", async () => {
    localStorage.setItem("a2e-flow:rates", JSON.stringify({ v2PerSec: 8 }));
    localStorage.setItem("a2e-flow:preferCard", "1");

    vi.resetModules();
    await import("../src/lib/api");
    expect(localStorage.getItem("a2e-flow:rates")).toBeNull();
    expect(localStorage.getItem("a2e-flow:preferCard")).toBeNull();
  });

  it("continues to discard keys saved against the legacy A2E default host", async () => {
    localStorage.setItem(KEY, "old_a2e_secret");
    localStorage.setItem(BASE, "https://api.a2e.ai");

    vi.resetModules();
    const { auth, DEFAULT_BASE } = await import("../src/lib/api");
    expect(auth.apiKey).toBe("");
    expect(auth.baseUrl).toBe(DEFAULT_BASE);
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
