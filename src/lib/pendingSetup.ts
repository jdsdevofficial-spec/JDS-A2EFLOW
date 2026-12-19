/**
 * A `?setup=<id>` deep link hands its preset id across the one boundary that
 * cannot be crossed with props or state: the demo page sets it during render,
 * before the lazily imported canvas has mounted, and App consumes it in an
 * effect AFTER its module-level boot has restored the saved graph. Loading the
 * preset from the demo page directly raced that boot (a saved canvas from an
 * earlier visit would replace the deep-linked setup, or vice versa), so the
 * hand-off is a single-consumer slot instead: take once, apply once — and a
 * failed canvas load that retries re-applies it because the take only happens
 * when the canvas actually mounts.
 */

let pending: string | null = null;

/** Queue a preset id for the canvas to apply once it has booted. */
export function setPendingSetup(id: string): void {
  pending = id;
}

/** Take the queued preset id (clearing it). Returns null when there is none. */
export function takePendingSetup(): string | null {
  const id = pending;
  pending = null;
  return id;
}
