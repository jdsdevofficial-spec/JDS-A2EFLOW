import { useEffect, useId, useMemo, useRef, useState } from "react";
import { apiGateway, auth } from "../lib/api";
import { Boxes, ChevronDown, CornerDownRight, Layers, Play, Workflow } from "lucide-react";
import { nodeLabel, useStore } from "../lib/store";
import { canvasGroups, finishedOf, planRun, scopeEstimate } from "../lib/groupRun";
import { runNodes, stopAll } from "../lib/engine";
import { quoteNode } from "../lib/quote";
import { isDemoRoute } from "../lib/demoMode";
import { viability } from "../lib/dormant";
import { Btn, cx } from "./ui";
import { creditsToUsdAtRate, formatEstimate, formatUsd } from "../lib/usdPricing";
import { credentialForProfile, listKeyProfiles } from "../lib/keyProfiles";
import { useKeyProfiles } from "./useKeyProfiles";

/**
 * Which part of the workflow this run covers.
 *
 * Asked for as "run node group 1 only, group 1 and 2, run the whole workflow". A group is a frame, the
 * same thing the canvas colours connections by, so the list here and the frames on screen cannot
 * disagree about what a group is.
 *
 * The scope is shown **before** the run, with the numbers that decide whether to press it: how many
 * nodes it covers, and what they cost. That is why this is a menu rather than a second button — the
 * question "what will this spend" has to be answerable without starting anything.
 *
 * Every entry states what it leaves out. A scope that silently drops eight nodes is how "I ran group 1
 * and nothing happened" becomes a support question; "8 nodes not included" is the answer, in advance.
 */
