/**
 * Which hero media to show, decided at build time from the files that ship
 * with the deployment. The slot used to decide this client-side from media
 * `error` events, and a missing file could fail before hydration attached the
 * handlers — the event was lost and a big empty box sat on the landing page.
 * A deterministic answer computed server-side means the empty box cannot
 * render at all: no file, no block.
 */
export function heroStage(hasMp4: boolean, hasPng: boolean): "video" | "image" | "none" {
  return hasMp4 ? "video" : hasPng ? "image" : "none";
}
