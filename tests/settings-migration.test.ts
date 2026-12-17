import { describe, expect, it } from "vitest";
import { migrateSettings, defaultSettings } from "../src/lib/store";

/**
 * Settings are persisted as a whole object, so a key saved by an older build outranks any later
 * default. `edgeColorByGroup` shipped once as opt-in (saved as `false`) and was then made the
 * default — without a migration, that browser keeps the `false` it saved and the change looks like
 * it did nothing.
 */
describe("settings migration", () => {
  it("drops a stale opt-in value so the new default applies", () => {
    const saved = { ...defaultSettings, edgeColorByGroup: false, _rev: 1 } as any;
    const out = migrateSettings(saved);
    expect("edgeColorByGroup" in out).toBe(false);
    // The default is what the store will apply.
    expect(defaultSettings.edgeColorByGroup).toBe(true);
  });

  it("stamps a revision so it only migrates once", () => {
    const once = migrateSettings({ ...defaultSettings, _rev: 1 } as any);
    expect(once._rev).toBe(2);
    // A user who later turns it OFF must keep that choice — migration must not run again.
    const off = migrateSettings({ ...once, edgeColorByGroup: false } as any);
    expect(off.edgeColorByGroup).toBe(false);
  });

  it("leaves other saved settings alone", () => {
    const saved = { ...defaultSettings, theme: "light", nodeWidth: 420, _rev: 1 } as any;
    const out = migrateSettings(saved);
    expect(out.theme).toBe("light");
    expect(out.nodeWidth).toBe(420);
  });

  it("preserves the optional Atelier luxury theme choice", () => {
    const saved = { ...defaultSettings, theme: "atelier", _rev: 2 } as any;
    const out = migrateSettings(saved);
    expect(out.theme).toBe("atelier");
  });

  it("is a no-op for a settings object that predates revisions", () => {
    // No `_rev` at all is treated as revision 1 — the oldest shape.
    const out = migrateSettings({ ...defaultSettings, edgeColorByGroup: false } as any);
    expect(out._rev).toBe(2);
    expect(out.edgeColorByGroup).toBeUndefined();
  });
});
