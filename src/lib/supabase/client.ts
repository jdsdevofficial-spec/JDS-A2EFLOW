import { createBrowserClient } from "@supabase/ssr";
import { supabaseUrl, supabasePublishableKey } from "./env";

export interface PublicSupabaseConfig {
  url: string;
  key: string;
}

let runtimeConfig: PublicSupabaseConfig | null = null;

/**
 * Store the public Supabase URL + publishable/anon key passed from a Server
 * Component so deployments using unprefixed SUPABASE_* env vars still sync in
 * the browser (Next.js only inlines NEXT_PUBLIC_* into client bundles).
 */
export function setBrowserSupabaseConfig(config: PublicSupabaseConfig | null) {
  runtimeConfig = config?.url && config?.key ? { url: config.url.trim(), key: config.key.trim() } : null;
}

export function browserSupabaseConfig(): PublicSupabaseConfig | null {
  if (runtimeConfig?.url && runtimeConfig?.key) return runtimeConfig;
  const url = supabaseUrl();
  const key = supabasePublishableKey();
  return url && key ? { url, key } : null;
}

export function browserSupabaseConfigured(): boolean {
  return browserSupabaseConfig() !== null;
}

/**
 * Browser-side Supabase client. Only ever holds the publishable (or legacy
 * anon) key, which is safe to ship — every table is protected by RLS.
 */
export function createClient(override?: PublicSupabaseConfig | null) {
  const cfg = override?.url && override?.key ? override : browserSupabaseConfig();
  return createBrowserClient(cfg?.url ?? supabaseUrl()!, cfg?.key ?? supabasePublishableKey()!);
}
