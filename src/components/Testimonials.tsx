/**
 * Social proof. Fill TESTIMONIALS with REAL customer quotes — name + role,
 * what they were skeptical about, and a concrete result. Never placeholders
 * (fake testimonials are the exact "scam smell" they would create). While the
 * list is empty the whole section hides itself.
 */
type Testimonial = {
  quote: string;
  name: string;
  role: string;
  result?: string;
};

const TESTIMONIALS: Testimonial[] = [
  // e.g. {
  //   quote: "I thought node tools would be complex…",
  //   name: "@handle",
  //   role: "UGC creator",
  //   result: "cut my variant workflow from 45 min to 10 min",
  // },
];

export function Testimonials() {
  if (TESTIMONIALS.length === 0) return null;
  return (
    <section
      id="testimonials"
      className="relative z-10 flex w-full max-w-4xl scroll-mt-20 flex-col items-center gap-5"
    >
      <h2 className="text-center text-2xl font-semibold">What creators say</h2>
      <div className="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TESTIMONIALS.map((t) => (
          <figure key={t.name} className="rounded-2xl border border-line bg-panel/80 p-6 text-left">
            <blockquote className="text-sm leading-relaxed text-ink">&ldquo;{t.quote}&rdquo;</blockquote>
            <figcaption className="mt-3 text-xs text-mute">
              <span className="font-medium text-ink">{t.name}</span> — {t.role}
              {t.result ? ` · ${t.result}` : ""}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
