import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseUrl, supabasePublishableKey } from "./env";
import { boundedFetch } from "./boundedFetch";

/**
 * Server-side Supabase client. Reads the auth cookie so Server Components and
 * Route Handlers can see who is signed in — this is what makes the paywall real
 * rather than a client-side redirect that can be bypassed.
 */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl()!, supabasePublishableKey()!, {
    global: { fetch: boundedFetch },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component. Safe to ignore when middleware
          // is refreshing the session; the cookie is already set there.
        }
      },
    },
  });
}
