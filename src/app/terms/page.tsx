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
            subscription, access code, or account is required to use the canvas. Optional account
            sign-in enables cloud sync for workflows and settings.
          </p>
        </section>

        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">2. Third-party API usage and charges</h2>
          <p>
            A2E Flow does not provide free model generations. To run real generations, you provide
            your own Cheap.dev API token. Requests are sent from your browser to Cheap.dev, and API
            usage is billed by Cheap.dev against your account under Cheap.dev&apos;s pricing and terms.
            Check the displayed estimate and Cheap.dev&apos;s current pricing before running a job.
            A2E Flow does not collect or handle those API charges.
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
