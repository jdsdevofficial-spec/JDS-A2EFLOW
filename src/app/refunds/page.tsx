import type { Metadata } from "next";
import { BackHome } from "@/components/BackHome";

export const metadata: Metadata = { title: "Refund Policy — A2E Flow" };

export default function RefundsPage() {
  return (
    <div className="a2e-public-shell flex min-h-screen flex-col">
      <BackHome />
      <main className="a2e-page-content a2e-doc flex-1">
        <h1 className="text-2xl font-semibold">Refund Policy</h1>
        <p className="text-xs text-mute">Last updated: 12 December 2026</p>
        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">A2E Flow</h2>
          <p>The A2E Flow canvas is free to use; we do not charge for product access or sell subscriptions.</p>
        </section>
        <section className="space-y-2 text-sm leading-relaxed text-mute">
          <h2 className="text-base font-semibold text-ink">Cheap.dev API usage is separate</h2>
          <p>
            Real model runs use your Cheap.dev API token and are billed by Cheap.dev against your
            prepaid USD balance. Any billing questions, balance top-ups, or refund requests for that usage
            must be handled with Cheap.dev under its own billing and refund terms. We cannot refund
            charges collected by Cheap.dev.
          </p>
        </section>
      </main>
    </div>
  );
}
