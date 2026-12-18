/**
 * First-visit onboarding state.
 *
 * A browser is "new" until the guided canvas tour is completed. The tour only ever targets
 * browsers that have never finished it, and browsers that predate the tour entirely (they
 * carry the old first-visit mark but no tutorial flag) are established users — they are
 * migrated to done the first time this runs, so shipping the tour never interrupts them.
 */

/** Set (to any value) on a browser's first load, as it has always been. */
export const SEEN_KEY = "a2e-flow:seen";
/** "done" once the guided tour has been finished or skipped. */
export const TUTORIAL_KEY = "a2e-flow:tutorial";

/**
 * True while the browser still owes the user the guided tour. Safe to call before any DOM
 * exists (store initialization) and in non-browser test environments, where nobody is new.
 */
export function detectNewAccount(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    const seen = localStorage.getItem(SEEN_KEY);
    const done = localStorage.getItem(TUTORIAL_KEY);
    if (done === "done") return false;
    // Builds that predate the tour wrote seen as the literal "1"; anyone else without a
    // tutorial flag either never loaded the current build (fresh) or refreshed mid-tour.
    if (seen === "1") {
      localStorage.setItem(TUTORIAL_KEY, "done");
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Persist tour completion; the in-memory store flag is what the UI reacts to. */
export function markTutorialDone(): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(TUTORIAL_KEY, "done");
  } catch {
    /* private mode — the session flag alone still unlocks the UI */
  }
}
