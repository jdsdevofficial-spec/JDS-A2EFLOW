"use client";

import { useMemo, useState } from "react";
import { MODELS, GROUPS, modelCounts } from "@/lib/registry";

/**
 * Collapsible, searchable model directory (marketing page). The 3D reel is the
 * visual story; this is the honest catalog — grouped by kind, filterable, and
 * derived entirely from the registry so it can never drift from the app.
 */
export function ModelDirectory() {
  const [q, setQ] = useState("");
  const counts = modelCounts();
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const match = MODELS.filter(
      (m) =>
        !needle ||
        m.name.toLowerCase().includes(needle) ||
        String(m.desc ?? "").toLowerCase().includes(needle),
    );
    return GROUPS.map((g) => ({
      ...g,
      items: match.filter((m) => m.kind === g.kind),
    }));
  }, [q]);
  const shown = groups.reduce((n, g) => n + g.items.length, 0);

  return (
    <section id="models" className="relative z-10 flex w-full max-w-4xl scroll-mt-20 flex-col items-center gap-4">
      <details className="w-full rounded-2xl border border-line bg-panel/80">
        <summary className="cursor-pointer select-none px-6 py-4 text-sm font-semibold">
          Model directory — all {counts.total} models, searchable
        </summary>
        <div className="px-6 pb-6">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search models…"
            aria-label="Search models"
            className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none"
          />
          {groups.map(
            (g) =>
              g.items.length > 0 && (
                <div key={g.kind} className="mt-4">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-mute">
                    {g.label}
                  </h3>
                  <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
                    {g.items.map((m) => (
                      <li key={m.id} className="rounded-lg border border-line/70 bg-panel2/50 px-3 py-2 text-xs">
                        <span className="font-medium text-ink">{m.name}</span>
                        {m.desc ? <div className="mt-0.5 leading-relaxed text-mute">{m.desc}</div> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ),
          )}
          {shown === 0 && <p className="mt-4 text-sm text-mute">No models match &ldquo;{q}&rdquo;.</p>}
        </div>
      </details>
    </section>
  );
}
