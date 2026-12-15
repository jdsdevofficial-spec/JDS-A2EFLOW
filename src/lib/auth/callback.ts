/**
 * Helpers for the OAuth callback route. Kept out of route.ts so they can be
 * tested directly: the white-screen bug lived here, and a redirect that goes
 * nowhere visible is exactly the kind of thing a test should catch.
 */

/** How long the code exchange may take before we give up and say so. */
export const EXCHANGE_TIMEOUT_MS = 8000;

/**
 * Post-login destination. Only same-site relative paths are allowed —
 * `next` comes from the query string, and an absolute URL there is an
 * open redirect ("sign in, get sent to an attacker's site").
 */
export function safeNextPath(next: string | null): string {
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  return "/dashboard";
}

/** Where to send the user when sign-in fails, with a reason worth showing. */
export function loginFailureUrl(origin: string, detail?: string): string {
  const url = new URL("/login", origin);
  url.searchParams.set("error", "auth_failed");
  const message = (detail ?? "").trim().slice(0, 200);
  if (message) url.searchParams.set("detail", message);
  return url.toString();
}

/**
 * True when an OAuth return landed on the wrong path.
 *
 * When a Supabase redirect URL is missing from the allow-list — or when the
 * flow fails and Supabase falls back to the Site URL — the return arrives at
 * the root as `/?code=…` (success) or `/?error=…&error_code=…&error_description=…`
 * (failure), where nothing reads it. The result was a stuck, blank page
 * ("white screen upon signing in"). Sending the return to /auth/callback
 * recovers both: a live code still exchanges (the PKCE verifier cookie is
 * still there), and an error becomes a visible message on /login.
 */
export function isMisroutedAuthReturn(pathname: string, search: string): boolean {
  if (pathname === "/auth/callback" || pathname.startsWith("/auth/callback/")) return false;
  if (pathname.startsWith("/api/")) return false;
  const query = search.startsWith("?") ? search.slice(1) : search;
  if (!query) return false;
  const params = new URLSearchParams(query);
  return (
    params.get("code") !== null ||
    params.get("error_code") !== null ||
    params.get("error_description") !== null
  );
}

/** Reject after `ms` instead of waiting forever. */
export function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000}s`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}
