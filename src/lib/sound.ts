/**
 * Notification sounds.
 *
 * Synthesised with the Web Audio API rather than shipped as audio files. Three reasons, and the
 * third is the one that matters:
 *
 *  1. A file would add to the single-file build; this adds nothing to the artefact.
 *  2. It cannot 404 or be blocked the way a media file can.
 *  3. The deliverable is sold and self-hosted — a generated tone has no licence question attached.
 *
 * Browsers refuse to start an AudioContext until the page has been interacted with, so it is created
 * lazily on the first play. That is fine here: a run only finishes after the user has clicked.
 *
 * Everything is best-effort. A browser that blocks audio, or a headless environment with no
 * AudioContext at all, must never break a run — every entry point swallows its errors.
 */

export type SoundName = "done" | "error" | "workflow";

export interface SoundSettings {
  /** Master switch for notification sounds. */
  sound: boolean;
  /** "Subtle" is one quiet note, no chime. */
  soundStyle: "subtle" | "chime";
  /** Also play when a single node finishes, not just a whole workflow. */
  soundOnNode: boolean;
}

type Ctx = AudioContext & { _a2eLastPlay?: number };

let ctx: Ctx | null = null;

/** Lazily created, so no AudioContext exists until something is actually played. */
function getCtx(): Ctx | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) {
    try {
      ctx = new Ctor() as Ctx;
    } catch {
      return null; // audio blocked by policy; the app carries on silently
    }
  }
  // A context created before a gesture starts "suspended"; resume() is a no-op when running.
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

/** A single soft note. `at` is an offset in seconds from now, so notes can form a short phrase. */
function note(c: Ctx, freq: number, at: number, dur: number, gain: number, type: OscillatorType) {
  const t0 = c.currentTime + at;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  // A quick attack and an exponential tail reads as a "notification" rather than a beep.
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/**
 * Play a notification. `done` rises (finished), `error` falls (something failed), `workflow` is the
 * longer phrase for a whole run completing.
 *
 * Returns true if a sound was started, false if it was skipped — callers ignore the result, but it
 * makes the behaviour testable without an audio stack.
 */
export function playSound(name: SoundName, style: SoundSettings["soundStyle"] = "chime"): boolean {
  const c = getCtx();
  if (!c) return false;
  try {
    // Collapse duplicates: several nodes finishing at once must not stack into a fanfare.
    const now = Date.now();
    if (c._a2eLastPlay && now - c._a2eLastPlay < 250) return false;
    c._a2eLastPlay = now;

    const subtle = style === "subtle";
    const type: OscillatorType = "sine";

    if (name === "done") {
      // A fifth: two notes, quiet, resolved.
      note(c, 660, 0, subtle ? 0.16 : 0.22, subtle ? 0.05 : 0.09, type);
      if (!subtle) note(c, 990, 0.11, 0.26, 0.07, type);
    } else if (name === "error") {
      // A falling minor third — clearly not a success, not alarming either.
      note(c, 420, 0, 0.22, 0.07, type);
      note(c, 330, 0.13, 0.3, 0.06, type);
    } else {
      // Workflow complete: a small ascending triad.
      const gain = subtle ? 0.05 : 0.085;
      note(c, 523.25, 0, 0.2, gain, type);
      note(c, 659.25, 0.1, 0.2, gain, type);
      note(c, 783.99, 0.2, 0.34, gain, type);
      if (!subtle) note(c, 1046.5, 0.3, 0.4, gain * 0.7, type);
    }
    return true;
  } catch {
    return false;
  }
}

/** Play a short preview — used by the settings toggle so a user can hear what they picked. */
export const previewSound = (kind: SoundName, style: SoundSettings["soundStyle"]) => {
  // Preview ignores the de-duplication window; a user clicking twice wants to hear it twice.
  if (ctx) ctx._a2eLastPlay = 0;
  return playSound(kind, style);
};

/** Test seam: drop the cached context so a test can start fresh. */
export function resetSoundContext() {
  ctx = null;
}
