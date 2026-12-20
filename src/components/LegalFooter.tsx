import Link from "next/link";

/**
 * Legal footer — policy links and a clear attribution.
 */
export function LegalFooter() {
  return (
    <footer className="flex w-full flex-col items-center gap-2 border-t border-line pt-5 text-[11px] text-mute">
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <span>© {new Date().getFullYear()} A2E Flow</span>
        <Link href="/terms" className="hover:text-ink">Terms &amp; Conditions</Link>
        <Link href="/privacy" className="hover:text-ink">Privacy Policy</Link>
        <Link href="/refunds" className="hover:text-ink">Refund Policy</Link>
        <Link href="/support" className="hover:text-ink">Support</Link>
        <span>Free canvas · API usage billed by your selected provider</span>
      </div>
      <p className="max-w-xl text-center leading-relaxed">
        A2E Flow is powered by A2E and Cheap.dev. Bring your own compatible Cheap.dev or A2E.ai API token.
      </p>
    </footer>
  );
}
