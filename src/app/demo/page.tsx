"use client";

import Link from "next/link";
import { useStore } from "@/lib/store";
import { DEMO_PRESETS, emptyWorkflow, presetFromSearch, type DemoPreset } from "@/lib/demo-presets";
import { setActualOutputs } from "@/lib/demoRun";
import { setPendingSetup } from "@/lib/pendingSetup";
import { DemoCanvas } from "@/components/DemoCanvasLoader";

/**
 * The interactive demo: the real canvas, no sign-up required. Runs here are
 * simulated — the pipeline animates on real timings and lands sample outputs,
 * and no live API requests are sent. The preset chain is locked in place so it stays
 * intact and runnable; visitors add and connect their own nodes around it.
 * Everything here is local to the browser; without a session, cloud sync is a
 * silent no-op (sync.pushWorkflow returns false when signed out).
 *
 * Loading is a progress experience, not a promise — staged copy, Retry, and a
 * sample fallback live in components/DemoCanvasLoader. `?setup=<id>` deep links
 * are handed to the canvas through the pendingSetup slot (set here during
 * render, before the lazily imported canvas mounts) so they survive both a
 * slow first load and a retry: the slot is only taken when the canvas actually
 * mounts, after its boot has restored the saved graph.
 *
 * The banners are laid out in normal flow ABOVE the canvas (flex column), not
 * overlaid on top of it — an absolute banner sat on the app's top bar, making
 * the header unreadable and swallowing clicks on the panel-collapse buttons.
 */
export default function DemoPage() {
  /**
   * Queue a `?setup=` deep link BEFORE the canvas mounts. App consumes the slot
   * in an effect after its module-level boot has restored the saved graph — so
   * the deep-linked preset always wins, without racing that boot, and a retry
   * that remounts the canvas re-applies it. Preset buttons below load
   * directly: by then the canvas is already up.
   */
  if (typeof window !== "undefined") {
    const deepLink = presetFromSearch(window.location.search);
    if (deepLink) setPendingSetup(deepLink.id);
  }

  /** Load a preset exactly like its button does. */
  const loadPreset = (p: DemoPreset) => {
    const S = useStore.getState();
    if (!S.load(p.build())) return;
    setActualOutputs(p.outputs ?? null);
    S.toast(
      p.outputs
        ? `Loaded “${p.name}” — runs land this workflow's actual model outputs`
        : `Loaded “${p.name}” — sample media is on the nodes`,
      "ok",
    );
  };

  return (
    <div className="flex h-screen h-dvh w-full flex-col overflow-hidden">
      {/* banner: identity, way home, and route to the real canvas */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent/30 bg-accent/10 px-4 py-2">
        <Link href="/" className="flex items-center gap-1 text-[11px] font-medium text-mute transition hover:text-ink">
          ← Home
        </Link>
        <span className="flex-1 text-center text-xs font-semibold text-ink">
          Demo canvas — add nodes, connect them, press Run. No account needed.
        </span>
        <span className="hidden text-[11px] text-mute lg:inline">
          Runs here are simulated and do not call the API. Real generations in the canvas use the balance of your selected API provider.
        </span>
        <a
          href="/dashboard"
          className="rounded-md bg-accent px-2.5 py-1 text-[11px] font-semibold text-white transition hover:opacity-90"
        >
          Open your canvas
        </a>
      </div>

      {/* setup demos: one click loads prompts + sample media onto the nodes */}
      <div className="flex shrink-0 flex-wrap items-center justify-center gap-1.5 border-b border-line bg-panel2/95 px-4 py-1.5">
        <span className="mr-1 text-[10px] uppercase tracking-wider text-mute">Load a setup</span>
        {DEMO_PRESETS.map((p) => (
          <button
            key={p.id}
            title={p.desc}
            onClick={() => loadPreset(p)}
            className="rounded-md border border-line bg-panel px-2.5 py-1 text-[11px] text-ink transition hover:border-accent hover:text-accent"
          >
            {p.name}
          </button>
        ))}
        <button
          title="Start with an empty canvas"
          onClick={() => {
            const S = useStore.getState();
            if (!S.load(emptyWorkflow())) return;
            setActualOutputs(null);
            S.toast("Empty canvas", "info");
          }}
          className="rounded-md border border-line bg-panel px-2.5 py-1 text-[11px] text-mute transition hover:border-accent hover:text-accent"
        >
          Empty canvas
        </button>
      </div>

      {/* the canvas takes exactly the remaining space */}
      <div className="min-h-0 flex-1">
        <DemoCanvas />
      </div>
    </div>
  );
}
