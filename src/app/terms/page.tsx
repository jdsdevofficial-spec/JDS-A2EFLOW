import type { Metadata } from "next";
import { BackHome } from "@/components/BackHome";

export const metadata: Metadata = { title: "Terms & Conditions — A2E Flow" };

export default function TermsPage() {
  return (
    <div className="a2e-public-shell flex min-h-screen flex-col">
      <BackHome />
      <main className="a2e-page-content a2e-doc flex-1">
        <h1 className="text-2xl font-semibold">Terms &amp; Conditions</h1>
        <p className="text-xs text-mute">Last updated: 12 December 2026</p>

        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">1. The service and access</h2>
          <p>
            A2E Flow is a free visual node canvas for building AI media workflows. No purchase,
            subscription, or access code is required. The public demo needs no account. The hosted
            canvas uses free Supabase sign-in for access and account-backed workflow sync; self-hosted
            installs without Supabase run in local-only mode without sign-in.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">2. Third-party API usage and charges</h2>
          <p>
            A2E Flow does not provide free model generations. To run real generations, you provide
            a token for the selected compatible API gateway, such as Cheap.dev or A2E.ai, or redeem
            an optional owner-issued code for a limited shared API budget. Requests made with your
            own token are sent from your browser directly to that provider; pooled-code requests are
            routed through A2E Flow&apos;s server using an owner-managed provider token. The provider
            bills the account behind the key. Pooled budgets reserve verified pre-run estimates and
            are not a guarantee or hard ceiling on the provider&apos;s final charge. A2E Flow displays
            live USD estimates only for Cheap.dev requests when its published catalog can be matched
            unambiguously; direct A2E.ai requests use published credits only for exact matches; other
            combinations remain unpriced and cannot be run with pooled access. Named profiles may
            optionally show a user-entered USD equivalent; it is not an official provider quote or bill.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">3. Your content &amp; acceptable use</h2>
          <p>
            You keep ownership of the prompts, media and workflows you create. You are responsible
            for what you generate and for having the rights to any media you upload. Do not use the
            service to create unlawful content, infringe others&apos; rights, or abuse third-party APIs.
          </p>
          <p>
            You may not use the service to transplant anyone&apos;s face, head or body onto another
            person, generate media impersonating celebrities or other real people, or disable or
            bypass content filters.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">4. Availability &amp; warranty</h2>
          <p>
            The service is provided &ldquo;as is.&rdquo; Generation quality, speed and availability depend
            on third-party model providers. We do not warrant uninterrupted availability of any
            model or endpoint.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">5. Contact</h2>
          <p>Questions about these terms: reach us through the contact listed on our Help &amp; Support page.</p>
        </section>
      </main>
    </div>
  );
}
