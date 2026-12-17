"use client";
/**
 * The small running (marquee) banner on the landing hero promoting the
 * HappyWan showcase. Always visible; clicking anywhere on it opens the same
 * showcase modal the editor's "Showcase" pill opens — with the owner's real
 * 15-second 1080P output, labelled "Actual HappyWan model output" (never "sample").
 * The modal chunk loads lazily so the marketing page stays light.
 */
import { useEffect, useState, type ComponentType } from "react";
import { Sparkles } from "lucide-react";
import { useStore } from "../../lib/store";

/** Session-scoped flag so the landing modal opens once per tab/session. */
export const HAPPYWAN_LANDING_SESSION_KEY = "a2e-flow:landing-happywan-seen";

const MARQUEE = [
  "HappyWan just dropped — watch the 15-second 1080P actual HappyWan model output",
  "Five modes · 2–45 seconds · native audio",
  "Click to open the showcase →",
];

export function HappyWanBanner() {
  const modal = useStore((s) => s.modal);
  const [Showcase, setShowcase] = useState<ComponentType | null>(null);

  // Auto-open once per browser tab/session when `/` loads (separate from the
  // editor's localStorage flag so landing and canvas behave independently).
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(HAPPYWAN_LANDING_SESSION_KEY)) return;
      if (useStore.getState().modal) return;
      window.sessionStorage.setItem(HAPPYWAN_LANDING_SESSION_KEY, "1");
    } catch {
      return;
    }
    useStore.getState().set({ modal: "happywan" });
  }, []);

  useEffect(() => {
    if (modal !== "happywan") return;
    let alive = true;
    void import("./HappyWanShowcaseHost").then((m) => {
      if (alive) setShowcase(() => m.default as ComponentType);
    });
    return () => {
      alive = false;
    };
  }, [modal]);

  // First intent (hover/tap) warms the chunk so the click feels instant.
  const preload = () => {
    void import("./HappyWanShowcaseHost").then((m) =>
      setShowcase((cur: ComponentType | null) => cur ?? (m.default as ComponentType)),
    );
  };

  return (
    <>
      <button
        type="button"
        title="Open the HappyWan showcase"
        onClick={() => {
          preload();
          useStore.getState().set({ modal: "happywan" });
        }}
        onPointerEnter={preload}
        className="group relative z-10 flex w-full max-w-xl items-center gap-2 overflow-hidden rounded-full border border-accent/40 bg-accent/10 py-1 pl-1 pr-2 text-left transition hover:border-accent/60 hover:bg-accent/15"
      >
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white">
          <Sparkles className="h-3 w-3" aria-hidden />
          New
        </span>
        <span className="relative flex-1 overflow-hidden">
          <span className="a2e-marquee flex w-max">
            {[0, 1].map((half) => (
              <span
                key={half}
                aria-hidden={half === 1}
                className="flex items-center gap-6 whitespace-nowrap pr-6 text-[11px] font-medium text-ink"
              >
                {MARQUEE.map((t) => (
                  <span key={t} className="flex items-center gap-6">
                    <span>{t}</span>
                    <span aria-hidden className="text-accent">
                      ◆
                    </span>
                  </span>
                ))}
              </span>
            ))}
          </span>
        </span>
      </button>
      {modal === "happywan" && Showcase ? <Showcase /> : null}
    </>
  );
}
