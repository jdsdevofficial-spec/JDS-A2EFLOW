// The app runs in a browser; these tests run in Node. Provide the two browser globals the
// store touches on load (saved workflows, api key) and a fetch that always fails — no test
// may reach the network, so a missing mock is a loud error rather than a slow one.
//
// NOTE: if jsdom render tests (limit-warning-renders) fail with empty renders or 5s
// timeouts while the rest of the suite is green, it is a parallel-worker race, not your
// change — run `npx vitest run --minWorkers=1 --maxWorkers=1` to confirm.

/**
 * A browser quota, simulated. Real localStorage throws QuotaExceededError on write (and is
 * per-origin, so switching between `localhost`, `127.0.0.1` and a preview host means a
 * different store entirely — the cause of reported "refresh loses my work").
 */
const mem = new Map<string, string>();
let quota = Infinity;
export const setQuota = (bytes: number) => { quota = bytes; };
(globalThis as any).__setQuota = setQuota;
(globalThis as any).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    const size = [...mem].reduce((a, [kk, vv]) => a + kk.length + vv.length, 0) - (mem.get(k)?.length ?? 0) + k.length + String(v).length;
    if (size > quota) {
      const e = new Error("QuotaExceededError");
      e.name = "QuotaExceededError";
      throw e;
    }
    mem.set(k, String(v));
  },
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() { return mem.size; },
};

/**
 * Session storage, same simulation. The token's temporary-storage option
 * (credential protection) reads and writes this instead of localStorage.
 */
const sessionMem = new Map<string, string>();
(globalThis as any).sessionStorage = {
  getItem: (k: string) => sessionMem.get(k) ?? null,
  setItem: (k: string, v: string) => void sessionMem.set(k, String(v)),
  removeItem: (k: string) => void sessionMem.delete(k),
  clear: () => sessionMem.clear(),
  key: (i: number) => [...sessionMem.keys()][i] ?? null,
  get length() { return sessionMem.size; },
};

/** No test may reach the network — a missing mock should be a loud error, not a slow test. */
(globalThis as any).fetch = async (url: any) => {
  throw new Error(`network disabled in tests: ${url}`);
};

/**
 * Just enough of the DOM for the store's lifecycle hooks: the app writes the workflow on
 * `pagehide` and on a hidden tab, and those handlers must be exercised, not assumed.
 */
class MiniTarget extends EventTarget {}
const win: any = new MiniTarget();
const doc: any = new MiniTarget();
doc.visibilityState = "visible";
(globalThis as any).window = win;
(globalThis as any).document = doc;
