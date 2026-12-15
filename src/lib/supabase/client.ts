import { createBrowserClient } from "@supabase/ssr";
import { supabaseUrl, supabasePublishableKey } from "./env";

/**
 * Browser-side Supabase client. Only ever holds the publishable (or legacy
 * anon) key, which is safe to ship — every table is protected by RLS.
 */
export function createClient() {
  return createBrowserClient(supabaseUrl()!, supabasePublishableKey()!);
}
