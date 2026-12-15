import type { Metadata } from "next";
import { BackHome } from "@/components/BackHome";

export const metadata: Metadata = {
  title: "Help & Support — A2E Flow",
  description: "Help with A2E Flow, Cheap.dev API tokens, and generation usage.",
};

export default function SupportPage() {
  return (
    <div className="a2e-public-shell flex min-h-screen flex-col">
      <BackHome />
      <main className="a2e-page-content a2e-help-page flex flex-1 flex-col gap-8">
        <div>
          <h1 className="text-2xl font-semibold">Help &amp; Support</h1>
          <p className="mt-1.5 text-sm text-mute">The A2E Flow canvas is free. Contact us for product help; Cheap.dev handles API billing.</p>
        </div>
        <section className="space-y-2.5 rounded-2xl border border-line bg-panel/80 p-6">
          <h2 className="text-base font-semibold text-ink">API key &amp; generation usage</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-mute">
            <li>Your Cheap.dev API token is managed at <a href="https://cheap.dev/account/token" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">cheap.dev/account/token</a>. It is stored in your browser and sent only to Cheap.dev.</li>
            <li>Real model runs are not free: usage is billed by Cheap.dev against your prepaid USD balance. Check estimates before running.</li>
            <li>For balance, API usage charges, or API refunds, contact Cheap.dev. <a href="https://cheap.dev/pricing" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">Cheap.dev pricing ↗</a></li>
            <li>API documentation: <a href="https://cheap.dev/model" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">cheap.dev/model</a></li>
          </ul>
        </section>
        <section className="space-y-2.5 rounded-2xl border border-line bg-panel/80 p-6">
          <h2 className="text-base font-semibold text-ink">Contact us</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm text-mute">
            <li><strong className="text-ink">Email:</strong> <a href="mailto:jdsdev.official@gmail.com" className="underline underline-offset-2 hover:text-ink">jdsdev.official@gmail.com</a> — product help and bug reports.</li>
            <li><strong className="text-ink">Discord:</strong> <a href="https://discord.com/users/1519802157141069834" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink"><code className="rounded bg-field px-1 py-0.5 text-ink">jdsdev.official</code></a> — product questions and bug reports.</li>
          </ul>
          <p className="text-xs leading-relaxed text-mute">A2E Flow is powered by A2E and Cheap.dev.</p>
        </section>
      </main>
    </div>
  );
}
