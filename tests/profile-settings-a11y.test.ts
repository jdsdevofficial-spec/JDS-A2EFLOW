import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { JSDOM } from "jsdom";

vi.mock("next/link", () => ({ default: ({ href, children, ...props }: any) => createElement("a", { href, ...props }, children) }));
vi.mock("@/lib/supabase/client", () => ({ browserSupabaseConfigured: () => false, createClient: vi.fn() }));
const profileStore = vi.hoisted(() => ({
  baseUrl: "https://cheap.dev",
  setApi: vi.fn(() => true),
  toast: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  A2E_BASE: "https://api.a2e.ai",
  DEFAULT_BASE: "https://cheap.dev",
  acknowledgeApiHost: vi.fn(() => true),
  apiGatewayLabel: (base: string) => base === "https://cheap.dev" ? "Cheap.dev" : base === "https://api.a2e.ai" ? "A2E.ai" : "Custom API",
  isTrustedHost: () => true,
  keyStorageMode: () => null,
  parseHost: (base: string) => { try { return new URL(base).hostname; } catch { return null; } },
  readStoredKey: () => "",
  testKey: vi.fn(async () => undefined),
  wipeLocalWorkspace: vi.fn(),
}));
vi.mock("@/lib/store", () => ({
  useStore: Object.assign((selector: (state: typeof profileStore) => unknown) => selector(profileStore), { getState: () => profileStore }),
}));

let dom: JSDOM;
let root: Root | undefined;
let container: HTMLElement;

afterEach(async () => {
  if (root) await act(async () => { root!.unmount(); });
  root = undefined;
  dom?.window.close();
});

describe("profile form validation accessibility", () => {
  it("associates the empty-name error with its field", async () => {
    dom = new JSDOM("<!doctype html><html><body><div id='root'></div></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
    const g = globalThis as any;
    g.window = dom.window;
    g.document = dom.window.document;
    g.localStorage = dom.window.localStorage;
    g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
    g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
    g.IS_REACT_ACT_ENVIRONMENT = true;
    container = dom.window.document.getElementById("root")!;
    root = createRoot(container);
    const { ProfileSettingsModal } = await import("../src/components/ProfileSettingsModal");
    await act(async () => { root!.render(createElement(ProfileSettingsModal, { name: "", email: null, onClose: vi.fn(), onSaveName: vi.fn() })); });

    const apiToken = container.querySelector<HTMLInputElement>("#profile-api-token");
    expect(apiToken).not.toBeNull();
    expect(container.querySelector('select[aria-label="API host"]')).not.toBeNull();
    const input = container.querySelector<HTMLInputElement>("#profile-display-name")!;
    const form = input.closest("form")!;
    await act(async () => { form.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })); });

    expect(input.getAttribute("aria-invalid")).toBe("true");
    const error = container.querySelector<HTMLElement>("#profile-display-name-error")!;
    expect(input.getAttribute("aria-describedby")).toBe(error.id);
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.textContent).toContain("Enter a display name");

  });
});
