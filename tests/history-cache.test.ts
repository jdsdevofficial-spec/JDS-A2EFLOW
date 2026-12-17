import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HistorySync } from "../src/lib/history";

const mockAuth = { baseUrl: "https://cheap.dev/api", apiKey: "sk_test_alpha" };
const syncHistoryMock = vi.fn<() => Promise<HistorySync>>();

vi.mock("../src/lib/api", () => ({
  auth: mockAuth,
}));

vi.mock("../src/lib/history", () => ({
  syncHistory: () => syncHistoryMock(),
}));

const sampleHistory = (id: string, fetchedAt = Date.now()): HistorySync => ({
  fetchedAt,
  perFamily: [{ family: "/v1/userGrokImage", model: "Grok Image", count: 1, via: "list" }],
  items: [
    {
      id,
      family: "/v1/userGrokImage",
      model: "Grok Imagine",
      kind: "image",
      url: `https://cdn.test/${id}.png`,
      createdAt: fetchedAt,
    },
  ],
});

function installStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  return storage;
}

describe("historyCache", () => {
  beforeEach(() => {
    vi.resetModules();
    syncHistoryMock.mockReset();
    mockAuth.baseUrl = "https://cheap.dev/api";
    mockAuth.apiKey = "sk_test_alpha";
    installStorage();
  });

  it("persists scanned history without storing the raw API token and hydrates immediately", async () => {
    const mod = await import("../src/lib/historyCache");
    syncHistoryMock.mockResolvedValueOnce(sampleHistory("a1"));

    const res = await mod.refreshHistory({ force: true });
    expect(res?.items[0].id).toBe("a1");

    const raw = localStorage.getItem(mod.HISTORY_CACHE_KEY) ?? "";
    expect(raw).toContain("a1.png");
    expect(raw).not.toContain("sk_test_alpha");

    // Simulate a full page reload by importing a fresh module instance against the same localStorage.
    vi.resetModules();
    const reloaded = await import("../src/lib/historyCache");
    expect(reloaded.getHistoryCache().hist?.items[0].id).toBe("a1");

    // Fresh cache skips the network completely.
    syncHistoryMock.mockClear();
    const cached = await reloaded.refreshHistory({ force: false });
    expect(cached?.items[0].id).toBe("a1");
    expect(syncHistoryMock).not.toHaveBeenCalled();
  });

  it("isolates cached history when the API key or base URL changes", async () => {
    const mod = await import("../src/lib/historyCache");
    syncHistoryMock.mockResolvedValueOnce(sampleHistory("alpha"));
    await mod.refreshHistory({ force: true });
    expect(mod.getHistoryCache().hist?.items[0].id).toBe("alpha");

    mockAuth.apiKey = "sk_test_beta";
    expect(mod.getHistoryCache().hist).toBeNull();

    mockAuth.apiKey = "sk_test_alpha";
    mockAuth.baseUrl = "https://other.example/api";
    expect(mod.getHistoryCache().hist).toBeNull();
  });

  it("deduplicates overlapping scans into a single request", async () => {
    const mod = await import("../src/lib/historyCache");
    let resolve!: (h: HistorySync) => void;
    syncHistoryMock.mockImplementationOnce(() => new Promise((r) => { resolve = r; }));

    const p1 = mod.refreshHistory({ force: true });
    const p2 = mod.refreshHistory({ force: true });
    expect(syncHistoryMock).toHaveBeenCalledTimes(1);

    resolve(sampleHistory("shared"));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1?.items[0].id).toBe("shared");
    expect(r2?.items[0].id).toBe("shared");
  });

  it("keeps previous rows visible on stale refresh and when a refresh fails", async () => {
    const mod = await import("../src/lib/historyCache");
    const staleAt = Date.now() - mod.HISTORY_FRESH_MS - 5_000;
    syncHistoryMock.mockResolvedValueOnce(sampleHistory("keep", staleAt));
    await mod.refreshHistory({ force: true });

    let reject!: (e: Error) => void;
    syncHistoryMock.mockImplementationOnce(() => new Promise((_r, rej) => { reject = rej; }));
    const pending = mod.refreshHistory({ force: false });

    // Existing rows remain available while the background refresh runs.
    expect(mod.getHistoryCache().syncing).toBe(true);
    expect(mod.getHistoryCache().hist?.items[0].id).toBe("keep");

    reject(new Error("rate limited"));
    await pending;

    expect(mod.getHistoryCache().syncing).toBe(false);
    expect(mod.getHistoryCache().hist?.items[0].id).toBe("keep");
    expect(mod.getHistoryCache().error).toBe("rate limited");
  });

  it("persists hidden row keys and clears storage on restore", async () => {
    const mod = await import("../src/lib/historyCache");
    mod.writeHiddenDownloads({ "node:0": true, "node:1": false });
    expect(mod.readHiddenDownloads()).toEqual({ "node:0": true });

    mod.writeHiddenDownloads({});
    expect(localStorage.getItem(mod.DOWNLOADS_HIDDEN_KEY)).toBeNull();
    expect(mod.readHiddenDownloads()).toEqual({});
  });
});
