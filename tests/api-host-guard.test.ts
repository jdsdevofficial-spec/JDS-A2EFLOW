import { afterEach, describe, expect, it, vi } from "vitest";
import { a2e, A2E_BASE, acknowledgeApiHost, apiGateway, apiGatewayLabel, auth, buildApiCurl, DEFAULT_BASE, isApiHostAllowed, isTrustedHost, parseHost, readStoredKey, resolveApiUrl, setAuth, TRUSTED_HOSTS } from "../src/lib/api";

const APPROVAL_KEY = "a2e-flow:trusted-api-origin";
afterEach(() => {
  localStorage.removeItem(APPROVAL_KEY);
  setAuth("", DEFAULT_BASE);
  setAuth("", A2E_BASE);
  vi.unstubAllGlobals();
});

/**
 * The API key is sent to whatever base URL the user typed. The guard that
 * decides "is this host safe" must check the *parsed hostname*, never a
 * substring — "cheap.dev.evil.com" contains "cheap.dev" and must still be
 * untrusted. These pins hold that line.
 */

describe("parseHost", () => {
  it("extracts the hostname of a valid absolute URL", () => {
    expect(parseHost("https://cheap.dev")).toBe("cheap.dev");
    expect(parseHost("https://cheap.dev/api/v1")).toBe("cheap.dev");
    expect(parseHost("http://localhost:8787")).toBe("localhost");
  });

  it("returns null for anything that is not a valid absolute URL", () => {
    expect(parseHost("")).toBeNull();
    expect(parseHost("not a url")).toBeNull();
    expect(parseHost("//evil.com")).toBeNull(); // protocol-relative: no base, no trust
    expect(parseHost("cheap.dev")).toBeNull(); // scheme-less hostname is not a URL
  });
});

describe("resolveApiUrl", () => {
  it("routes compatible provider paths through Cheap.dev's /api gateway", () => {
    expect(resolveApiUrl("https://cheap.dev", "/v1/user/remainingCoins")).toBe("https://cheap.dev/api/v1/user/remainingCoins");
    expect(resolveApiUrl("https://cheap.dev", "/api/v1/generation/quote")).toBe("https://cheap.dev/api/v1/generation/quote");
  });

  it("leaves custom and official A2E API paths unchanged", () => {
    expect(resolveApiUrl("https://api.example.test", "/v1/tasks")).toBe("https://api.example.test/v1/tasks");
    expect(resolveApiUrl(A2E_BASE, "/v1/user/remainingCoins")).toBe("https://api.a2e.ai/v1/user/remainingCoins");
  });
});

describe("official A2E API compatibility", () => {
  it("identifies the A2E gateway and keeps its credential separate from Cheap.dev", () => {
    expect(apiGateway(A2E_BASE)).toBe("a2e");
    expect(apiGatewayLabel(A2E_BASE)).toBe("A2E.ai");
    setAuth("a2e_secret", A2E_BASE);
    expect(readStoredKey(A2E_BASE)).toBe("a2e_secret");
    setAuth("cheap_secret", DEFAULT_BASE);
    expect(readStoredKey(A2E_BASE)).toBe("a2e_secret");
    expect(readStoredKey(DEFAULT_BASE)).toBe("cheap_secret");
  });

  it("sends the A2E key only to the A2E API without Cheap.dev's /api prefix", async () => {
    setAuth("a2e_secret", A2E_BASE);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await a2e("/v1/user/remainingCoins");
    expect(fetchMock).toHaveBeenCalledWith("https://api.a2e.ai/v1/user/remainingCoins", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer a2e_secret" }),
    }));
  });

  it("sends a per-node credential without changing the global default key", async () => {
    setAuth("global_secret", DEFAULT_BASE);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await a2e("/v1/user/remainingCoins", { credential: { apiKey: "node_secret", baseUrl: A2E_BASE } });
    expect(fetchMock).toHaveBeenCalledWith("https://api.a2e.ai/v1/user/remainingCoins", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer node_secret" }),
    }));
    expect(auth.apiKey).toBe("global_secret");
    expect(auth.baseUrl).toBe(DEFAULT_BASE);
  });

  it("uses an A2E-specific key variable in copied cURL examples", () => {
    expect(buildApiCurl(A2E_BASE, "/v1/userText2Image/start", { prompt: "hello" })).toContain("Bearer $A2E_API_KEY");
  });
});

