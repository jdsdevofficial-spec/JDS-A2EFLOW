import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";

/**
 * The ✨ Enhance button used beside prompt boxes. Clicking runs the handler to
 * completion; the handler owns gating (key modal, demo notice) and toasts, this
 * component only owns the busy spinner and the re-click guard.
 */
export function EnhanceButton({ onClick, title }: { onClick: () => Promise<void> | void; title?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="nodrag inline-flex items-center gap-1 rounded border border-line bg-panel px-1.5 py-0.5 text-[10px] text-mute transition hover:border-accent hover:text-accent disabled:opacity-50"
      title={title ?? "Rewrite this prompt with the selected API's prompt enhancer"}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void Promise.resolve(onClick()).finally(() => setBusy(false));
      }}
    >
      {busy ? <Loader2 size={10} className="animate-spin" /> : <Sparkles size={10} />}
      {busy ? "Enhancing…" : "Enhance"}
    </button>
  );
}
