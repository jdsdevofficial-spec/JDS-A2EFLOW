import { describe, expect, it } from "vitest";

/**
 * Canvas module-scope smoke test.
 *
 * The canvas restores its session at module scope (App.tsx runs loadSaved()
 * before first paint), and it is loaded through `dynamic(() => import("@/App"),
 * { ssr: false })`. If ANY module in that graph throws at import time, the
 * chunk fails to load and the user gets a blank white screen where the canvas
 * should be — with no error text anywhere on the page.
 *
 * Nothing else in the suite imports @/App, so a module-scope throw would ship
 * unnoticed. Importing it here is the guard: in jsdom, localStorage and the
 * other browser APIs modules touch at import time exist, so this import must
 * resolve.
 */
describe("canvas module load", () => {
  it("imports @/App without throwing at module scope", async () => {
    const mod = await import("@/App");
    expect(mod.default).toBeTypeOf("function");
  });
});
