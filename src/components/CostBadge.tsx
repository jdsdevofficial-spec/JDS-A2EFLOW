import { Coins, DollarSign, Loader2 } from "lucide-react";
import { apiGateway, apiGatewayLabel, auth } from "../lib/api";
import { useStore } from "../lib/store";
import { quoteNode } from "../lib/engine";
import { creditsToUsdAtRate, formatEstimate, formatUsd, formatCredits, gatewayCoinsToUsd } from "../lib/usdPricing";
import { cx } from "./ui";
import { useKeyProfiles } from "./useKeyProfiles";

/** Displays the matched estimate in its native unit, with an optional per-profile user-entered credit-to-USD equivalent. */
export function CostBadge({ id, hideBasis = false, compact = false }: { id: string; hideBasis?: boolean; compact?: boolean }) {
  const runtime = useStore((state) => state.runtime[id]);
  const node = useStore((state) => state.nodes.find((item) => item.id === id));
  const keyProfiles = useKeyProfiles();
  const nodeProfile = keyProfiles.find((profile) => profile.id === node?.data?.apiKeyProfileId);
  const profileMissing = !!node?.data?.apiKeyProfileId && !nodeProfile;
  const profileError = "The API key profile assigned to this node is missing. Choose another profile in the Inspector or add it in API token settings.";
  const nodeBaseUrl = nodeProfile?.baseUrl ?? auth.baseUrl;
  const nodeGateway = apiGateway(nodeBaseUrl);
  const nodeGatewayLabel = apiGatewayLabel(nodeBaseUrl);
  const quoting = !profileMissing && !!runtime?.quoting;
  const priced = !profileMissing && runtime?.quote != null;
  const hasErr = profileMissing || !!runtime?.quoteError;
  const status = runtime?.quoteStatus;
  const isUnpriced = hasErr && status === "unpriced";
  const isInvalid = hasErr && status === "invalid";
  const invalidLabel = /does not support|mode accepts/i.test(runtime?.quoteError ?? "") ? "Check mode" : "Needs input";
  // After a completed run the badge pairs the two numbers the review asks to
  // see together: what the catalog estimated, and what the selected API reported charging.
  const charged =
    runtime?.status === "done" && typeof runtime?.coins === "number" && runtime.coins > 0
      ? runtime.runGateway === "a2e" ? formatCredits(runtime.coins) : runtime.runGateway === "custom" ? `${runtime.coins.toLocaleString()} provider units (reported)` : formatUsd(gatewayCoinsToUsd(runtime.coins))
      : null;
  const quoteText = priced ? formatEstimate(runtime!.quote!, runtime?.quoteUnit ?? "usd") : "";
  const usdEquivalent = runtime?.quoteUnit === "credits" && typeof runtime.quote === "number"
    ? creditsToUsdAtRate(runtime.quote, nodeProfile?.usdPerCredit)
    : null;
  const quoteLabel = usdEquivalent == null ? quoteText : `${quoteText} ≈ ${formatUsd(usdEquivalent)}`;
  const label = profileMissing
    ? charged ? `${charged} charged · key profile missing` : "Key profile missing"
    : charged && priced
    ? `≈ ${quoteLabel} → ${charged}`
    : charged
      ? `${charged} charged`
      : priced
    ? `≈ ${quoteLabel}${runtime?.quoteBasis ? " · live" : ""}`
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
                ? `No ${runtime?.quoteUnit === "credits" ? "credit" : "USD"} price`
                : nodeGateway === "a2e" ? "Estimate in A2E credits" : "Estimate in USD";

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
      title={profileMissing
        ? profileError
        : charged
        ? `Estimate vs charge — catalog estimate, then the reported ${nodeGatewayLabel} charge${priced ? "" : " (no live rate was available before the run)"}`
        : runtime?.quoteError
          ? `${runtime.quoteError} — click to ${isUnpriced ? "re-check" : "retry"}`
          : runtime?.quoteBasis ? `${runtime.quoteBasis}${usdEquivalent != null ? ` · USD equivalent uses your profile rate of ${formatUsd(nodeProfile?.usdPerCredit ?? 0)} per credit` : ""}` : (nodeGateway === "a2e" ? "Estimate from A2E's published credit rates" : "Estimate from Cheap.dev's live USD price catalog and billing unit")}
    >
      {quoting ? <Loader2 size={11} className="shrink-0 animate-spin" /> : nodeGateway === "a2e" ? <Coins size={11} className="shrink-0" /> : <DollarSign size={11} className="shrink-0" />}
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
  const node = useStore((state) => state.nodes.find((item) => item.id === id));
  const keyProfiles = useKeyProfiles();
  const profileMissing = !!node?.data?.apiKeyProfileId && !keyProfiles.some((profile) => profile.id === node.data.apiKeyProfileId);
  if (profileMissing || !runtime?.quoteBasis || runtime.quoteError) return null;
  return (
    <span className="block w-full truncate px-0.5 font-mono text-[9px] tabular-nums leading-tight text-mute" title={runtime.quoteBasis}>
      {runtime.quoteBasis}
    </span>
  );
}
