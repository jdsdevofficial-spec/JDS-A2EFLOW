export type CanvasGateDestination = { pathname: "/login" | "/setup"; next: string };

/** Main workspace routes require a configured, authenticated account. */
export function canvasGateDestination(
  pathname: string,
  search: string,
  configured: boolean,
  authenticated: boolean,
): CanvasGateDestination | null {
  const gated = pathname === "/dashboard" || pathname.startsWith("/dashboard/") || pathname === "/canvas" || pathname.startsWith("/canvas/") || pathname === "/models" || pathname.startsWith("/models/");
  if (!gated) return null;
  const next = `${pathname}${search}`;
  // Self-hosted installs without Supabase run as a local-first app; account
  // sign-in is only enforced when the deployment explicitly configures it.
  if (!configured) return null;
  if (!authenticated) return { pathname: "/login", next };
  return null;
}
