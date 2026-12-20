import type { Metadata } from "next";
import { BackHome } from "@/components/BackHome";

export const metadata: Metadata = { title: "Privacy Policy — A2E Flow" };

export default function PrivacyPage() {
  return (
    <div className="a2e-public-shell flex min-h-screen flex-col">
      <BackHome />
      <main className="a2e-page-content a2e-doc flex-1">
        <h1 className="text-2xl font-semibold">Privacy Policy</h1>
        <p className="text-xs text-mute">Last updated: 12 December 2026</p>
        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">Accounts and workflows</h2>
          <p>
            The hosted A2E Flow service uses Supabase sign-in for account-backed canvas access and
            workflow sync. Self-hosted installs without Supabase configuration run locally without
            accounts. When enabled, Supabase processes your email and sign-in metadata; workflows
            are synced to your account. The public landing page and simulated demo are always public.
          </p>
        </section>
        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">Third-party API credentials</h2>
          <p>
            You may save multiple named API profiles in this browser, scoped to their selected API
            origins, and assign them per model node. Keys are sent directly to the selected API
            origin for requests. Device and session profiles are not included in workflow sync or
            workflow exports. If you explicitly choose encrypted account backup, the browser encrypts
            device-saved profiles before sending the ciphertext to Supabase; the passphrase is not
            uploaded. The selected provider processes generation requests and applies its billing
            terms. A2E Flow does not receive provider API keys in plaintext.
          </p>
        </section>
        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">Local storage and cookies</h2>
          <p>
            Local storage holds your workflows, settings and any API tokens you choose to remember on this device; temporary tokens stay in session storage. A session cookie
            is used only on deployments with Supabase sign-in enabled. No advertising or cross-site tracking cookies are used.
          </p>
        </section>
        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">Retention and your rights</h2>
          <p>
            Signed-in cloud data is kept while your account is active. You can request export or
            deletion through the contact on our Help &amp; Support page. Generation results may be
            stored in the app&apos;s downloads shelf for a limited time and then expire.
          </p>
        </section>
      </main>
    </div>
  );
}
