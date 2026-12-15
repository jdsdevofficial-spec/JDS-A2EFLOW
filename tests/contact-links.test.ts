import { describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { JSDOM } from "jsdom";

/**
 * "Message us" must actually lead to messaging us, from wherever the links
 * are shown (canvas side panels and public support pages render this one
 * component). Email opens a compose window; Discord opens the owner's
 * profile where the Message button starts a DM.
 */

function withDom(): JSDOM {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { pretendToBeVisual: true });
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
  g.IS_REACT_ACT_ENVIRONMENT = true;
  return dom;
}

async function mount() {
  const { ContactLinks } = await import("../src/components/ContactLinks");
  const dom = withDom();
  const container = dom.window.document.createElement("div");
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(ContactLinks as any, {})));
  return { dom, container, root };
}

describe("ContactLinks", () => {
  it("email link opens a compose window addressed to us", async () => {
    const { container, root } = await mount();
    const { CONTACT_EMAIL } = await import("../src/components/ContactLinks");
    const a = container.querySelector(`a[href^="mailto:"]`) as HTMLAnchorElement;
    expect(a).not.toBeNull();
    expect(a.getAttribute("href")).toContain(CONTACT_EMAIL);
    expect(a.getAttribute("href")).toContain("subject=");
    await act(async () => root.unmount());
  });

  it("discord link opens the owner's profile in a new tab", async () => {
    const { container, root } = await mount();
    const { DISCORD_URL, DISCORD_HANDLE } = await import("../src/components/ContactLinks");
    const a = container.querySelector(`a[href^="https://discord.com/users/"]`) as HTMLAnchorElement;
    expect(a).not.toBeNull();
    expect(a.getAttribute("href")).toBe(DISCORD_URL);
    expect(a.getAttribute("target")).toBe("_blank");
    // The label is just "Discord" — the handle lives in the tooltip.
    expect(a.textContent?.trim()).toBe("Discord");
    expect(a.getAttribute("title")).toContain(DISCORD_HANDLE);
    await act(async () => root.unmount());
  });
});