export function RunScope() {
  const nodes = useStore((s) => s.nodes);
  const edges = useStore((s) => s.edges);
  const runtime = useStore((s) => s.runtime);
  const keyProfiles = useKeyProfiles();
  const defaultQuoteUnit = apiGateway(auth.baseUrl) === "a2e" ? "credits" as const : "usd" as const;
  const formatTotal = (value: number, unit: "usd" | "credits") => formatEstimate(value, unit);
  const nodeGateway = (id: string) => {
    const node = nodes.find((item) => item.id === id);
    const profile = node?.data?.apiKeyProfileId ? credentialForProfile(node.data.apiKeyProfileId) : null;
    return apiGateway(profile?.baseUrl ?? auth.baseUrl);
  };
  const settings = useStore((s) => s.settings);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  /** A press that hit the unknown-rate gate: the run it wants, held for confirmation. */
  const [confirm, setConfirm] = useState<{ ids: string[]; label: string; redo: boolean; real: string[] } | null>(null);
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const runRequestHandler = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => menuRef.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
      setConfirm(null);
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const groups = useMemo(() => canvasGroups(nodes), [nodes]);
  // A frame that was deleted cannot stay picked; drop it rather than plan a run of nothing.
  const live = picked.filter((id) => groups.some((g) => g.id === id));
  // Viability is the same judgement the executor makes before it sends anything: a required port with
  // nothing behind it. Asking it here means the menu can refuse to promise a node that would be
  // skipped on the press.
  const viable = useMemo(() => {
    const v = viability(nodes, edges, runtime);
    return (id: string) => v.get(id) ?? { ok: true };
  }, [nodes, edges, runtime]);
  const plan = useMemo(() => planRun(nodes, edges, "group", live, viable), [nodes, edges, live, viable]);
  const everything = useMemo(() => planRun(nodes, edges, "everything", [], viable), [nodes, edges, viable]);
  const estimate = (ids: string[]) => {
    const result = scopeEstimate(ids, (id) => runtime[id]?.quote);
    const units = new Set(ids.filter((id) => typeof runtime[id]?.quote === "number").map((id) => runtime[id]?.quoteUnit ?? defaultQuoteUnit));
    // Never add USD and A2E credits together into a meaningless single total.
    return units.size > 1 ? { ...result, total: undefined } : result;
  };
  const estimateLabel = (ids: string[]) => {
    const sums = { usd: 0, credits: 0, creditUsdEquivalent: 0 };
    for (const id of ids) {
      const item = runtime[id];
      const unit = item?.quoteUnit ?? defaultQuoteUnit;
      if (unit === "usd") sums.usd += item?.quote ?? 0;
      if (unit === "credits" && typeof item?.quote === "number") {
        sums.credits += item.quote;
        const profileId = nodes.find((node) => node.id === id)?.data?.apiKeyProfileId;
        const rate = keyProfiles.find((profile) => profile.id === profileId)?.usdPerCredit;
        sums.creditUsdEquivalent += creditsToUsdAtRate(item.quote, rate) ?? 0;
      }
    }
    const usd = sums.usd + sums.creditUsdEquivalent;
    const labels = [
      usd > 0 ? `≈ ${formatUsd(usd)}${sums.creditUsdEquivalent > 0 ? " (incl. credit equivalent)" : ""}` : "",
      sums.credits > 0 ? `≈ ${formatTotal(sums.credits, "credits")}` : "",
    ];
    return labels.filter(Boolean).join(" + ") || "—";
  };
  // A node with a result to show is one this run will keep — the executor reuses it, so it is not
  // work and must not be counted as work.
  const isDone = (id: string) => {
    const r = runtime[id];
    return !!r && r.status === "done" && !!r.results?.length;
  };
  /**
   * What pressing this scope actually does: how many requests, how many reused, how many refused.
   *
   * Three buckets, because a scope's real cost is only the first one. Everything else is either work
   * that already exists or work that cannot happen.
   */
  const split = (ids: string[]) => {
    const { willRun, reuse } = finishedOf(ids, isDone);
    const blocked = willRun.filter((id) => !viable(id).ok);
    return { willRun: willRun.filter((id) => viable(id).ok), reuse, blocked };
  };
  /** Cost is what will be *sent*. A reused node costs nothing, so it is not in the sum. */
  const willCost = (ids: string[]) => estimate(split(ids).willRun);
  /** Redo re-runs finished nodes too — its price is every viable node, not just the unfinished ones. */
  const redoCost = (ids: string[]) => estimate(ids.filter((id) => viable(id).ok));
  /** "5 to run (1 retry) · 10 reused" — never just a total, which would hide either half. */
  const shape = (ids: string[]) => {
    const s2 = split(ids);
    const retries = s2.willRun.filter(
      (id) => runtime[id]?.status === "error" || runtime[id]?.interruptedAt,
    ).length;
    const parts = [`${s2.willRun.length} to run${retries ? ` (${retries} retry)` : ""}`];
    if (s2.reuse.length) parts.push(`${s2.reuse.length} reused`);
    if (s2.blocked.length) parts.push(`${s2.blocked.length} missing an input`);
    return parts.join(" · ");
  };
  // A blocked node is skipped by the executor, so it is not part of the bill either.
  const all = redoCost(everything.ids);

  /**
   * `redo` is the one distinction that has to survive the refactor: the big **Run workflow** button
   * redoes everything, including nodes that already have a result — that is what "run the workflow"
   * has always meant, and silently changing it to "run only what is missing" would leave a user
   * pressing it again and again on a finished canvas and getting nothing. Every *scoped* entry keeps
   * what is finished, because choosing a scope means "bring this part up to date".
   */
  /** The press itself: send, then report. Reached only after every gate in `go` has passed. */
  const execute = async (ids: string[], label: string, redo: boolean, real: string[]) => {
    setOpen(false);
    setConfirm(null);
    await runNodes(ids, false, real);
    const runtime = useStore.getState().runtime;
    const bad = ids.filter((i) => runtime[i]?.status === "error").length;
    const partial = ids.map((id) => runtime[id]).filter((state) => !!state?.failedOutputs?.length);
    const failedOutputs = partial.reduce((count, state) => count + (state.failedOutputs?.length ?? 0), 0);
    const totalOutputs = partial.reduce((count, state) => count + (state.totalOutputs ?? state.failedOutputs?.length ?? 0), 0);
    const message = bad
      ? `${label} — ${bad} node${bad === 1 ? "" : "s"} failed${partial.length ? `; ${partial.length} returned partial outputs (${failedOutputs}/${totalOutputs} tasks failed)` : ""}`
      : partial.length
        ? `${label} finished with partial outputs — ${partial.length} node${partial.length === 1 ? "" : "s"}, ${failedOutputs}/${totalOutputs} tasks failed`
        : `${label} finished — ${ids.length} node${ids.length > 1 ? "s" : ""}`;
    useStore.getState().toast(message, bad ? "err" : partial.length ? "info" : "ok");
  };

  /** Select the scope's nodes so the execution path is visible on the canvas before the press. */
  const highlight = (ids: string[]) => {
    const pickedIds = new Set(ids);
    useStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: pickedIds.has(n.id) })) }));
    useStore.getState().toast(`Execution path highlighted — ${ids.length} node${ids.length > 1 ? "s" : ""} selected`, "info");
  };

  /**
   * Every gate before anything is sent: key, empty scope, nothing-to-do, the
   * spend ceiling, and the unknown-rate confirmation. The menu stays open for
   * the confirmation — "which nodes have no price?" must be answerable on the
   * same screen as the button that would send them.
   */
  const go = async (ids: string[], label: string, redo = false) => {
    const S = useStore.getState();
    if (!S.apiKeySet && listKeyProfiles().length === 0 && !isDemoRoute()) { S.set({ modal: "key" }); setOpen(false); return; }
    if (!ids.length) { S.toast("Nothing in that scope to run.", "info"); setOpen(false); return; }
    const real = redo ? ids.filter((id) => viable(id).ok) : split(ids).willRun;
    if (!real.length) {
      const n = ids.length;
      S.toast(`Nothing to run — ${n === 1 ? "that node is" : `all ${n} nodes are`} already finished. Use Run workflow to redo ${n === 1 ? "it" : "them"}.`, "info");
      setOpen(false);
      return;
    }
    const missingProfiles = real.filter((id) => {
      const profileId = nodes.find((node) => node.id === id)?.data?.apiKeyProfileId;
      return !!profileId && !credentialForProfile(profileId)?.apiKey;
    });
    if (missingProfiles.length) {
      S.toast(`Run not sent — ${missingProfiles.length} node${missingProfiles.length === 1 ? " has" : "s have"} a missing API key profile. Choose another profile in the Inspector or restore it in API token settings.`, "err");
      setOpen(false);
      return;
    }
    const a2eNodes = real.filter((id) => nodeGateway(id) === "a2e");
    if (a2eNodes.length) await Promise.all(a2eNodes.map((id) => quoteNode(id, { silent: true })));
    const e = estimate(real);
    const a2eUnpriced = a2eNodes.filter((id) => useStore.getState().runtime[id]?.quoteUnit !== "credits");
    if (a2eUnpriced.length > 0) {
      S.toast(`A2E run not sent: ${a2eUnpriced.length} node${a2eUnpriced.length === 1 ? "" : "s"} lack an exact published credit-rate match. Use only priced model variants or switch that node's API key profile explicitly.`, "err");
      setOpen(false);
      return;
    }
    // Enforce the USD ceiling only against provider USD quotes. User-entered credit
    // equivalents are informational and are not included in the budget total.
    const ceiling = S.settings.maxRunBudgetUsd ?? 0;
    const knownUsd = real.reduce((sum, id) => {
      const item = runtime[id];
      return sum + ((item?.quoteUnit ?? defaultQuoteUnit) === "usd" && typeof item?.quote === "number" ? item.quote : 0);
    }, 0);
    const hasCheapDevNode = real.some((id) => nodeGateway(id) === "cheapdev");
    if (hasCheapDevNode && ceiling > 0 && knownUsd > ceiling) {
      S.toast(`≈ ${formatUsd(knownUsd)} in Cheap.dev USD estimates would exceed your ${formatUsd(ceiling)} per-run budget. Raise it in Canvas → Settings.`, "err");
      setOpen(false);
      return;
    }
    if (e.unpriced > 0) {
      setConfirm({ ids, label, redo, real });
      setOpen(true);
      return;
    }
    void execute(ids, label, redo, real);
  };

  runRequestHandler.current = () => { void go(everything.ids, "Workflow", true); };
  useEffect(() => {
    const onRunRequest = () => runRequestHandler.current?.();
    window.addEventListener("workflow-run-request", onRunRequest);
    return () => window.removeEventListener("workflow-run-request", onRunRequest);
  }, []);

  /**
   * A price for what will actually be sent.
   *
   * "≈ $0.00" beside "3 missing an input" is true and useless: it reads as "this run is free" when the
   * truth is "this run sends nothing". When there is no work, say that instead of pricing it.
   */
  const money = (e: ReturnType<typeof estimate>, ids: string[]) =>
    e.priced + e.unpriced === 0 ? "nothing to send" : e.unpriced ? `${e.unpriced} unpriced` : estimateLabel(ids);

  /** One row in the menu: a scope, what it covers, what it costs, what it leaves out. */
  const Row = ({ icon, title, sub, ids, cost, onPress, disabled }: { icon: React.ReactNode; title: string; sub: string; ids: string[]; cost?: ReturnType<typeof estimate>; onPress: () => void; disabled?: boolean }) => {
    const e = cost ?? willCost(ids);
    return (
      <button
        className={cx("flex w-full items-start gap-2 px-2.5 py-2 text-left transition hover:bg-panel2", disabled && "cursor-not-allowed opacity-40 hover:bg-transparent")}
        disabled={disabled}
        onClick={onPress}
      >
        <span className="mt-0.5 text-mute">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[11px] font-semibold text-ink">{title}</span>
          <span className="block truncate text-[10px] text-mute">{sub}</span>
          <span className="mt-0.5 block font-mono text-[9px] text-mute/80">
            {shape(ids)} · {money(e, ids)}
            {e.unpriced ? " · press Estimate first" : ""}
          </span>
        </span>
      </button>
    );
  };

  return (
    <div className="relative">
      <div className="flex items-stretch">
        <Btn variant="primary" className="rounded-r-none" onClick={() => go(everything.ids, "Run workflow", true)} disabled={!everything.ids.length} title="Re-run every model node on the canvas — including ones that already finished">
          <Play size={12} fill="currentColor" /> <span className="hidden sm:inline">Run workflow</span><span className="sm:hidden">Run</span>
          {/* The label carries the two numbers the press is judged on: how much work, how much money. */}
          <span className="a2e-run-detail ml-1 hidden font-mono text-[10px] opacity-80 min-[1701px]:inline">
            · {everything.ids.length} {everything.ids.length === 1 ? "node" : "nodes"} ·{" "}
            {all.unpriced ? `${all.unpriced} unpriced` : estimateLabel(everything.ids)}
          </span>
        </Btn>
        <Btn
          variant="primary"
          className="rounded-l-none border-l border-black/20 px-1.5"
          onClick={(e) => { triggerRef.current = e.currentTarget; setOpen((v) => !v); }}
          title="Run only some groups, or a group and what follows it"
          aria-label="Choose a workflow run scope"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={menuId}
        >
          <ChevronDown size={13} />
        </Btn>
      </div>

      {open && (
        <>
          <div className="fixed inset-0 z-40" aria-hidden="true" onClick={() => { setOpen(false); setConfirm(null); }} />
          <div id={menuId} ref={menuRef} role="dialog" aria-label="Workflow run scope" className="absolute right-0 z-50 mt-1 max-h-[min(75vh,600px)] w-[min(330px,calc(100vw-16px))] overflow-y-auto rounded-xl border border-line bg-panel shadow-2xl">
            <div className="border-b border-line px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wider text-mute">Run scope</div>
            {confirm ? (
              (() => {
                const e = estimate(confirm.real);
                const unpricedIds = confirm.real.filter((id) => typeof runtime[id]?.quote !== "number");
                const knownUsd = confirm.real.reduce((sum, id) => sum + ((runtime[id]?.quoteUnit ?? defaultQuoteUnit) === "usd" ? runtime[id]?.quote ?? 0 : 0), 0);
                const pricedLabel = estimateLabel(confirm.real.filter((id) => typeof runtime[id]?.quote === "number"));
                const ceiling = settings.maxRunBudgetUsd ?? 0;
                return (
                  <div className="p-2.5" role="group" aria-label="Confirm run with unknown rates">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-warn">Confirm run · unknown rates</div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-ink">
                      {confirm.real.length} to run · {split(confirm.ids).reuse.length} reused ·{" "}
                      {confirm.real.length - unpricedIds.length} priced {pricedLabel} ·{" "}
                      <span className="font-semibold text-warn">{e.unpriced} with no live rate</span>
                    </p>
                    <div className="mt-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 p-1.5 text-[10px] leading-relaxed text-amber-200">
                      <b>Rate unknown:</b> The selected provider handles billing, but A2E Flow has no verified price to show before these requests run. Check the relevant provider&apos;s current pricing.
                      <ul className="mt-1 space-y-0.5">
                        {unpricedIds.slice(0, 5).map((id) => {
                          const n = nodes.find((x) => x.id === id);
                          return <li key={id} className="truncate">· {n ? n.data.title || nodeLabel(n) : id}</li>;
                        })}
                      </ul>
                      {unpricedIds.length > 5 && <div className="opacity-80">· and {unpricedIds.length - 5} more</div>}
                    </div>
                    {ceiling > 0 && confirm.real.some((id) => nodeGateway(id) === "cheapdev") && (
                      <p className="mt-1.5 text-[10px] leading-relaxed text-mute">
                        Your {formatUsd(ceiling)} per-run budget: known Cheap.dev USD estimates total {formatUsd(knownUsd)} —
                        unknown rates are not covered by any ceiling.
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Btn variant="subtle" size="sm" onClick={() => { setConfirm(null); setOpen(false); }}>Cancel</Btn>
                      <Btn variant="ghost" size="sm" onClick={() => highlight(confirm.real)}>Highlight path</Btn>
                      <Btn variant="primary" size="sm" className="ml-auto" onClick={() => void execute(confirm.ids, confirm.label, confirm.redo, confirm.real)}>
                        Run anyway · {confirm.real.length} node{confirm.real.length > 1 ? "s" : ""}
                      </Btn>
                    </div>
                  </div>
                );
              })()
            ) : (
              <>
            <Row icon={<Workflow size={12} />} title="Everything · redo" sub="Every model node — including finished ones" ids={everything.ids} cost={redoCost(everything.ids)} onPress={() => go(everything.ids, "Run workflow", true)} />

            <div className="border-t border-line px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wider text-mute">
              One group {live.length > 1 ? `· ${live.length} picked` : ""}
            </div>
            {!groups.length && (
              <div className="px-2.5 pb-2 text-[10px] leading-relaxed text-mute">
                No groups yet. Draw a <b className="text-ink">Group frame</b> around nodes and it appears here — with everything it needs upstream included.
              </div>
            )}
            {groups.map((g, i) => {
              const one = planRun(nodes, edges, "group", [g.id]);
              const after = planRun(nodes, edges, "downstream", [g.id]);
              const pickedHere = live.includes(g.id);
              return (
                <div key={g.id} className={cx("border-t border-line/60", pickedHere && "bg-panel2/60")}>
                  <button
                    className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-panel2"
                    // Shift-click adds to the selection: "group 1 and 2" in one run, which is cheaper and
                    // easier to watch than two runs that each re-quote the same upstream.
                    onClick={() => setPicked((p) => (p.includes(g.id) ? p.filter((x) => x !== g.id) : [...p, g.id]))}
                    title="Add this group to the selection"
                  >
                    <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: g.color }} />
                    <span className="min-w-0 flex-1 truncate text-[11px]">{g.title || `Group ${i + 1}`}</span>
                    <span className="shrink-0 font-mono text-[9px] text-mute" title={`${split(one.ids).willRun.length} to run, ${split(one.ids).reuse.length} reused, ${split(one.ids).blocked.length} missing an input`}>{split(one.ids).willRun.length}/{one.ids.length}</span>
                    {pickedHere && <Layers size={10} className="shrink-0 text-accent" />}
                  </button>
                  <div className="flex gap-1 px-2.5 pb-1.5">
                    {/* The cost belongs on the thing you press, not one screen away: the whole point
                        of choosing a scope is that a group is cheaper than the workflow. */}
                    <button className="flex flex-1 items-center gap-1 rounded-md border border-line px-1.5 py-1 text-[9px] text-mute hover:text-ink" onClick={() => void go(one.ids, `Group “${g.title}”`)} disabled={!one.ids.length} title={`${shape(one.ids)} · ${money(willCost(one.ids), one.ids)}`}>
                      <Boxes size={9} /> This group · {money(willCost(one.ids), one.ids)}
                    </button>
                    <button className="flex flex-1 items-center gap-1 rounded-md border border-line px-1.5 py-1 text-[9px] text-mute hover:text-ink" onClick={() => void go(after.ids, `Group “${g.title}” and after`)} disabled={!after.ids.length} title="This group and everything it feeds">
                      <CornerDownRight size={9} /> and after · {money(willCost(after.ids), after.ids)}
                    </button>
                  </div>
                </div>
              );
            })}

            {live.length > 0 && (
              <div className="border-t border-line p-2">
                <Btn variant="subtle" className="w-full" onClick={() => void go(plan.ids, `Groups (${live.length})`)} disabled={!plan.ids.length}>
                  <Layers size={11} /> Run {live.length} picked group{live.length > 1 ? "s" : ""} together
                  <span className="ml-1 font-mono text-[9px] opacity-70">{plan.ids.length} nodes</span>
                </Btn>
                {plan.addedUpstream.length > 0 && (
                  <div className="mt-1 text-[9px] leading-relaxed text-mute">
                    Includes {plan.addedUpstream.length} node{plan.addedUpstream.length > 1 ? "s" : ""} upstream — an input that is missing cannot be priced, built or sent.
                  </div>
                )}
                {split(plan.ids).reuse.length > 0 && (
                  <div className="text-[9px] leading-relaxed text-mute">
                    {split(plan.ids).reuse.length} already finished — reused, not charged again. Press <b className="text-ink">Run workflow</b> to re-run everything from scratch.
                  </div>
                )}
                {split(plan.ids).blocked.length > 0 && (
                  <div className="mt-1 rounded-md border border-amber-500/30 bg-amber-500/10 p-1.5 text-[9px] leading-relaxed text-amber-200">
                    <div className="font-semibold">
                      {split(plan.ids).blocked.length} node{split(plan.ids).blocked.length > 1 ? "s" : ""} cannot run — an input is missing:
                    </div>
                    {split(plan.ids).blocked.slice(0, 4).map((id) => (
                      <div key={id} className="truncate opacity-90">
                        · {nodes.find((n) => n.id === id)?.data.title || id} — {viable(id).reason}
                      </div>
                    ))}
                    {split(plan.ids).blocked.length > 4 && <div className="opacity-70">· and {split(plan.ids).blocked.length - 4} more</div>}
                    <div className="mt-0.5 opacity-80">Wire the missing reference, or they are skipped. They are not charged.</div>
                  </div>
                )}
                {plan.removed.length > 0 && (
                  <div className="text-[9px] leading-relaxed text-mute">
                    {plan.removed.length} node{plan.removed.length > 1 ? "s" : ""} not included. They keep their results.
                  </div>
                )}
              </div>
            )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Stop button for a long run — kept here so the two live in one place and cannot drift. */
export function StopRun({ count }: { count: number }) {
  return (
    <Btn variant="danger" className="border border-red-500/40" onClick={stopAll}>
      <Play size={12} fill="currentColor" className="rotate-0" /> Stop ({count})
    </Btn>
  );
}
