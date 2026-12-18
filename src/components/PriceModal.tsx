import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, Loader2, RefreshCw, Search } from "lucide-react";
import { featurePricing, type PriceTable } from "../lib/api";
import { useStore } from "../lib/store";
import { MODELS } from "../lib/registry";
import { formatUsd } from "../lib/usdPricing";
import { IconBtn, Modal, cx } from "./ui";

/** Turn `wan26_r2v_flash_1080p_audio_per_sec` into a readable catalog name. */
const prettify = (key: string) => key.replace(/_per_sec$/, " /sec").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export function PriceModal() {
  const set = useStore((state) => state.set);
  const [table, setTable] = useState<PriceTable | null>(null);
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: true });
  const [raw, setRaw] = useState<any>(null);
  const [query, setQuery] = useState("");
  const [rawOpen, setRawOpen] = useState(false);

  const load = useCallback(async (force = false) => {
    setState({ busy: true });
    try {
      const result = await featurePricing(force);
      setTable(result);
      setState({ busy: false });
    } catch (error: any) {
      setRaw({ source: "https://cheap.dev/dev/pricing", error: error?.message ?? String(error) });
      setState({ busy: false, error: error?.message ?? String(error) });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return Object.entries(table?.usdPrices ?? {})
      .map(([key, usd]) => ({ key, usd, unit: table?.units?.[key] ?? "unit unavailable", label: prettify(key) }))
      .filter((row) => !needle || row.key.toLowerCase().includes(needle) || row.label.toLowerCase().includes(needle))
      .sort((a, b) => a.key.localeCompare(b.key));
  }, [table, query]);

  const endpoints = useMemo(() => new Set(MODELS.map((model) => model.endpoint.replace(/^\/?api\//, "/"))).size, []);

  const save = () => {
    const csv = ["feature,usd,unit", ...rows.map((row) => `${row.key},${row.usd},${row.unit}`)].join("\n");
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    anchor.download = "cheapdev-usd-prices.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(anchor.href), 3000);
  };

  return (
    <Modal title="Cheap.dev live USD prices" onClose={() => set({ modal: null })} width={720}>
      <div className="space-y-3 p-4">
        <p className="text-xs leading-relaxed text-mute">
          Prices and billing units are read from <a href="https://cheap.dev/dev/pricing" target="_blank" rel="noreferrer" className="text-ink underline">Cheap.dev&apos;s live catalog</a>. Estimates use catalog USD and its listed unit only; the two models with no published row (Grok Imagine Image, Flux 3 Klein) show their observed gateway charge instead. Unpriced requests are never guessed from credits.
        </p>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" />
            <input className="a2e-field !pl-8" placeholder="Filter prices (e.g. 1080p, kling, per_sec)…" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <IconBtn className="border border-line" onClick={() => void load(true)} title="Refresh Cheap.dev live catalog"><RefreshCw size={14} className={cx(state.busy && "animate-spin")} /></IconBtn>
          <IconBtn className="border border-line" onClick={save} disabled={!rows.length} title="Download USD prices as CSV"><Download size={14} /></IconBtn>
        </div>

        {state.error && (
          <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-300">
            <div>{state.error}</div>
            <div className="text-mute">Estimates are unavailable until Cheap.dev&apos;s live USD prices and billing units load; no credit fallback is used.</div>
            {raw && <div>
              <button className="flex items-center gap-1 text-[10px] text-mute hover:text-ink" onClick={() => setRawOpen(!rawOpen)}>
                <ChevronDown size={11} className={cx("transition", !rawOpen && "-rotate-90")} /> {rawOpen ? "Hide" : "Show"} error details
              </button>
              {rawOpen && <pre className="mt-1 max-h-40 overflow-auto rounded-md border border-line bg-field p-2 font-mono text-[10px] text-ink">{JSON.stringify(raw, null, 2)}</pre>}
            </div>}
          </div>
        )}

        {state.busy && !table && <div className="flex items-center gap-2 py-8 text-xs text-mute"><Loader2 size={14} className="animate-spin" /> Loading live USD prices…</div>}

        {table && <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-mute">
            <span className="rounded bg-panel2 px-1.5 py-0.5 font-mono text-ink">{rows.length} prices</span>
            <span>{endpoints} generation endpoints</span>
            {table.version && <span>catalog v{table.version}</span>}
            <span>refreshed {new Date(table.fetchedAt).toLocaleTimeString()}</span>
          </div>
          <div className="max-h-[55vh] overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-[11px]">
              <thead className="sticky top-0 bg-panel2 text-left text-[10px] uppercase tracking-wider text-mute">
                <tr><th className="px-2 py-1.5 font-semibold">Price key</th><th className="px-2 py-1.5 font-semibold">Feature</th><th className="px-2 py-1.5 text-right font-semibold">USD</th><th className="px-2 py-1.5 text-right font-semibold">Billing unit</th></tr>
              </thead>
              <tbody>
                {rows.map((row) => <tr key={row.key} className="border-t border-line hover:bg-panel2/60">
                  <td className="px-2 py-1 font-mono text-[10px] text-ink">{row.key}</td>
                  <td className="px-2 py-1 text-mute">{row.label}</td>
                  <td className="px-2 py-1 text-right font-mono text-ink">{formatUsd(row.usd)}</td>
                  <td className="px-2 py-1 text-right font-mono text-mute">{row.unit.replace(/^per_/, "per ")}</td>
                </tr>)}
                {!rows.length && <tr><td colSpan={4} className="px-2 py-6 text-center text-mute">No price matches “{query}”.</td></tr>}
              </tbody>
            </table>
          </div>
        </>}
        <p className="text-[10px] text-mute">An estimate appears only when a unique live USD price and billing unit match the selected model and request. Otherwise it stays unpriced.</p>
      </div>
    </Modal>
  );
}
