"use client";

import { useEffect, useState } from "react";
import { KeyRound, Play, Wallet, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { isCheapDevBaseUrl, readAccountBalanceCache } from "@/lib/api";
import { useKeyProfiles } from "./useKeyProfiles";

/**
 * Post-sign-in setup checklist — the three things standing between a fresh
 * account and its first real generation: API token, prepaid balance, first run.
 * Shown on the signed-in canvas (never the demo), it completes itself as each
 * condition becomes true — the token from the store, the balance from the
 * probe's snapshot event, the first run from the store's run history — hides
 * when all three are done, and stays dismissed once the visitor says so.
 */

const DISMISS_KEY = "a2e-flow:first-run-checklist";

export function FirstRunChecklist() {
  const apiKeySet = useStore((s) => s.apiKeySet);
  const keyProfiles = useKeyProfiles();
  const hasAnyKey = apiKeySet || keyProfiles.some((profile) => !!profile.apiKey);
  const baseUrl = useStore((s) => s.baseUrl);
  const hasModel = useStore((s) => s.nodes.some((node) => node.type === "model"));
  const ranOnce = useStore((s) =>
    s.runSnapshots.some((r) => r.status === "done" || r.status === "partial"),
  );
  // Assume dismissed until localStorage is read in the effect — SSR and the
  // first paint must never flash the card at someone who closed it.
  const [dismissed, setDismissed] = useState(true);
  const [balanceOk, setBalanceOk] = useState(false);

  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
      setBalanceOk(!!readAccountBalanceCache(baseUrl));
    } catch {
      /* private mode — stay dismissed rather than nag without memory */
      setDismissed(true);
      return;
    }
    // Only a verified wallet snapshot for the currently selected API host counts.
    const onBalance = (event: Event) => {
      const snapshot = (event as CustomEvent<{ baseUrl?: string; balanceUsd?: number; coins?: number }>).detail;
      if (snapshot?.baseUrl !== baseUrl) return;
      setBalanceOk(Number.isFinite(snapshot.balanceUsd) || Number.isFinite(snapshot.coins));
    };
    const onCredentialsChanged = (event: Event) => {
      const identity = (event as CustomEvent<{ baseUrl?: string }>).detail;
      if (identity?.baseUrl !== baseUrl) return;
      // A balance is specific to the selected token. setApi clears the cached
      // snapshot whenever credentials change, including key-to-key on one host.
      setBalanceOk(false);
    };
    window.addEventListener("api-account-balance-updated", onBalance);
    window.addEventListener("api-account-credentials-changed", onCredentialsChanged);
    return () => {
      window.removeEventListener("api-account-balance-updated", onBalance);
      window.removeEventListener("api-account-credentials-changed", onCredentialsChanged);
    };
  }, [baseUrl, apiKeySet]);

  const items = [
    {
      done: hasAnyKey,
      icon: KeyRound,
      label: "Add an API token or key profile",
      hint: keyProfiles.length && !apiKeySet
        ? "A profile can run assigned nodes; add a default token to check the selected gateway balance"
        : apiKeySet
          ? "Your default token is ready; profiles can route individual nodes to other gateways"
          : isCheapDevBaseUrl(baseUrl) ? "cheap.dev/account/token → create one, then paste it here" : "Choose this gateway in API token settings, then paste its API token here",
      action: hasAnyKey ? null : { label: "Add token", run: () => useStore.getState().set({ modal: "key" }) },
    },
    {
      done: balanceOk,
      icon: Wallet,
      label: "Check your prepaid balance",
      hint: apiKeySet ? "shown in the top bar — generation bills against it" : "balance checks use the default API token for the selected gateway",
      action: apiKeySet
        ? { label: "Check balance", run: () => window.dispatchEvent(new window.Event("api-account-balance-refresh-request")) }
        : { label: "Set default token", run: () => useStore.getState().set({ modal: "key" }) },
    },
    {
      done: ranOnce,
      icon: Play,
      label: hasModel ? "Run your first workflow" : "Choose a starter workflow",
      hint: hasModel ? "review the scope and estimate before anything is sent" : "start with a template, then customize it before you run",
      action: hasModel
        ? { label: "Run workflow", run: () => window.dispatchEvent(new window.Event("workflow-run-request")) }
        : { label: "Choose template", run: () => useStore.getState().set({ modal: "templates" }) },
    },
  ];
  const allDone = items.every((i) => i.done);
  if (dismissed || allDone) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* private mode — the in-memory dismissal still holds for this session */
    }
    setDismissed(true);
  };

  return (
    <aside
      aria-label="Setup checklist"
      className="a2e-first-run-checklist absolute bottom-16 left-1/2 z-40 w-[min(24rem,calc(100%-2rem))] -translate-x-1/2 rounded-2xl border border-line bg-panel/95 p-4 shadow-[0_18px_60px_-16px_rgba(0,0,0,.7)] backdrop-blur"
    >
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-xs font-semibold uppercase tracking-wider text-mute">
          Finish setting up
        </h3>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss setup checklist"
          className="a2e-icon-btn rounded-md p-1 text-mute transition hover:bg-panel2 hover:text-ink"
        >
          <X size={13} />
        </button>
      </div>
      <ul className="mt-2.5 flex flex-col gap-2">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.label} className="flex items-start gap-2.5">
              <span
                aria-hidden="true"
                className={
                  item.done
                    ? "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-emerald-500/20 text-emerald-400"
                    : "mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border border-line text-mute"
                }
              >
                {item.done ? "✓" : <Icon size={10} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-[13px] leading-snug ${item.done ? "text-mute line-through" : "text-ink"}`}>
                  {item.label}
                </p>
                {!item.done && item.hint && (
                  <p className="mt-0.5 text-[11px] leading-snug text-mute">{item.hint}</p>
                )}
              </div>
              {!item.done && item.action && (
                <button
                  type="button"
                  onClick={item.action.run}
                  className="a2e-btn shrink-0 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-semibold text-white transition hover:opacity-90"
                >
                  {item.action.label}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
