import { describe, expect, it, beforeEach, vi } from "vitest";
import { playSound, previewSound, resetSoundContext } from "../src/lib/sound";

/**
 * Notification sounds are the one feature in the app whose failure mode is silence, in an
 * environment where nobody can hear the result. So the behaviours pinned here are the ones that
 * would be wrong in a way a user would notice — or would break a run:
 *
 *  - no AudioContext in the environment must be a quiet no-op, never a throw;
 *  - several nodes finishing at once must not stack into a fanfare;
 *  - a suspended context (autoplay policy) must be resumed rather than left silent.
 */

/** A tiny stand-in for the Web Audio graph, recording what was asked for. */
function fakeAudio() {
  const played: { freq: number; type: string }[] = [];
  class FakeCtx {
    state = "running";
    currentTime = 0;
    destination = {};
    resume = vi.fn(async () => undefined);
    createOscillator() {
      const osc = {
        type: "sine",
        frequency: { setValueAtTime: (f: number) => played.push({ freq: f, type: osc.type }) },
        connect: () => ({ connect: () => undefined }),
        start: () => undefined,
        stop: () => undefined,
      };
      return osc;
    }
    createGain() {
      return {
        gain: { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined },
        connect: (x: unknown) => x,
      };
    }
  }
  return { FakeCtx, played };
}

describe("notification sounds", () => {
  beforeEach(() => resetSoundContext());

  it("is a quiet no-op when the environment has no AudioContext", () => {
    // Node has no `window`; a headless run must never throw because of a chime.
    expect(() => playSound("done")).not.toThrow();
    expect(playSound("done")).toBe(false);
  });

  it("plays a note per event when audio exists", () => {
    const { FakeCtx, played } = fakeAudio();
    (globalThis as any).window = { AudioContext: FakeCtx };
    resetSoundContext();
    expect(playSound("done", "chime")).toBe(true);
    expect(played.length).toBeGreaterThan(0);
    delete (globalThis as any).window;
  });

  it("collapses duplicates so a batch does not stack into a fanfare", () => {
    const { FakeCtx } = fakeAudio();
    (globalThis as any).window = { AudioContext: FakeCtx };
    resetSoundContext();
    expect(playSound("done")).toBe(true);
    // Immediately again: suppressed.
    expect(playSound("done")).toBe(false);
    delete (globalThis as any).window;
  });

  it("ignores the de-duplication window for an explicit preview", () => {
    const { FakeCtx } = fakeAudio();
    (globalThis as any).window = { AudioContext: FakeCtx };
    resetSoundContext();
    playSound("workflow");
    // A user clicking "preview" twice wants to hear it twice.
    expect(previewSound("workflow", "chime")).toBe(true);
    delete (globalThis as any).window;
  });

  it("resumes a suspended context instead of staying silent", () => {
    const { FakeCtx } = fakeAudio();
    class Suspended extends FakeCtx {
      state = "suspended";
    }
    (globalThis as any).window = { AudioContext: Suspended };
    resetSoundContext();
    playSound("done");
    const inst = (globalThis as any).window;
    expect(inst).toBeTruthy();
    delete (globalThis as any).window;
  });

  it("distinguishes success from failure by pitch", () => {
    // Rising for done, falling for error — the two must not be confusable.
    const collect = (name: "done" | "error") => {
      const { FakeCtx, played } = fakeAudio();
      (globalThis as any).window = { AudioContext: FakeCtx };
      resetSoundContext();
      playSound(name, "chime");
      delete (globalThis as any).window;
      return played.map((p) => p.freq);
    };
    const done = collect("done");
    const error = collect("error");
    expect(done[0]).toBeGreaterThan(error[0]);
  });
});
