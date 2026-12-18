/**
 * One place that resolves Supabase configuration.
 *
 * Supabase is mid-migration between two key systems:
 *
 *   legacy (deprecated end-2026)   new
 *   ────────────────────────────   ─────────────────────────────
 *   anon            (JWT, eyJ…)    publishable  (sb_publishable_…)
 *   service_role    (JWT, eyJ…)    secret       (sb_secret_…)
 *
 * **New projects are created with only the new keys.** Reading the legacy names
 * alone means the app looks unconfigured on a fresh project forever, which is
 * exactly the confusion this module exists to remove.
 *
 * Both spellings are accepted, new key preferred. The keys are interchangeable
 * at the API level — a publishable key carries the same privileges as anon, and
 * a secret key the same as service_role — so only the *name* differs.
 *
 * NEXT_PUBLIC_* MUST be read as a literal `process.env.NEXT_PUBLIC_X`. Next.js
 * substitutes those textually at build time; `process.env[name]` would not be
 * replaced and would be undefined in the browser.
 */

/**
 * Project URL. Public — it ships to the browser.
 *
 * NEXT_PUBLIC_ wins deliberately: it is the only spelling Next.js inlines into
 * the client bundle, so preferring it keeps browser and server pointed at the
 * same project. The unprefixed name is a server-only fallback.
 */
export function supabaseUrl(): string | undefined {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL)?.trim() || undefined;
}

/**
 * The low-privilege key used by the browser and by session-scoped server code.
 * Safe to expose: Row Level Security is what protects the data.
 */
export function supabasePublishableKey(): string | undefined {
  return (
    // The name the browser can actually see.
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    // Unprefixed fallbacks: Supabase shows these names, and this runs on the
    // server too (middleware, route handlers), where they are readable.
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY
  )?.trim() || undefined;
}

/**
 * The high-privilege key. Bypasses RLS — server only, never in a NEXT_PUBLIC_*.
 * Used by the redeem and admin routes; the client never sees it.
 */
export function supabaseSecretKey(): string | undefined {
  return (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    undefined
  );
}

/** True when auth can function at all. Used by middleware and the setup page. */
export function supabaseConfigured(): boolean {
  return Boolean(supabaseUrl() && supabasePublishableKey());
}

/**
 * Which key generation the project is using, for the setup page.
 * A key starting with `eyJ` is a legacy JWT; `sb_` is the new format.
 */
export function keyGeneration(): "new" | "legacy" | "none" {
  const key = supabasePublishableKey();
  if (!key) return "none";
  return key.startsWith("sb_") ? "new" : "legacy";
}
