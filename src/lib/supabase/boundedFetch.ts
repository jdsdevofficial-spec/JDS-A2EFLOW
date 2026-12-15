/**
 * A `fetch` that always gives up.
 *
 * supabase-js retries failed requests several times with backoff, so a slow or
 * unreachable network to Supabase turns one `getUser()` or code exchange into
 * a minute-long hang — which the browser shows as a blank white page on
 * /auth/callback. Every server-side Supabase call goes through this instead.
 *
 * On timeout the request rejects; callers already treat a failed auth check as
 * "signed out" and a failed exchange as "sign-in failed", both of which land
 * somewhere visible instead of nowhere at all.
 */
export const SUPABASE_FETCH_TIMEOUT_MS = 8000;

export const boundedFetch: typeof fetch = (input, init) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SUPABASE_FETCH_TIMEOUT_MS);
  return fetch(input, { ...init, signal: controller.signal }).finally(() =>
    clearTimeout(timer)
  );
};
