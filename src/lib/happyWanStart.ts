import { sleep } from "./api";

/**
 * HappyWan starts are the only requests we serialize: the A2E edge can reject a burst
 * before the generation API creates a task. Keep independent UI entry points (single
 * node, rerun, scoped run, and batch run) behind the same in-tab gate.
 */
const MIN_START_GAP_MS = 1_500;
const BURST_COOLDOWN_MS = 30_000;
let queue: Promise<void> = Promise.resolve();
let nextStartAt = 0;
let cooldownUntil = 0;

function isBurstRejection(error: any): boolean {
  return error?.status === 403 && /burst|too many requests|rate.?limit|request limit/i.test(String(error?.message ?? error));
}

async function waitUntilAllowed(signal?: AbortSignal): Promise<void> {
  for (;;) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const now = Date.now();
    const allowedAt = Math.max(nextStartAt, cooldownUntil);
    if (now >= allowedAt) return;
    await sleep(allowedAt - now, signal);
  }
}

/** Submit exactly once, with a HappyWan-only spacing/cooldown gate. Never retries. */
export function submitHappyWan<T>(submit: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const result = queue.then(async () => {
    await waitUntilAllowed(signal);
    nextStartAt = Date.now() + MIN_START_GAP_MS;
    try {
      return await submit();
    } catch (error: any) {
      if (isBurstRejection(error)) {
        const cooldownMs = Math.max(BURST_COOLDOWN_MS, (Number(error?.retryAfter) || 0) * 1_000);
        const cooldownSeconds = Math.ceil(cooldownMs / 1_000);
        cooldownUntil = Math.max(cooldownUntil, Date.now() + cooldownMs);
        const original = String(error?.message ?? error);
        error.message = `${original} This HappyWan start was not automatically retried. New HappyWan starts are paused for ${cooldownSeconds} seconds.`;
      }
      throw error;
    }
  });
  // A failed POST must not poison the queue for later, separately requested starts.
  queue = result.then(() => undefined, () => undefined);
  return result;
}

/** Isolated test hook. */
export function _resetHappyWanStartGate(): void {
  queue = Promise.resolve();
  nextStartAt = 0;
  cooldownUntil = 0;
}
