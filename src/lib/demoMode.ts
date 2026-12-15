/**
 * The /demo canvas is a marketing sandbox: visitors can explore a real graph,
 * estimates, and sample media. Runs are simulated and never submit API
 * generations; users move to /dashboard for real runs, which are billed by
 * Cheap.dev against their own balance.
 *
 * Route-derived on purpose: no prop plumbing that can drift, and the
 * single-file build (which has no /demo route) keeps running as usual.
 */
export function isDemoRoute(): boolean {
  // `window.location` is optional-chained on purpose: test harnesses stub a bare
  // window without it, and that must read as "not the demo", not as a crash.
  const path = typeof window !== "undefined" ? window.location?.pathname : undefined;
  return typeof path === "string" && path.startsWith("/demo");
}

/**
 * Preset-demo nodes are tagged `data.demoLocked` by the demo bootstrap and the
 * "Load a setup" presets. On /demo they stay exactly where they are — the
 * preset must remain intact and runnable — while nodes the visitor adds can be
 * moved and edited. Off the demo route the flag is inert, so exported workflows
 * remain fully editable on the real canvas and in the single-file build.
 */
export function isLockedNode(node: { data?: Record<string, any> } | undefined | null): boolean {
  return !!node?.data?.demoLocked;
}

/** Tag every node of a preset workflow as locked-in-place on the demo canvas. */
export function lockPresetWorkflow<T extends { nodes: { data?: Record<string, any> }[] }>(wf: T): T {
  for (const n of wf.nodes) n.data = { ...n.data, demoLocked: true };
  return wf;
}
