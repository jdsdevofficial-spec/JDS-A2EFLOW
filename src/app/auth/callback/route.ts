import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { EXCHANGE_TIMEOUT_MS, loginFailureUrl, safeNextPath, withTimeout } from "@/lib/auth/callback";

/**
 * OAuth / magic-link return point. Exchanges the one-time code for a session
 * cookie, then sends the user on to wherever they were headed.
 *
 * This route is the "white screen upon signing in" spot: it renders no HTML of
 * its own, so if the exchange hangs the browser sits on a blank page at
 * /auth/callback, and if it threw, the user got a bare 500. Now every failure
 * — timeout, network, bad code, thrown error — redirects to /login with a
 * reason the login page actually displays.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  // Supabase sends error details back in the query string on provider failures
  // (e.g. the user cancelled Google's consent screen). Surface them.
  if (!code) {
    const detail =
      searchParams.get("error_description") ?? searchParams.get("error") ?? undefined;
    return NextResponse.redirect(loginFailureUrl(origin, detail));
  }

  try {
    const supabase = await createClient();
    const { error } = await withTimeout(
      supabase.auth.exchangeCodeForSession(code),
      EXCHANGE_TIMEOUT_MS,
      "sign-in"
    );
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    return NextResponse.redirect(loginFailureUrl(origin, error.message));
  } catch (e) {
    return NextResponse.redirect(
      loginFailureUrl(origin, e instanceof Error ? e.message : String(e))
    );
  }
}
