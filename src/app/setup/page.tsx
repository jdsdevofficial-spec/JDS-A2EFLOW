import { supabaseUrl, supabasePublishableKey, keyGeneration } from "@/lib/supabase/env";
import { BackHome } from "@/components/BackHome";
import Link from "next/link";

/** Setup instructions shown when the protected canvas has no auth configuration. */
export default function SetupPage() {
  const gen = keyGeneration();
  const configured = Boolean(supabaseUrl() && supabasePublishableKey());

  return (
    <div className="a2e-public-shell flex min-h-screen flex-col">
      <BackHome label="Canvas access setup" />
      <main className="a2e-page-content a2e-page-narrow flex flex-1 flex-col justify-center gap-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">{configured ? "Account features are enabled" : "Local-only canvas mode"}</h1>
          <p className="text-sm leading-relaxed text-mute">
            {configured
              ? "This deployment uses Supabase sign-in for account-backed canvas access and cloud saves. The canvas also autosaves locally in this browser."
              : "Supabase is not configured for this install, so no account or sign-in is required. Your canvas runs locally and autosaves in this browser."} Real generations use your own Cheap.dev or compatible A2E.ai API token and are billed separately by the selected provider.
          </p>
        </div>
        <div className="a2e-card p-4 text-sm">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-mute">Supabase account mode</div>
          <p className={configured ? "text-emerald-400" : "text-amber-300"}>
            {configured ? `Configured (${gen} key). Sign-in and cloud saves are available.` : "Not configured — local canvas mode is active; sign-in is not required."}
          </p>
        </div>
        {!configured && (
          <>
          <p className="text-xs text-mute">To add optional sign-in and account cloud saves, the self-hosting administrator can configure:</p>
          <ol className="a2e-card list-inside list-decimal space-y-3 p-5 text-sm leading-relaxed text-mute">
            <li>Create or select the Supabase project for this deployment.</li>
            <li>Set <code className="rounded bg-field px-1.5 py-0.5 font-mono text-xs text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and <code className="rounded bg-field px-1.5 py-0.5 font-mono text-xs text-ink">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>.</li>
            <li>Enable an auth provider and allow <code className="rounded bg-field px-1.5 py-0.5 font-mono text-xs text-ink">{`{origin}/auth/callback`}</code> as a redirect URL.</li>
            <li>Redeploy, then enable account cloud saves by running <code className="rounded bg-field px-1.5 py-0.5 font-mono text-xs text-ink">supabase/schema.sql</code>.</li>
          </ol>
          </>
        )}
        <p className="text-center text-xs leading-relaxed text-mute">
          {configured ? "Sign-in controls account access, not model usage." : "No account is needed to use this self-hosted canvas."} The selected API provider bills real generations against its account.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          {configured ? (
            <Link href="/login" className="inline-flex h-10 flex-1 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-white shadow-[0_6px_22px_-8px_var(--c-accent)] transition hover:-translate-y-px hover:brightness-110 active:translate-y-0">Sign in to continue →</Link>
          ) : (
            <Link href="/dashboard" className="inline-flex h-10 flex-1 items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-white">Open local canvas →</Link>
          )}
          <Link href="/demo" className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-line px-4 text-sm font-semibold text-ink transition hover:bg-panel2">Explore the demo without an account</Link>
        </div>
      </main>
    </div>
  );
}
