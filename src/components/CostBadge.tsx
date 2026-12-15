import { DollarSign, Loader2 } from "lucide-react";
import { useStore } from "../lib/store";
import { quoteNode } from "../lib/engine";
import { formatUsd } from "../lib/usdPricing";
import { cx } from "./ui";

/** Displays only a matched live USD catalog estimate; it never derives a legacy credit figure. */
export function CostBadge({ id }: { id: string }) {
  const runtime = useStore((state) => state.runtime[id]);
  const quoting = !!runtime?.quoting;
  const label = runtime?.quote != null
    ? `≈ ${formatUsd(runtime.quote)}${runtime.quoteBasis ? " · live" : ""}`
    : quoting
      ? "Checking live price…"
      : runtime?.quoteError
        ? "USD price unavailable · retry"
        : runtime?.quote === null
          ? "USD price unavailable"
          : "Estimate in USD";

  return (
    <div className="flex min-w-0 max-w-[64%] flex-col gap-0.5">
      <button
        className={cx(
          "nodrag flex items-center gap-1 truncate rounded-md border border-line bg-field px-1.5 py-1 text-[10px] hover:text-ink",
          runtime?.quoteError && "!border-amber-500/40 !text-amber-300",
        )}
        onClick={() => void quoteNode(id)}
        title={runtime?.quoteError ? `${runtime.quoteError} — click to retry` : runtime?.quoteBasis ?? "Estimate from Cheap.dev's live USD price catalog and billing unit"}
      >
        {quoting ? <Loader2 size={11} className="animate-spin" /> : <DollarSign size={11} />}
        <span className="truncate">{label}</span>
      </button>
      {runtime?.quoteBasis && !runtime.quoteError && (
        <span className="truncate px-0.5 text-[9px] leading-tight text-mute" title={runtime.quoteBasis}>
          {runtime.quoteBasis}
        </span>
      )}
    </div>
  );
}
