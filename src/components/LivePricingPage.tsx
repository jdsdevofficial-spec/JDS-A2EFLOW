"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Activity, ArrowLeft, ArrowUpRight, Check, Clock3, Download, ExternalLink, RefreshCw, Search, ShieldCheck, TriangleAlert } from "lucide-react";
import { featurePricing, readCachedPrices, type PriceTable } from "@/lib/api";
import { formatUsd } from "@/lib/usdPricing";

const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const FILTERS = ["All", "Video", "Image", "Audio", "Tools", "Other"] as const;
type PriceCategory = (typeof FILTERS)[number];

type PriceRow = {
  key: string;
  name: string;
  usd: number;
  unit: string;
  category: Exclude<PriceCategory, "All">;
};

function categoryFor(key: string): PriceRow["category"] {
  const normalized = key.toLowerCase();
  if (/audio|voice|speech|tts|music|sound|transcri/.test(normalized)) return "Audio";
  if (/video|seedance|kling|wan|veo|sora|pixverse|hailuo|grok.*video/.test(normalized)) return "Video";
  if (/image|photo|flux|nano|seedream|qwen|portrait|face/.test(normalized)) return "Image";
  if (/upscale|remove|enhance|tool|segment|background|translate/.test(normalized)) return "Tools";
  return "Other";
}

function prettyKey(key: string) {
  return key
    .replace(/_per_sec$/, " per second")
    .replace(/_per_second$/, " per second")
    .replace(/_per_minute$/, " per minute")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "Unknown";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(value);
}

function unitLabel(unit: string) {
  const labels: Record<string, string> = {
    per_image: "per image",
    per_output: "per output",
    per_use: "per use",
    per_request: "per request",
    per_generation: "per generation",
    per_video: "per video",
    per_second: "per second",
    per_sec: "per second",
    per_minute: "per minute",
    multiplier: "multiplier",
  };
  return labels[unit.toLowerCase()] ?? (unit.replace(/_/g, " ") || "Unit not published");
}

