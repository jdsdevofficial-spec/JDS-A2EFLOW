import Link from "next/link";

export default function NotFound() {
  return (
    <main className="a2e-public-shell flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="max-w-sm text-sm text-mute">
        That page does not exist — maybe it moved, or the link is old.
      </p>
      <Link
        href="/"
        className="rounded-xl bg-accent px-6 py-2.5 text-sm font-semibold text-white transition hover:opacity-90"
      >
        Back to A2E Flow
      </Link>
    </main>
  );
}
