import { useStore } from "./store";
import type { FlowNode } from "./types";

/**
 * Reset a workflow: empty everything it produced or was given, keep everything it *is*.
 *
 * The distinction matters because the two are stored in the same places. A node's settings live in
 * `params`, and so does a prompt typed into a port's inline box. A media node's appearance and
 * position live next to its `items`. Clearing "the media" is therefore a per-node decision, not a
 * blanket wipe — and it must not touch edges at all, because the shape of the graph is the expensive
 * part of a build.
 *
 * What a reset empties:
 *   · prompt / parser text            the words
 *   · media node items                the uploaded or pasted files
 *   · node results                    every image, video and audio a run produced, plus its runtime
 *   · manual URLs on input ports      links pasted into a port instead of wired
 *
 * What it keeps:
 *   · model choice, every parameter, toggles, advanced JSON   the node's settings
 *   · every edge, handle index and connection order           the shape
 *   · positions, sizes, colours, titles, notes, group frames  the layout
 *
 * Runtime is cleared for *every* node rather than only for node types that hold text, so a stale
 * "3 outputs" or a red error from a previous run cannot survive into the next one and mislead.
 */
export interface ResetSummary {
  prompts: number;
  parsers: number;
  media: number;
  manualUrls: number;
  results: number;
}

/** How much is there to clear? Drives whether the action is offered at all, and how it is worded. */
export function resetSize(nodes = useStore.getState().nodes, runtime = useStore.getState().runtime): number {
  let n = 0;
  for (const node of nodes) {
    if (node.type === "prompt" || node.type === "parser") {
      if (String(node.data.text ?? "").trim()) n++;
    }
    if (node.type === "media" || node.type === "character") n += (node.data.items ?? []).length;
    if (node.type === "model") {
      n += Object.values(node.data.manual ?? {}).filter((v) => String(v ?? "").trim()).length;
    }
  }
  n += Object.values(runtime).filter((r) => (r?.results?.length ?? 0) > 0).length;
  return n;
}

const emptyManual = (manual: Record<string, any> | undefined) =>
  manual ? Object.fromEntries(Object.keys(manual).map((k) => [k, ""])) : {};

/**
 * Clear the produced and provided media across the whole workflow.
 *
 * One store write, so it is a single undo step: a reset that takes four clicks to undo is a reset
 * nobody dares press. Returns what was removed, for the toast.
 */
export function resetWorkflow(): ResetSummary {
  const S = useStore.getState();
  const runtime = S.runtime;
  const summary: ResetSummary = { prompts: 0, parsers: 0, media: 0, manualUrls: 0, results: 0 };

  const nodes: FlowNode[] = S.nodes.map((node) => {
    switch (node.type) {
      case "prompt":
      case "parser": {
        if (!String(node.data.text ?? "").trim()) return node;
        if (node.type === "prompt") summary.prompts++;
        else summary.parsers++;
        // `parse` is kept: it records how the paste was split (separator, numbering), which is a
        // setting. Only the text it was applied to goes.
        return { ...node, data: { ...node.data, text: "" } };
      }
      case "media":
      case "character": {
        const items = node.data.items ?? [];
        if (!items.length) return node;
        summary.media += items.length;
        return { ...node, data: { ...node.data, items: [] } };
      }
      case "model": {
        const manual = node.data.manual ?? {};
        const filled = Object.values(manual).filter((v) => String(v ?? "").trim());
        if (!filled.length) return node;
        summary.manualUrls += filled.length;
        return { ...node, data: { ...node.data, manual: emptyManual(manual) } };
      }
      default:
        return node;
    }
  });

  // Runtime is rebuilt blank rather than emptied: the quote is a property of the settings, which
  // survive a reset, so re-estimating after every reset would be busywork. Results and statuses are
  // not — those describe a run that no longer applies.
  const fresh: typeof runtime = {};
  for (const id of Object.keys(runtime)) {
    const q = runtime[id]?.quote;
    const previous = runtime[id];
    if ((previous?.results?.length ?? 0) > 0) summary.results++;
    if (q != null) fresh[id] = { status: "idle", quote: q, quoteBasis: previous?.quoteBasis };
  }

  // snapshot() before the write, so the whole reset is one undo step. Without it `set` bypassed
  // history entirely and the button became irreversible the moment it was pressed — the worst
  // property for the one control that destroys work.
  S.snapshot("reset");
  S.set({ nodes, runtime: fresh });
  S.addLog("Reset", "ok", describeReset(summary));
  S.toast(describeReset(summary), "ok");
  return summary;
}

export function describeReset(s: ResetSummary): string {
  const bits: string[] = [];
  const text = s.prompts + s.parsers;
  if (text) bits.push(`${text} prompt${text > 1 ? "s" : ""}`);
  if (s.media) bits.push(`${s.media} file${s.media > 1 ? "s" : ""}`);
  if (s.manualUrls) bits.push(`${s.manualUrls} pasted link${s.manualUrls > 1 ? "s" : ""}`);
  if (s.results) bits.push(`${s.results} result${s.results > 1 ? "s" : ""}`);
  return bits.length
    ? `Reset — cleared ${bits.join(", ")}. Connections and settings kept.`
    : "Nothing to reset — no prompts, files or results.";
}
