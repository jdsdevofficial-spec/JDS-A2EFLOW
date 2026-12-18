import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { detectNewAccount, markTutorialDone, SEEN_KEY, TUTORIAL_KEY } from "../src/lib/onboarding";

/** Minimal Storage stand-in so the browser-only keys can be exercised under node. */
function fakeStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  } as Storage;
}

const g = globalThis as any;
let previous: unknown;

beforeEach(() => {
  previous = g.localStorage;
});
afterEach(() => {
  if (previous === undefined) delete g.localStorage;
  else g.localStorage = previous;
});

describe("new-account detection", () => {
  it("treats a browser that has never loaded the app as new", () => {
    g.localStorage = fakeStorage();
    expect(detectNewAccount()).toBe(true);
  });

  it("keeps a fresh browser new when it refreshes mid-tour (seen, but no completion flag)", () => {
    g.localStorage = fakeStorage({ [SEEN_KEY]: String(Date.now()) });
    expect(detectNewAccount()).toBe(true);
    // The tour must be able to reopen after that refresh.
    expect(g.localStorage.getItem(TUTORIAL_KEY)).toBeNull();
  });

  it("migrates browsers from builds that predate the tour to established, without showing it", () => {
    g.localStorage = fakeStorage({ [SEEN_KEY]: "1" });
    expect(detectNewAccount()).toBe(false);
    expect(g.localStorage.getItem(TUTORIAL_KEY)).toBe("done");
    // Idempotent on every later load.
    expect(detectNewAccount()).toBe(false);
  });

  it("treats a completed tour as established", () => {
    g.localStorage = fakeStorage({ [SEEN_KEY]: String(Date.now()), [TUTORIAL_KEY]: "done" });
    expect(detectNewAccount()).toBe(false);
  });

  it("markTutorialDone unlocks the UI even when storage writes are the point of the flow", () => {
    g.localStorage = fakeStorage({ [SEEN_KEY]: String(Date.now()) });
    expect(detectNewAccount()).toBe(true);
    markTutorialDone();
    expect(detectNewAccount()).toBe(false);
  });

  it("stays quiet where there is no localStorage at all", () => {
    delete g.localStorage;
    expect(detectNewAccount()).toBe(false);
  });
});
