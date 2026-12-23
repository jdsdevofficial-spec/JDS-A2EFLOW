import { describe, expect, it, beforeAll, afterEach, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";
import { auth, setAuth, keyStorageMode, readStoredKey, DEFAULT_BASE, buildApiCurl } from "@/lib/api";
import { useStore, persistWorkflow } from "@/lib/store";
import { buildRequest } from "@/lib/engine";
import { fresh, model, withPrompt } from "./helpers";

/**
 * Credential protection (editorial review #6):
 *  - the token can live on the device (localStorage) or session-only
 *    (temporary storage — never localStorage, gone when the browser closes);
 *  - "Forget key" is visible in the key modal and in Canvas settings and
 *    clears both stores;
 *  - the token never appears in exports, persisted settings, request bodies
 *    (what the Log tab records), or the copy-as-curl preview.
 *
 * Globals (window / document) are installed before the modules load, the same
 * way the tutorial and canvas tests do it — no @testing-library here.
 */

const KEY = "sk_test_secret_must_not_leak_42";

let dom: JSDOM;
let roots: Array<{ unmount(): void }> = [];

function makeDom() {
  const d = new JSDOM("<div id='root'></div>", { url: "http://localhost/", pretendToBeVisual: true });
  const g = globalThis as any;
  g.IS_REACT_ACT_ENVIRONMENT = true;
  g.window = d.window;
  g.document = d.window.document;
  g.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  return d;
}

async function render(el: React.ReactElement) {
  const container = (globalThis as any).document.getElementById("root")!;
  const root = createRoot(container);
  roots.push(root);
  await act(async () => { root.render(el); });
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  return container as HTMLElement;
}

const q = (root: Element, sel: string) => root.querySelector(sel);
const byText = (root: Element, text: string) =>
  [...root.querySelectorAll<HTMLElement>("button, span, div, p, label, a")].find(
    (el) => el.textContent?.replace(/\s+/g, " ").trim() === text
  );

async function click(el: Element | undefined | null) {
  expect(el, `expected an element to click`).toBeTruthy();
  await act(async () => { (el as HTMLElement).click(); });
}

beforeAll(() => { dom = makeDom(); });

afterEach(async () => {
  for (const r of roots) await act(async () => r.unmount());
  roots = [];
  // Forget between tests: both stores + live auth.
  setAuth("", DEFAULT_BASE);
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("token storage", () => {
  it("persists on the device by default; temporary storage is session-only", () => {
    setAuth(KEY, DEFAULT_BASE);
    expect(auth.apiKey).toBe(KEY);
    expect(JSON.parse(localStorage.getItem("a2e-flow:api-keys-v1") || "{}")[new URL(DEFAULT_BASE).origin]).toBe(KEY);
    expect(sessionStorage.getItem("a2e-flow:api-keys-session-v1")).toBeNull();
    expect(keyStorageMode()).toBe("device");
    expect(readStoredKey()).toBe(KEY);

    // Temporary-storage option: usable now, gone when the browser session ends.
    setAuth(KEY, DEFAULT_BASE, { persist: false });
    expect(auth.apiKey).toBe(KEY);
    expect(keyStorageMode()).toBe("session");
    expect(JSON.parse(localStorage.getItem("a2e-flow:api-keys-v1") || "{}")[new URL(DEFAULT_BASE).origin]).toBeUndefined();
    expect(JSON.parse(sessionStorage.getItem("a2e-flow:api-keys-session-v1") || "{}")[new URL(DEFAULT_BASE).origin]).toBe(KEY);
    expect(readStoredKey()).toBe(KEY);

    // Forgetting clears both stores, whichever mode was active.
    setAuth("", DEFAULT_BASE);
    expect(auth.apiKey).toBe("");
    expect(keyStorageMode()).toBeNull();
    expect(JSON.parse(localStorage.getItem("a2e-flow:api-keys-v1") || "{}")[new URL(DEFAULT_BASE).origin]).toBeUndefined();
    expect(JSON.parse(sessionStorage.getItem("a2e-flow:api-keys-session-v1") || "{}")[new URL(DEFAULT_BASE).origin]).toBeUndefined();
  });
});

describe("the token never leaks into app data", () => {
  it("stays out of workflow exports, request bodies, settings, and curl previews", async () => {
    // helpers.fresh() seeds a fake key of its own — overwrite with ours after.
    fresh();
    setAuth(KEY, DEFAULT_BASE);
    const n = withPrompt(model("seedance-2.5"), "a dog");
    const S = useStore.getState();

    // Workflow export (the file download) carries nodes/edges only.
    expect(JSON.stringify(S.exportWf())).not.toContain(KEY);

    // The request body — what the Log tab records — never carries auth.
    const r = await buildRequest(n.id, true);
    expect(JSON.stringify(r.body ?? {})).not.toContain(KEY);

    // Copy-as-curl uses a shell variable, never the literal.
    const cmd = buildApiCurl(DEFAULT_BASE, "/v1/x", r.body ?? {});
    expect(cmd).toContain("$CHEAPDEV_API_KEY");
    expect(cmd).not.toContain(KEY);

    // Persisted settings (what the settings-subscriber writes) and the
    // in-memory settings object contain no credential.
    useStore.getState().setSettings({ ...useStore.getState().settings });
    expect(JSON.stringify(useStore.getState().settings)).not.toContain(KEY);
    expect(localStorage.getItem("a2e-flow:settings") ?? "").not.toContain(KEY);

    // And the persisted workflow store.
    persistWorkflow();
    expect(localStorage.getItem("a2e-flow:workflow") ?? "").not.toContain(KEY);
  });
});

describe("visible controls", () => {
  it("the key modal offers temporary storage and saves it session-only", async () => {
    // Seed a device-stored key: the modal opens with it prefilled and
    // Remember-on-device checked (React's controlled text input does not
    // take programmatic typing in this harness — the save path is what
    // matters here).
    setAuth(KEY, DEFAULT_BASE);
    const { ApiKeyModal } = await import("@/components/Overlays");
    const root = await render(createElement(ApiKeyModal));

    const box = q(root, "input[placeholder='Paste your API token']") as HTMLInputElement;
    expect(box).toBeTruthy();
    expect(box.value).toBe(KEY);

    // Remember-on-device defaults to ON; unchecking = temporary storage.
    const remember = q(root, "input[type='checkbox']") as HTMLInputElement;
    expect(remember).toBeTruthy();
    expect(remember.checked).toBe(true);
    await click(remember);
    await click(byText(root, "Save"));

    expect(auth.apiKey).toBe(KEY);
    expect(keyStorageMode()).toBe("session");
    expect(JSON.parse(localStorage.getItem("a2e-flow:api-keys-v1") || "{}")[new URL(DEFAULT_BASE).origin]).toBeUndefined();
    expect(JSON.parse(sessionStorage.getItem("a2e-flow:api-keys-session-v1") || "{}")[new URL(DEFAULT_BASE).origin]).toBe(KEY);
  });

  it("the key modal shows a Forget key that clears both stores", async () => {
    setAuth(KEY, DEFAULT_BASE);
    const { ApiKeyModal } = await import("@/components/Overlays");
    const root = await render(createElement(ApiKeyModal));

    const forget = byText(root, "Forget key");
    expect(forget).toBeTruthy();
    await click(forget);

    expect(auth.apiKey).toBe("");
    expect(keyStorageMode()).toBeNull();
    expect(JSON.parse(localStorage.getItem("a2e-flow:api-keys-v1") || "{}")[new URL(DEFAULT_BASE).origin]).toBeUndefined();
    expect(JSON.parse(sessionStorage.getItem("a2e-flow:api-keys-session-v1") || "{}")[new URL(DEFAULT_BASE).origin]).toBeUndefined();
  });

  it("Canvas settings shows where the token is stored, with Forget key", async () => {
    // Through the store's setApi — the path the UI uses — so apiKeySet flips
    // and the row renders reactively.
    useStore.getState().setApi(KEY, DEFAULT_BASE, false);
    const { AccountNotes } = await import("@/components/RightPanel");
    const root = await render(createElement(AccountNotes));

    expect(byText(root, "API token · this session only")).toBeTruthy();
    await click(byText(root, "Forget key"));
    expect(auth.apiKey).toBe("");
    expect(keyStorageMode()).toBeNull();
  });
});
