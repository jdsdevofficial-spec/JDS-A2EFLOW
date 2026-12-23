import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

vi.mock("../src/components/AccountMenu", () => ({ AccountMenu: () => null }));

let cleanup: (() => Promise<void>) | null = null;

afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function mountTopBar() {
  const dom = new JSDOM("<div id='root'></div>", { url: "http://localhost/canvas", pretendToBeVisual: true });
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.IS_REACT_ACT_ENVIRONMENT = true;
  const { TopBar } = await import("../src/components/TopBar");
  const container = dom.window.document.getElementById("root")!;
  const root = createRoot(container);
  await act(async () => { root.render(createElement(TopBar)); });
  cleanup = async () => {
    await act(async () => { root.unmount(); });
    dom.window.close();
  };
  return { container, dom };
}

describe("responsive workflow actions", () => {
  it("keeps secondary workflow actions available in the compact actions popover", async () => {
    const { container, dom } = await mountTopBar();
    expect(container.querySelector('a[aria-label="Exit to dashboard"]')).toBeNull();
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="More workflow actions"]')!;
    await act(async () => { trigger.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
    const menu = container.querySelector('[aria-label="Additional workflow actions"]');
    expect(menu).not.toBeNull();
    expect(menu?.getAttribute("role")).toBe("dialog");
    expect(trigger.getAttribute("aria-controls")).toBe(menu?.id);
    expect(menu?.textContent).toContain("Workflow name");
    expect(menu?.textContent).toContain("Cheap.dev price catalog");
    expect(menu?.textContent).toContain("Templates");
    expect(menu?.textContent).toContain("Library");
    expect(menu?.textContent).toContain("Export workflow");
    expect(menu?.textContent).toContain("Import workflow");
    expect(menu?.textContent).toContain("Keyboard shortcuts");
    expect(menu?.querySelector('a[aria-label="Exit to dashboard"]')?.getAttribute("href")).toBe("/dashboard");
  });

  it("combines template and library access under one top-bar workflow menu", async () => {
    const { container } = await mountTopBar();
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="Templates and workflow library"]')!;
    expect(trigger).toBeTruthy();
    await act(async () => { trigger.click(); });
    const menu = container.querySelector('[role="menu"][aria-label="Templates and workflow library"]');
    expect(menu?.textContent).toContain("Browse templates");
    expect(menu?.textContent).toContain("Open workflow library");

    const templates = [...menu!.querySelectorAll("button")].find((button) => button.textContent?.includes("Browse templates"))!;
    await act(async () => { templates.click(); });
    const { useStore } = await import("../src/lib/store");
    expect(useStore.getState().modal).toBe("templates");
    expect(container.querySelector('[role="menu"][aria-label="Templates and workflow library"]')).toBeNull();

    await act(async () => { trigger.click(); });
    const library = [...container.querySelectorAll<HTMLButtonElement>('[role="menu"] button')].find((button) => button.textContent?.includes("Open workflow library"))!;
    await act(async () => { library.click(); });
    expect(useStore.getState().modal).toBe("library");
  });

  it("keeps the top bar compact until the ultra-wide 1701px layout breakpoint", async () => {
    const { container } = await mountTopBar();
    const estimate = container.querySelector<HTMLButtonElement>('.a2e-topbar-estimate')!;
    const director = container.querySelector<HTMLButtonElement>('[aria-label="Open Director Studio"]')!;
    const workflows = container.querySelector<HTMLButtonElement>('[aria-label="Templates and workflow library"]')!;
    expect(estimate.className).toContain("hidden");
    expect(estimate.className).toContain("min-[1701px]:inline-flex");
    expect(director.className).toContain("min-[1701px]:inline-flex");
    expect(workflows.parentElement?.className).toContain("min-[1701px]:block");

    const more = container.querySelector<HTMLButtonElement>('[aria-label="More workflow actions"]')!;
    await act(async () => { more.click(); });
    const menu = container.querySelector('[aria-label="Additional workflow actions"]')!;
    for (const label of ["Estimate workflow cost", "Templates", "Library", "Undo", "Redo"]) {
      const item = [...menu.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes(label));
      expect(item?.className).toContain("min-[1701px]:hidden");
    }
  });

  it("closes on Escape and returns focus to the actions trigger", async () => {
    const { container, dom } = await mountTopBar();
    const trigger = container.querySelector<HTMLButtonElement>('[aria-label="More workflow actions"]')!;
    await act(async () => { trigger.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })); });
    await act(async () => {
      dom.window.document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector('[aria-label="Additional workflow actions"]')).toBeNull();
    expect(dom.window.document.activeElement).toBe(trigger);
  });

  it("switches between the model library and detail drawer on phone-width screens", async () => {
    const { useStore } = await import("../src/lib/store");
    useStore.getState().set({ sidebar: false });
    useStore.getState().setPanel({ open: true, tab: "videos" });
    const { container, dom } = await mountTopBar();
    Object.defineProperty(dom.window, "innerWidth", { configurable: true, value: 375 });

    const library = container.querySelector<HTMLButtonElement>('[aria-label="Show model library"]')!;
    await act(async () => { library.click(); });
    expect(useStore.getState().sidebar).toBe(true);
    expect(useStore.getState().panel.open).toBe(false);

    const more = container.querySelector<HTMLButtonElement>('[aria-label="More workflow actions"]')!;
    await act(async () => { more.click(); });
    const videos = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("Generated videos"))!;
    await act(async () => { videos.click(); });
    expect(useStore.getState().sidebar).toBe(false);
    expect(useStore.getState().panel).toMatchObject({ open: true, tab: "videos" });
  });

  it("keeps the tablet detail drawer and model library from covering each other", async () => {
    const { useStore } = await import("../src/lib/store");
    useStore.getState().set({ sidebar: false });
    useStore.getState().setPanel({ open: false });
    const { container, dom } = await mountTopBar();
    Object.defineProperty(dom.window, "innerWidth", { configurable: true, value: 900 });

    const detail = container.querySelector<HTMLButtonElement>('[aria-label="Toggle side panel"]')!;
    await act(async () => { detail.click(); });
    expect(useStore.getState().sidebar).toBe(false);
    expect(useStore.getState().panel.open).toBe(true);

    const library = container.querySelector<HTMLButtonElement>('[aria-label="Show model library"]')!;
    await act(async () => { library.click(); });
    expect(useStore.getState().sidebar).toBe(true);
    expect(useStore.getState().panel.open).toBe(false);
  });

  it("closes the library when any feature opens the inspector at tablet widths", async () => {
    const { useStore } = await import("../src/lib/store");
    const { dom } = await mountTopBar();
    Object.defineProperty(dom.window, "innerWidth", { configurable: true, value: 900 });
    await act(async () => {
      useStore.getState().set({ sidebar: true });
      useStore.getState().setPanel({ open: true, tab: "inspect" });
    });
    expect(useStore.getState().sidebar).toBe(false);
    expect(useStore.getState().panel).toMatchObject({ open: true, tab: "inspect" });
  });

  it("keeps local-save confirmation available to mobile users", async () => {
    const { container } = await mountTopBar();
    const saveStatus = container.querySelector<HTMLElement>('[role="status"][aria-label*="Saved"]');
    expect(saveStatus).not.toBeNull();
    expect(saveStatus?.className).toContain("min-[1701px]:hidden");
    expect(saveStatus?.getAttribute("title")).toMatch(/Saved to this browser|Saved automatically in this browser/);
  });

  it("distinguishes configured node profiles from a missing default token", async () => {
    const { clearKeyProfiles, saveKeyProfile } = await import("../src/lib/keyProfiles");
    const { DEFAULT_BASE } = await import("../src/lib/api");
    const { useStore } = await import("../src/lib/store");
    clearKeyProfiles();
    useStore.setState({ apiKeySet: false, baseUrl: DEFAULT_BASE, runtime: {} });
    useStore.getState().setApi("", DEFAULT_BASE);
    saveKeyProfile({ id: "node-profile", name: "A2E image", baseUrl: "https://api.a2e.ai", apiKey: "sk_profile" });
    const { container } = await mountTopBar();

    const keyButton = [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.getAttribute("aria-label")?.includes("API key profile configured"))!;
    expect(keyButton).toBeTruthy();
    expect(keyButton.title).toContain("default Cheap.dev token for balance checks");
    expect(keyButton.className).not.toContain("animate-pulse");
    await act(async () => { clearKeyProfiles(); });
  });

  it("omits deleted-profile prices from the workflow estimate summary", async () => {
    const { clearKeyProfiles } = await import("../src/lib/keyProfiles");
    const { DEFAULT_BASE } = await import("../src/lib/api");
    const { useStore } = await import("../src/lib/store");
    clearKeyProfiles();
    useStore.setState({
      apiKeySet: false,
      baseUrl: DEFAULT_BASE,
      nodes: [{ id: "stale", type: "model", position: { x: 0, y: 0 }, data: { modelId: "a2e-image", apiKeyProfileId: "deleted-profile" } }] as any,
      runtime: { stale: { status: "idle", quote: 42, quoteUnit: "credits", quoteBasis: "old profile rate" } } as any,
    });
    const { container } = await mountTopBar();

    const estimate = container.querySelector<HTMLButtonElement>('button[aria-label^="Estimate workflow cost"]')!;
    expect(estimate.textContent).toContain("USD");
    expect(estimate.textContent).not.toContain("42");
    expect(estimate.textContent).not.toContain("credits");
    await act(async () => { clearKeyProfiles(); });
  });

  it("makes balance refresh failures visible and accessible", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "Token rejected" }), { status: 401 })));
    const { DEFAULT_BASE } = await import("../src/lib/api");
    const { useStore } = await import("../src/lib/store");
    useStore.getState().setApi("sk_topbar_rejected", DEFAULT_BASE);
    const { container } = await mountTopBar();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });

    const balance = container.querySelector<HTMLButtonElement>('button[aria-label^="Cheap.dev balance"]')!;
    expect(balance.getAttribute("aria-label")).toContain("Refresh failed:");
    expect(balance.querySelector("svg")?.getAttribute("class")).toContain("text-warn");
  });

  it("shows a live account balance in the top bar and persists the latest response", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ code: 0, data: { balance_usd: 2.34, coins: 71 } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { DEFAULT_BASE, readAccountBalanceCache } = await import("../src/lib/api");
    const { useStore } = await import("../src/lib/store");
    useStore.getState().setApi("sk_topbar_test", DEFAULT_BASE);
    const { container, dom } = await mountTopBar();
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 25)); });
    const balance = container.querySelector<HTMLButtonElement>('button[aria-label^="Cheap.dev balance"]')!;
    expect(balance.textContent).toContain("$2.34");
    expect(readAccountBalanceCache()).toMatchObject({ balanceUsd: 2.34, coins: 71 });

    const callsBeforeRequest = fetchMock.mock.calls.length;
    await act(async () => {
      dom.window.dispatchEvent(new dom.window.Event("api-account-balance-refresh-request"));
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBeforeRequest);
  });
});