export function LivePricingPage() {
  const [table, setTable] = useState<PriceTable | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<PriceCategory>("All");
  const tableRef = useRef<PriceTable | null>(null);
  const loadingRef = useRef(false);

  const applyTable = useCallback((next: PriceTable) => {
    tableRef.current = next;
    setTable(next);
  }, []);

  const refresh = useCallback(async (force = true) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    if (!tableRef.current) setLoading(true);
    setError("");
    try {
      applyTable(await featurePricing(force));
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Cheap.dev's live price catalog is unavailable.";
      const cached = readCachedPrices();
      if (cached) applyTable(cached);
      setError(message);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [applyTable]);

  useEffect(() => {
    const cached = readCachedPrices();
    if (cached) applyTable(cached);
    void refresh(true);

    const timer = window.setInterval(() => { void refresh(true); }, REFRESH_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const fetchedAt = tableRef.current?.fetchedAt ?? 0;
      if (Date.now() - fetchedAt >= REFRESH_INTERVAL_MS) void refresh(true);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [applyTable, refresh]);

  const rows = useMemo<PriceRow[]>(() => Object.entries(table?.usdPrices ?? {})
    .map(([key, usd]) => ({
      key,
      name: prettyKey(key),
      usd,
      unit: table?.units?.[key] ?? "",
      category: categoryFor(key),
    }))
    .filter((row) => category === "All" || row.category === category)
    .filter((row) => !query.trim() || `${row.key} ${row.name} ${row.unit} ${row.category}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.key.localeCompare(b.key)), [table, category, query]);

  const downloadCsv = () => {
    if (!rows.length) return;
    const csv = [
      "feature,usd,billing_unit,category",
      ...rows.map((row) => [row.key, row.usd, row.unit, row.category].map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "cheapdev-live-usd-pricing.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const modifiers = Object.entries(table?.multipliers ?? {}).sort(([a], [b]) => a.localeCompare(b));

  return (
    <main className="a2e-public-shell min-h-screen text-ink">
      <header className="a2e-public-header sticky top-0 z-40">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-5 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2 text-sm font-semibold text-ink" aria-label="A2E Flow home">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-white"><Activity size={15} /></span>
            A2E Flow
          </Link>
          <nav aria-label="Pricing navigation" className="hidden items-center gap-4 text-[11px] text-mute sm:flex">
            <Link href="/dashboard" className="transition hover:text-ink">Studio</Link>
            <Link href="/models" className="transition hover:text-ink">Models</Link>
            <span className="text-ink">Live pricing</span>
          </nav>
          <div className="flex-1" />
          <Link href="/dashboard" className="rounded-lg bg-accent px-3.5 py-2 text-[10px] font-semibold text-white transition hover:brightness-110">Open studio <ArrowUpRight size={12} className="ml-1 inline" /></Link>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <Link href="/" className="inline-flex items-center gap-1.5 text-[11px] font-medium text-mute transition hover:text-ink"><ArrowLeft size={13} /> Back to A2E Flow</Link>
        <section className="mt-6 overflow-hidden rounded-[24px] border border-line bg-[radial-gradient(ellipse_at_85%_8%,color-mix(in_srgb,var(--c-accent)_18%,transparent),transparent_45%),linear-gradient(135deg,var(--c-panel),var(--c-bg))] p-5 sm:rounded-[28px] sm:p-9">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-3xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-ok/20 bg-ok-soft px-3 py-1.5 text-[9px] font-bold uppercase tracking-[.16em] text-ok"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ok" />Cheap.dev · live USD catalog</span>
              <h1 className="mt-4 text-[34px] font-semibold leading-[1.02] tracking-[-.055em] text-ink sm:text-5xl">Real rates. Refreshed automatically.</h1>
              <p className="mt-4 max-w-[70ch] text-[12px] leading-6 text-mute sm:text-[13px]">Browse the current USD prices and billing units published by Cheap.dev. This list refreshes when you open the page and every five minutes while it stays open.</p>
            </div>
            <div className="flex shrink-0 items-center gap-2 rounded-xl border border-line bg-bg/70 px-3 py-2 text-[10px] text-mute"><ShieldCheck size={14} className="text-ok" />No A2E subscription</div>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-line/80 bg-bg/55 p-3.5"><p className="text-[9px] font-semibold uppercase tracking-[.13em] text-mute">Live price rows</p><p className="mt-1 text-2xl font-semibold text-ink">{table ? Object.keys(table.usdPrices ?? {}).length : "—"}</p></div>
            <div className="rounded-xl border border-line/80 bg-bg/55 p-3.5"><p className="text-[9px] font-semibold uppercase tracking-[.13em] text-mute">Catalog version</p><p className="mt-1 truncate text-sm font-semibold text-ink">{table?.version ? `v${table.version}` : table ? "Current public export" : "Loading…"}</p></div>
            <div className="rounded-xl border border-line/80 bg-bg/55 p-3.5"><p className="text-[9px] font-semibold uppercase tracking-[.13em] text-mute">Last synced</p><p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-ink"><Clock3 size={13} className="text-mute" />{table ? formatDate(table.fetchedAt) : "Waiting for catalog"}</p></div>
          </div>
        </section>

        <section className="mt-7 rounded-[20px] border border-line bg-panel/85 p-4 shadow-[var(--c-shadow)] sm:mt-9 sm:rounded-[24px] sm:p-6" aria-labelledby="rate-table-title">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[.18em] text-accent">Provider price list</p>
              <h2 id="rate-table-title" className="mt-1.5 text-xl font-semibold tracking-tight text-ink">Current USD rates</h2>
              <p className="mt-1 text-[10px] text-mute">Published feature key, amount per billing unit, and inferred category.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-[210px] flex-1 lg:w-[270px] lg:flex-none">
                <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search model or rate key" aria-label="Search live prices" className="a2e-field !h-10 !pl-9" />
              </label>
              <button type="button" onClick={downloadCsv} disabled={!rows.length} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line px-3 text-[10px] font-semibold text-mute transition hover:bg-panel2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"><Download size={13} /> CSV</button>
              <button type="button" onClick={() => void refresh(true)} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-3.5 text-[10px] font-semibold text-white transition hover:brightness-110 disabled:opacity-60"><RefreshCw size={13} className={loading ? "animate-spin" : ""} />Refresh now</button>
            </div>
          </div>

          <div className="mt-4 flex max-w-full gap-1 overflow-x-auto rounded-xl border border-line/80 bg-bg/60 p-1" role="tablist" aria-label="Filter prices by media type">
            {FILTERS.map((filter) => {
              const active = category === filter;
              return <button key={filter} type="button" role="tab" aria-selected={active} onClick={() => setCategory(filter)} className={`shrink-0 rounded-lg px-3.5 py-2 text-[10px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${active ? "bg-panel2 text-ink shadow-sm" : "text-mute hover:text-ink"}`}>{filter}</button>;
            })}
            <span className="ml-auto hidden items-center gap-1.5 px-3 text-[9px] text-mute sm:inline-flex"><Clock3 size={11} />Auto-refresh · 5 min</span>
          </div>

          {error && (
            <div role="status" className="mt-4 flex items-start gap-2.5 rounded-xl border border-warn/25 bg-warn-soft px-3.5 py-3 text-[10px] text-warn">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              <div><p className="font-semibold">Could not refresh Cheap.dev pricing.</p><p className="mt-0.5 leading-4">{table ? `Showing the last successful snapshot from ${formatDate(table.fetchedAt)}.` : error}</p></div>
            </div>
          )}

          {!table && loading ? (
            <div className="flex min-h-48 flex-col items-center justify-center gap-3 text-center text-[11px] text-mute"><RefreshCw size={18} className="animate-spin text-accent" /><span>Loading current prices from Cheap.dev…</span></div>
          ) : !table ? (
            <div className="mt-5 rounded-xl border border-dashed border-line px-5 py-12 text-center">
              <TriangleAlert size={20} className="mx-auto text-warn" />
              <p className="mt-3 text-sm font-semibold text-ink">Live price catalog unavailable</p>
              <p className="mt-1 text-[10px] text-mute">No local price fallback is presented as current. Try again when Cheap.dev is reachable.</p>
              <button type="button" onClick={() => void refresh(true)} className="mt-4 rounded-lg bg-accent px-4 py-2 text-[10px] font-semibold text-white">Retry price sync</button>
            </div>
          ) : (
            <>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[10px] text-mute"><span><strong className="font-semibold text-ink">{rows.length}</strong> live rates shown</span><span>USD only · no credit conversion</span></div>
              <div className="mt-2 overflow-hidden rounded-xl border border-line">
                <div className="max-h-[64vh] overflow-auto">
                  <table className="w-full min-w-[660px] border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 z-10 bg-panel2 text-[9px] uppercase tracking-[.13em] text-mute">
                      <tr><th scope="col" className="px-4 py-3 font-semibold">Feature / model</th><th scope="col" className="px-4 py-3 text-right font-semibold">Live USD</th><th scope="col" className="px-4 py-3 font-semibold">Billing unit</th><th scope="col" className="px-4 py-3 font-semibold">Type</th></tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.key} className="border-t border-line/70 transition hover:bg-panel2/50">
                          <td className="px-4 py-3"><span className="block font-medium text-ink">{row.name}</span><code className="mt-0.5 block break-all font-mono text-[9px] text-mute">{row.key}</code></td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[12px] font-semibold tabular-nums text-ink">{formatUsd(row.usd)}</td>
                          <td className="px-4 py-3 text-mute">{unitLabel(row.unit)}</td>
                          <td className="px-4 py-3"><span className="rounded-full border border-line bg-bg/70 px-2.5 py-1 text-[9px] font-medium text-mute">{row.category}</span></td>
                        </tr>
                      ))}
                      {!rows.length && <tr><td colSpan={4} className="px-4 py-12 text-center text-[11px] text-mute">No published price rows match these filters.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </section>

        {modifiers.length > 0 && (
          <section className="mt-5 rounded-2xl border border-line bg-panel/65 p-4 sm:p-5" aria-labelledby="price-modifiers-title">
            <h2 id="price-modifiers-title" className="text-[12px] font-semibold text-ink">Catalog modifiers</h2>
            <p className="mt-1 text-[10px] leading-4 text-mute">These are provider multipliers, not standalone USD rates. A matching mode may apply one to a base rate.</p>
            <div className="mt-3 flex flex-wrap gap-2">{modifiers.map(([key, value]) => <span key={key} className="rounded-lg border border-line bg-bg/65 px-3 py-2 text-[10px] text-ink"><code className="font-mono text-mute">{key}</code><span className="mx-2 text-line">·</span><strong>{value}×</strong></span>)}</div>
          </section>
        )}

        <section className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-line bg-panel/70 p-4 sm:p-5"><div className="flex items-center gap-2 text-[11px] font-semibold text-ink"><Check size={14} className="text-ok" />What you see is the provider’s list rate</div><p className="mt-2 text-[10px] leading-5 text-mute">A2E Flow reads USD amounts and billing units from the public Cheap.dev catalog. Model estimates recalculate as options change; unsupported or ambiguous combinations remain unpriced rather than guessed.</p></div>
          <div className="rounded-2xl border border-line bg-panel/70 p-4 sm:p-5"><div className="flex items-center gap-2 text-[11px] font-semibold text-ink"><ShieldCheck size={14} className="text-ok" />Usage is billed by Cheap.dev</div><p className="mt-2 text-[10px] leading-5 text-mute">A2E Flow has no paid access tier. Generated-media usage comes from your Cheap.dev balance, and final charges can vary by request and provider billing rules.</p></div>
        </section>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5 text-[10px] text-mute">
          <span>Source: <a href="https://cheap.dev/dev/pricing" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink">cheap.dev/dev/pricing <ExternalLink size={10} className="ml-0.5 inline" /></a></span>
          <a href="https://cheap.dev/pricing" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-accent">Manage Cheap.dev balance <ArrowUpRight size={12} /></a>
        </footer>
      </div>
    </main>
  );
}
