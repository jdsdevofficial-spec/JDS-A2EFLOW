import { DollarSign, Loader2 } from "lucide-react";
import { useStore } from "../lib/store";
import { quoteNode } from "../lib/engine";
import { formatUsd, gatewayCoinsToUsd } from "../lib/usdPricing";
import { cx } from "./ui";

/** Displays only a matched live USD catalog estimate; it never derives a legacy credit figure. */
export function CostBadge({ id, hideBasis = false, compact = false }: { id: string; hideBasis?: boolean; compact?: boolean }) {
  const runtime = useStore((state) => state.runtime[id]);
  const quoting = !!runtime?.quoting;
  const priced = runtime?.quote != null;
  const hasErr = !!runtime?.quoteError;
  const status = runtime?.quoteStatus;
  const isUnpriced = hasErr && status === "unpriced";
  const isInvalid = hasErr && status === "invalid";
  const invalidLabel = /does not support|mode accepts/i.test(runtime?.quoteError ?? "") ? "Check mode" : "Needs input";
  // After a completed run the badge pairs the two numbers the review asks to
  // see together: what the catalog estimated, and what Cheap.dev actually billed.
  const charged =
    runtime?.status === "done" && typeof runtime?.coins === "number" && runtime.coins > 0
      ? formatUsd(gatewayCoinsToUsd(runtime.coins))
      : null;
  const label = charged && priced
    ? `≈ ${formatUsd(runtime!.quote!)} → ${charged}`
    : charged
      ? `${charged} charged`
      : priced
    ? `≈ ${formatUsd(runtime!.quote!)}${runtime?.quoteBasis ? " · live" : ""}`
    : quoting
      ? (compact ? "Pricing…" : "Checking live price…")
      : isInvalid
        ? invalidLabel
        : isUnpriced
          ? "No live rate"
          : status === "error"
            ? "Retry price"
            : hasErr
              ? "No price · retry"
              : runtime?.quote === null
                ? "No USD price"
                : "Estimate in USD";

  const button = (
    <button
      className={cx(
        "nodrag flex min-w-0 max-w-full items-center gap-1 truncate rounded-md border px-1.5 text-[10px] transition hover:brightness-110",
        compact ? "py-0.5" : "py-1",
        priced
          ? "border-ok/30 bg-ok-soft font-mono font-semibold tabular-nums text-ok"
          : isUnpriced
            ? "border-line bg-field font-medium text-mute hover:text-ink"
            : hasErr
              ? "border-warn/40 bg-warn-soft font-medium text-warn"
              : "border-line bg-field text-mute hover:text-ink",
      )}
      onClick={() => void quoteNode(id)}
      title={charged
        ? `Estimate vs charge — catalog estimate, then what Cheap.dev actually billed${priced ? "" : " (no live rate was available before the run)"}`
        : runtime?.quoteError
          ? `${runtime.quoteError} — click to ${isUnpriced ? "re-check" : "retry"}`
          : runtime?.quoteBasis ?? "Estimate from Cheap.dev's live USD price catalog and billing unit"}
    >
      {quoting ? <Loader2 size={11} className="shrink-0 animate-spin" /> : <DollarSign size={11} className="shrink-0" />}
      <span className="truncate">{label}</span>
    </button>
  );

  if (hideBasis) return <div className="min-w-0">{button}</div>;

  return (
    <div className="flex min-w-0 max-w-[64%] flex-col gap-0.5">
      {button}
      <CostBasis id={id} />
    </div>
  );
}

/** Full-width catalog billing basis caption rendered beneath the node's footer actions. */
export function CostBasis({ id }: { id: string }) {
  const runtime = useStore((state) => state.runtime[id]);
  if (!runtime?.quoteBasis || runtime.quoteError) return null;
  return (
    <span className="block w-full truncate px-0.5 font-mono text-[9px] tabular-nums leading-tight text-mute" title={runtime.quoteBasis}>
      {runtime.quoteBasis}
    </span>
  );
}
