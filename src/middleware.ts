import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseUrl, supabasePublishableKey, supabaseConfigured } from "@/lib/supabase/env";
import { boundedFetch } from "@/lib/supabase/boundedFetch";
import { isMisroutedAuthReturn } from "@/lib/auth/callback";
import { canvasGateDestination } from "@/lib/auth/canvasGate";

/**
 * Refreshes the Supabase session cookie and gates the production canvas.
 * The public landing page and simulated /demo remain available before sign-in.
 *
 * Why here and not in the page: a redirect inside a client component still
 * ships the JS bundle first. Blocking in middleware means an unauthenticated
 * request never receives the production canvas code.
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");

  // Stateless MCP endpoint works in both local self-host and cloud builds.
  if (pathname === "/api/mcp") {
    return response;
  }

  // An OAuth return that Supabase sent to the wrong path (its redirect
  // allow-list is missing our /auth/callback, so it fell back to the Site URL
  // root). Forward it to the route that can finish the exchange instead of
  // leaving ?code= stranded on a page that ignores it.
  if (isMisroutedAuthReturn(pathname, request.nextUrl.search)) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url);
  }

  const configured = supabaseConfigured();
  // Account-backed APIs still return JSON when the auth/database config is absent.
  if (!configured) {
    // A self-host without Supabase runs locally and has no sign-in flow.
    // Keep stale login/callback URLs from presenting a broken auth screen.
    if (pathname === "/login" || pathname === "/auth/callback" || pathname.startsWith("/auth/callback/")) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      url.search = "";
      return NextResponse.redirect(url);
    }
    if (isApi) {
      return NextResponse.json(
        { error: "Cloud account features are not configured" },
        { status: 503 }
      );
    }
    const destination = canvasGateDestination(pathname, request.nextUrl.search, false, false);
    if (destination) {
      const url = request.nextUrl.clone();
      url.pathname = destination.pathname;
      url.search = "";
      url.searchParams.set("next", destination.next);
      return NextResponse.redirect(url);
    }
    return response;
  }

  const supabase = createServerClient(
    supabaseUrl()!,
    supabasePublishableKey()!,
    {
      global: { fetch: boundedFetch },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Important: getUser() revalidates the token with Supabase. Do not swap this
  // for getSession(), which trusts the cookie without verifying it.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Do not send the production canvas bundle to signed-out visitors.
  const destination = canvasGateDestination(pathname, request.nextUrl.search, true, !!user);
  if (destination) {
    const url = request.nextUrl.clone();
    url.pathname = destination.pathname;
    url.search = "";
    url.searchParams.set("next", destination.next);
    return NextResponse.redirect(url);
  }

  // Signed in users have no reason to see the login page.
  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Everything except static assets, so the session cookie stays fresh
     * across the whole authenticated surface.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