describe("API host acknowledgement", () => {
  it("requires approval for a custom host and scopes it to that origin", () => {
    expect(isApiHostAllowed("https://custom.example.test/api")).toBe(false);
    expect(acknowledgeApiHost("https://custom.example.test/api")).toBe(true);
    expect(isApiHostAllowed("https://custom.example.test/v2")).toBe(true);
    expect(isApiHostAllowed("https://other.example.test")).toBe(false);
    expect(isApiHostAllowed("http://custom.example.test")).toBe(false);
  });

  it("blocks a request before fetch until the custom host was acknowledged", async () => {
    setAuth("sk_private_test", "https://custom.example.test");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ code: 0, data: {} }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(a2e("/v1/private")).rejects.toThrow(/not been approved/i);
    expect(fetchMock).not.toHaveBeenCalled();

    acknowledgeApiHost("https://custom.example.test");
    await a2e("/v1/private");
    expect(fetchMock).toHaveBeenCalledWith("https://custom.example.test/v1/private", expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer sk_private_test" }),
    }));
  });
});

describe("Cheap.dev business errors", () => {
  it("treats HTTP 200 with business code 10000 as insufficient balance, not success", async () => {
    setAuth("sk_test", DEFAULT_BASE);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ code: 10000, msg: "Insufficient balance" }), { status: 200 })));
    await expect(a2e("/v1/userText2Image/start", { body: { prompt: "test" } })).rejects.toThrow(/balance is too low/i);
  });
});

describe("buildApiCurl", () => {
  it("uses the Cheap.dev gateway path and a clearly named environment variable", () => {
    const command = buildApiCurl(DEFAULT_BASE, "/v1/userText2Image/start", { prompt: "hello" });
    expect(command).toContain("https://cheap.dev/api/v1/userText2Image/start");
    expect(command).toContain("Bearer $CHEAPDEV_API_KEY");
  });

  it("shell-quotes apostrophes in JSON instead of producing a broken command", () => {
    const command = buildApiCurl(DEFAULT_BASE, "/v1/test", { prompt: "it's okay" });
    expect(command).toContain("'\\''");
  });

  it("rejects unsafe environment-variable names", () => {
    expect(() => buildApiCurl(DEFAULT_BASE, "/v1/test", {}, "KEY;echo bad")).toThrow(/environment-variable/i);
  });
});

describe("isTrustedHost", () => {
  it("trusts Cheap.dev's official API and local dev", () => {
    for (const h of TRUSTED_HOSTS) expect(isTrustedHost(`https://${h}`)).toBe(true);
    expect(isTrustedHost("https://api.a2e.ai")).toBe(true);
    expect(isTrustedHost("http://api.a2e.ai")).toBe(false);
    expect(isTrustedHost("http://cheap.dev")).toBe(false);
  });

  it("does not trust other hosts", () => {
    expect(isTrustedHost("https://evil.example.com")).toBe(false);
    expect(isTrustedHost("https://api.a2e.ai.evil.com")).toBe(false); // look-alike, not the official A2E API
  });

  it("cannot be spoofed by a look-alike hostname", () => {
    expect(isTrustedHost("https://cheap.dev.evil.com")).toBe(false);
    expect(isTrustedHost("https://evil.com/api.a2e.ai")).toBe(false);
  });

  it("treats a garbage URL as untrusted", () => {
    expect(isTrustedHost("")).toBe(false);
    expect(isTrustedHost("somewhere")).toBe(false);
  });
});
