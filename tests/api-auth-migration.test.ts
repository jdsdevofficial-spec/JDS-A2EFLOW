import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = "a2e-flow:key";
const BASE = "a2e-flow:base";
const APPROVAL = "a2e-flow:trusted-api-origin";

afterEach(() => {
  localStorage.removeItem(KEY);
  localStorage.removeItem(BASE);
  localStorage.removeItem(APPROVAL);
  localStorage.removeItem("a2e-flow:api-keys-v1");
  sessionStorage.removeItem("a2e-flow:api-keys-session-v1");
  sessionStorage.removeItem("a2e-flow:key-session");
  vi.resetModules();
});

describe("saved API credentials on upgrade", () => {
  it("does not activate a key saved for an unapproved custom host", async () => {
    localStorage.setItem(KEY, "sk_custom_secret");
    localStorage.setItem(BASE, "https://legacy-custom.example.test");
    localStorage.removeItem(APPROVAL);

    vi.resetModules();
    const { auth, readStoredKey } = await import("../src/lib/api");
    expect(auth.apiKey).toBe("");
    expect(auth.baseUrl).toBe("https://legacy-custom.example.test");
    // Retain the origin-scoped value for the settings dialog, but never activate
    // or send it until the user acknowledges the saved host.
    expect(readStoredKey(auth.baseUrl)).toBe("sk_custom_secret");
  });

  it("clears obsolete local credit-rate overrides during upgrade", async () => {
    localStorage.setItem("a2e-flow:rates", JSON.stringify({ v2PerSec: 8 }));
    localStorage.setItem("a2e-flow:preferCard", "1");

    vi.resetModules();
    await import("../src/lib/api");
    expect(localStorage.getItem("a2e-flow:rates")).toBeNull();
    expect(localStorage.getItem("a2e-flow:preferCard")).toBeNull();
  });

  it("preserves a token saved for the official A2E API instead of migrating it to Cheap.dev", async () => {
    localStorage.setItem(KEY, "old_a2e_secret");
    localStorage.setItem(BASE, "https://api.a2e.ai");

    vi.resetModules();
    const { auth, A2E_BASE, readStoredKey } = await import("../src/lib/api");
    expect(auth.apiKey).toBe("old_a2e_secret");
    expect(auth.baseUrl).toBe(A2E_BASE);
    expect(readStoredKey(A2E_BASE)).toBe("old_a2e_secret");
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("restores older no-base credentials to the former A2E API default", async () => {
    localStorage.setItem(KEY, "old_a2e_secret");

    vi.resetModules();
    const { auth, A2E_BASE } = await import("../src/lib/api");
    expect(auth.apiKey).toBe("old_a2e_secret");
    expect(auth.baseUrl).toBe(A2E_BASE);
  });

  it("keeps Cheap.dev and A2E credentials separately across reloads", async () => {
    vi.resetModules();
    const api = await import("../src/lib/api");
    api.setAuth("cheap_secret", api.DEFAULT_BASE);
    api.setAuth("a2e_secret", api.A2E_BASE);

    vi.resetModules();
    const reloaded = await import("../src/lib/api");
    expect(reloaded.auth.baseUrl).toBe(reloaded.A2E_BASE);
    expect(reloaded.auth.apiKey).toBe("a2e_secret");
    expect(reloaded.readStoredKey(reloaded.DEFAULT_BASE)).toBe("cheap_secret");
    expect(reloaded.readStoredKey(reloaded.A2E_BASE)).toBe("a2e_secret");
  });
});
