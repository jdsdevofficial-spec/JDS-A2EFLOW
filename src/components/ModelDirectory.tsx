"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { MODELS, GROUPS, modelCounts } from "@/lib/registry";

type KindFilter = "all" | "video" | "image" | "audio" | "tool";

/** Registry-backed landing catalog with search, media filters and focused workspaces. */
export function ModelDirectory() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const counts = modelCounts();
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const match = MODELS.filter((model) =>
      (kind === "all" || model.kind === kind) &&
      (!needle || `${model.name} ${model.group} ${model.kind} ${model.desc ?? ""}`.toLowerCase().includes(needle)),
    );
    return GROUPS.map((group) => ({
      ...group,
      items: match.filter((model) => model.kind === group.kind),
    }));
  }, [kind, q]);
  const shown = groups.reduce((total, group) => total + group.items.length, 0);
  const filters: { id: KindFilter; label: string }[] = [
    { id: "all", label: "All" },
    { id: "video", label: "Video" },
    { id: "image", label: "Image" },
    { id: "audio", label: "Audio" },
    { id: "tool", label: "Tools" },
  ];

  return (
    <section id="models" className="relative z-10 flex w-full max-w-5xl scroll-mt-20 flex-col items-center gap-4">
      <details className="w-full rounded-2xl border border-line bg-panel/80">
        <summary className="cursor-pointer select-none rounded-2xl px-5 py-4 text-sm font-semibold text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent sm:px-6">
          Browse the model registry — {counts.total} variants, searchable and filterable
        </summary>
        <div className="px-4 pb-5 sm:px-6 sm:pb-6">
          <label className="sr-only" htmlFor="landing-model-search">Search models and families</label>
          <input
            id="landing-model-search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search models or families…"
            aria-label="Search models and families"
            className="w-full rounded-lg border border-line bg-bg px-3 py-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          <div role="group" aria-label="Filter models by media type" className="mt-3 flex flex-wrap gap-2">
            {filters.map((filter) => <button key={filter.id} type="button" aria-pressed={kind === filter.id} onClick={() => setKind(filter.id)} className={`min-h-9 rounded-full border px-3 py-1.5 text-[10px] font-medium transition ${kind === filter.id ? "border-accent/50 bg-accent/15 text-ink" : "border-line bg-panel2/70 text-mute hover:text-ink"}`}>{filter.label}</button>)}
          </div>
          <p className="mt-3 text-[10px] text-mute">Families are the registry&apos;s model groups, not provider guarantees. Check model and gateway availability in its workspace.</p>
          {groups.map((group) => group.items.length > 0 && (
            <section key={group.kind} className="mt-5">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-mute">{group.label}</h3>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {group.items.map((model) => (
                  <article key={model.id} className="min-w-0 rounded-xl border border-line/70 bg-panel2/50 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><h4 className="truncate text-xs font-semibold text-ink">{model.name}</h4><p className="mt-0.5 text-[9px] text-mute">{model.group} · {group.label.replace(/ models?$/i, "")}</p></div>
                      <span className="shrink-0 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-2 py-0.5 text-[8px] text-emerald-200">In registry</span>
                    </div>
                    {model.desc ? <p className="mt-2 line-clamp-3 text-[10px] leading-relaxed text-mute">{model.desc}</p> : null}
                    <Link href={`/models?model=${encodeURIComponent(model.id)}`} className="mt-2 inline-flex min-h-9 items-center gap-1 text-[10px] font-semibold text-accent hover:text-ink">Open model workspace →</Link>
                  </article>
                ))}
              </div>
            </section>
          ))}
          {shown === 0 && <p className="mt-5 rounded-lg border border-line bg-panel2/50 p-4 text-sm text-mute">No models match &ldquo;{q}&rdquo; in this category.</p>}
        </div>
      </details>
    </section>
  );
}
