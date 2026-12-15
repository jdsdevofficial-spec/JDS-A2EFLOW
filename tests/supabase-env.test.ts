import { describe, expect, it, beforeEach, afterEach } from "vitest";

/**
 * Supabase key-name resolution.
 *
 * Supabase is mid-migration: new projects get `sb_publishable_…` / `sb_secret_…`
 * and have NO anon or service_role keys at all, while older projects have only
 * the legacy names. Getting this wrong is silent — the app just reports itself
 * unconfigured forever — so both generations are pinned here.
 */

// Every name env.ts reads. If a fallback is added there and not listed here,
// it leaks between tests and produces exactly the kind of phantom failure this
// list exists to prevent.
const KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SECRET_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = {};
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

/** Fresh import each time, since the module reads env at call time anyway. */
async function env() {
  return import("../src/lib/supabase/env");
}

describe("supabase env resolution", () => {
  it("resolves the NEW key system (what Supabase shows by default now)", async () => {
    process.env.SUPABASE_URL = "https://new.supabase.co";
    process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_abc";
    process.env.SUPABASE_SECRET_KEY = "sb_secret_xyz";

    const m = await env();
    expect(m.supabaseUrl()).toBe("https://new.supabase.co");
    expect(m.supabasePublishableKey()).toBe("sb_publishable_abc");
    expect(m.supabaseSecretKey()).toBe("sb_secret_xyz");
    expect(m.supabaseConfigured()).toBe(true);
    expect(m.keyGeneration()).toBe("new");
  });

  it("resolves the LEGACY key system (older projects)", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://old.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiJ9.legacy";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiJ9.service";

    const m = await env();
    expect(m.supabaseUrl()).toBe("https://old.supabase.co");
    expect(m.supabasePublishableKey()).toBe("eyJhbGciOiJIUzI1NiJ9.legacy");
    expect(m.supabaseSecretKey()).toBe("eyJhbGciOiJIUzI1NiJ9.service");
    expect(m.supabaseConfigured()).toBe(true);
    expect(m.keyGeneration()).toBe("legacy");
  });

  it("prefers the NEXT_PUBLIC_ url over the unprefixed one", async () => {
    // NEXT_PUBLIC_ wins because it is the only spelling Next.js inlines into
    // the browser bundle. Preferring the unprefixed name would leave the
    // browser pointed at a different project from the server.
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://browser.supabase.co";
    process.env.SUPABASE_URL = "https://server-only.supabase.co";

    const m = await env();
    expect(m.supabaseUrl()).toBe("https://browser.supabase.co");
  });

  it("falls back to the unprefixed publishable key Supabase actually shows", async () => {
    // SU PABASE_PUBLISHABLE_KEY is the name in the dashboard; without this
    // fallback a server-side call reports unconfigured despite being set.
    process.env.SUPABASE_URL = "https://new.supabase.co";
    process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_plain";

    const m = await env();
    expect(m.supabasePublishableKey()).toBe("sb_publishable_plain");
    expect(m.supabaseConfigured()).toBe(true);
  });

  it("prefers the new key over the legacy anon key", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "eyJlegacy";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_new";

    const m = await env();
    expect(m.supabasePublishableKey()).toBe("sb_publishable_new");
  });

  it("reports unconfigured when nothing is set", async () => {
    for (const k of KEYS) delete process.env[k];
    const m = await env();
    expect(m.supabaseConfigured()).toBe(false);
    expect(m.keyGeneration()).toBe("none");
  });

  it("is not configured with a URL but no key", async () => {
    process.env.SUPABASE_URL = "https://new.supabase.co";
    const m = await env();
    expect(m.supabaseConfigured()).toBe(false);
  });

  it("classifies an sb_ key as the new generation", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_x";
    const m = await env();
    expect(m.keyGeneration()).toBe("new");
  });
});
