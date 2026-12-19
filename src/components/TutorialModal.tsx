import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useStore } from "../lib/store";
import { markTutorialDone } from "../lib/onboarding";
import { isDemoRoute } from "../lib/demoMode";
import { Btn, cx } from "./ui";

/**
 * Guided first-visit tour — six fullscreen cards walking a canvas newcomer from an empty
 * head to a priced, running flow: Welcome → Prompt → Node → Wire → Run → Price.
 *
 * Completing or skipping it marks the browser established (localStorage + the store's
 * `newAccount` flag); if the browser still has
 * no API key, the key prompt opens right after so only one overlay is ever up.
 */

type Art = () => React.ReactElement;

const Card = ({ fill }: { fill: string }) => (
  <rect x="0" y="0" width="320" height="140" rx="14" fill={fill} />
);

const WelcomeArt: Art = () => (
  <svg viewBox="0 0 320 140" className="h-full w-full" aria-hidden="true">
    <Card fill="url(#g0)" />
    <defs>
      <linearGradient id="g0" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#312e81" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>
    </defs>
    <rect x="34" y="26" width="252" height="88" rx="10" fill="#0b1220" stroke="#475569" strokeDasharray="5 5" />
    <rect x="52" y="44" width="74" height="34" rx="7" fill="#1e293b" stroke="#8b5cf6" />
    <rect x="60" y="52" width="44" height="5" rx="2.5" fill="#a78bfa" />
    <rect x="60" y="62" width="30" height="5" rx="2.5" fill="#64748b" />
    <path d="M126 61 C 156 61, 156 61, 184 61" stroke="#38bdf8" strokeWidth="3" fill="none" />
    <circle cx="184" cy="61" r="5" fill="#38bdf8" />
    <rect x="192" y="44" width="74" height="34" rx="7" fill="#1e293b" stroke="#10b981" />
    <rect x="200" y="52" width="44" height="5" rx="2.5" fill="#6ee7b7" />
    <rect x="200" y="62" width="30" height="5" rx="2.5" fill="#64748b" />
    <path d="M256 20 l4 9 9 4 -9 4 -4 9 -4 -9 -9 -4 9 -4 z" fill="#fbbf24" />
    <path d="M40 96 l3 6 6 3 -6 3 -3 6 -3 -6 -6 -3 6 -3 z" fill="#f472b6" />
    <path d="M150 92 l14 14 m0 -14 l-14 14" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" opacity=".7" />
  </svg>
);

const PromptArt: Art = () => (
  <svg viewBox="0 0 320 140" className="h-full w-full" aria-hidden="true">
    <Card fill="url(#g1)" />
    <defs>
      <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#1e1b4b" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>
    </defs>
    <rect x="46" y="30" width="228" height="80" rx="10" fill="#0b1220" stroke="#8b5cf6" strokeWidth="2" />
    <circle cx="66" cy="46" r="5" fill="#8b5cf6" />
    <rect x="78" y="43" width="60" height="6" rx="3" fill="#c4b5fd" />
    <rect x="62" y="62" width="180" height="7" rx="3.5" fill="#94a3b8" />
    <rect x="62" y="76" width="150" height="7" rx="3.5" fill="#64748b" />
    <rect x="62" y="90" width="92" height="7" rx="3.5" fill="#475569" />
    <rect x="160" y="88" width="4" height="12" rx="2" fill="#fbbf24">
      <animate attributeName="opacity" values="1;0;1" dur="1.1s" repeatCount="indefinite" />
    </rect>
    <path d="M262 40 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 z" fill="#fbbf24" />
  </svg>
);

const NodeArt: Art = () => (
  <svg viewBox="0 0 320 140" className="h-full w-full" aria-hidden="true">
    <Card fill="url(#g2)" />
    <defs>
      <linearGradient id="g2" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#052e16" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>
    </defs>
    <g>
      <rect x="40" y="24" width="118" height="40" rx="8" fill="#0b1220" stroke="#10b981" strokeWidth="2" />
      <rect x="40" y="24" width="118" height="12" rx="8" fill="#10b981" opacity=".25" />
      <circle cx="152" cy="44" r="5" fill="#10b981" />
      <rect x="52" y="44" width="64" height="6" rx="3" fill="#6ee7b7" />
    </g>
    <g>
      <rect x="102" y="76" width="118" height="40" rx="8" fill="#0b1220" stroke="#8b5cf6" strokeWidth="2" />
      <rect x="102" y="76" width="118" height="12" rx="8" fill="#8b5cf6" opacity=".25" />
      <circle cx="214" cy="96" r="5" fill="#8b5cf6" />
      <rect x="114" y="96" width="64" height="6" rx="3" fill="#c4b5fd" />
    </g>
    <g>
      <rect x="176" y="24" width="104" height="40" rx="8" fill="#0b1220" stroke="#ec4899" strokeWidth="2" />
      <rect x="176" y="24" width="104" height="12" rx="8" fill="#ec4899" opacity=".25" />
      <rect x="188" y="44" width="56" height="6" rx="3" fill="#f9a8d4" />
    </g>
    <path d="M158 54 C 176 54, 176 66, 190 76" stroke="#94a3b8" strokeWidth="2.5" fill="none" strokeDasharray="4 4" />
  </svg>
);

const WireArt: Art = () => (
  <svg viewBox="0 0 320 140" className="h-full w-full" aria-hidden="true">
    <Card fill="url(#g3)" />
    <defs>
      <linearGradient id="g3" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#0c4a6e" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>
    </defs>
    <rect x="30" y="44" width="92" height="52" rx="9" fill="#0b1220" stroke="#38bdf8" strokeWidth="2" />
    <rect x="42" y="56" width="56" height="6" rx="3" fill="#7dd3fc" />
    <rect x="42" y="70" width="40" height="6" rx="3" fill="#64748b" />
    <circle cx="122" cy="70" r="7" fill="#38bdf8" />
    <rect x="198" y="44" width="92" height="52" rx="9" fill="#0b1220" stroke="#f59e0b" strokeWidth="2" />
    <rect x="210" y="56" width="56" height="6" rx="3" fill="#fcd34d" />
    <rect x="210" y="70" width="40" height="6" rx="3" fill="#64748b" />
    <circle cx="198" cy="70" r="7" fill="#0b1220" stroke="#f59e0b" strokeWidth="3" />
    <path d="M129 70 C 158 70, 168 70, 191 70" stroke="#fbbf24" strokeWidth="4" fill="none" strokeLinecap="round">
      <animate attributeName="stroke-dasharray" values="0 100; 70 100" dur="1.4s" repeatCount="indefinite" />
    </path>
    <path d="M160 34 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 z" fill="#e2e8f0" opacity=".8" />
    <text x="160" y="122" textAnchor="middle" fontSize="11" fill="#94a3b8" fontFamily="ui-sans-serif, system-ui">drag ● → ◐</text>
  </svg>
);

const RunArt: Art = () => (
  <svg viewBox="0 0 320 140" className="h-full w-full" aria-hidden="true">
    <Card fill="url(#g4)" />
    <defs>
      <linearGradient id="g4" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#14532d" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>
    </defs>
    <circle cx="160" cy="70" r="38" fill="#0b1220" stroke="#10b981" strokeWidth="3" />
    <path d="M149 52 L182 70 L149 88 Z" fill="#34d399" />
    <path d="M96 56 q -18 14 0 28" stroke="#6ee7b7" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".7" />
    <path d="M224 56 q 18 14 0 28" stroke="#6ee7b7" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".7" />
    <path d="M74 46 q -26 24 0 48" stroke="#34d399" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".35" />
    <path d="M246 46 q 26 24 0 48" stroke="#34d399" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".35" />
    <circle cx="232" cy="36" r="13" fill="#10b981" />
    <path d="M226 36 l4 4 8 -9" stroke="#052e16" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="58" y="106" width="204" height="14" rx="7" fill="#0b1220" />
    <rect x="62" y="110" width="120" height="6" rx="3" fill="#34d399" />
    <rect x="186" y="110" width="40" height="6" rx="3" fill="#475569" />
  </svg>
);

const PriceArt: Art = () => (
  <svg viewBox="0 0 320 140" className="h-full w-full" aria-hidden="true">
    <Card fill="url(#g5)" />
    <defs>
      <linearGradient id="g5" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#422006" />
        <stop offset="100%" stopColor="#0f172a" />
      </linearGradient>
    </defs>
    <rect x="44" y="30" width="122" height="80" rx="12" fill="#0b1220" stroke="#f59e0b" strokeWidth="2" />
    <circle cx="76" cy="56" r="13" fill="#f59e0b" />
    <text x="76" y="61" textAnchor="middle" fontSize="16" fontWeight="700" fill="#422006" fontFamily="ui-sans-serif, system-ui">$</text>
    <rect x="98" y="48" width="54" height="8" rx="4" fill="#fcd34d" />
    <rect x="98" y="62" width="38" height="6" rx="3" fill="#64748b" />
    <rect x="58" y="82" width="94" height="16" rx="8" fill="#052e16" />
    <text x="105" y="94" textAnchor="middle" fontSize="10" fill="#6ee7b7" fontFamily="ui-sans-serif, system-ui">live estimate</text>
    <g>
      <rect x="196" y="86" width="18" height="24" rx="4" fill="#34d399" opacity=".55" />
      <rect x="222" y="70" width="18" height="40" rx="4" fill="#34d399" opacity=".75" />
      <rect x="248" y="52" width="18" height="58" rx="4" fill="#34d399" />
      <path d="M198 60 L 228 46 L 256 34" stroke="#fbbf24" strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="256" cy="34" r="5" fill="#fbbf24" />
    </g>
  </svg>
);

interface Step {
  kicker: string;
  title: string;
  body: string;
  Art: Art;
}

const STEPS: Step[] = [
  {
    kicker: "Welcome to A2E Flow",
    title: "Your ideas, wired together.",
    body: "Turn a sentence into finished media — images, video, music — by chaining AI models across one canvas. Six quick stops and you'll be directing your first flow. Your canvas already has a starter flow waiting for you — prompts already written; edit one and press Run.",
    Art: WelcomeArt,
  },
  {
    kicker: "Step 1 of 5 · Prompt",
    title: "Start with words.",
    body: "Every flow begins in the Prompt node. Describe the shot, the product, the character — anything at all. One prompt can feed as many models as you like, so write it once and let the canvas do the rest.",
    Art: PromptArt,
  },
  {
    kicker: "Step 2 of 5 · Nodes",
    title: "Each block is an AI model.",
    body: "Flux paints images, Wan cuts video, Suno scores music. Drag models in from the sidebar or press Ctrl K to search all of them. Double-click a node to open its settings — resolution, style, references.",
    Art: NodeArt,
  },
  {
    kicker: "Step 3 of 5 · Wiring",
    title: "Connect the dots.",
    body: "Drag from a node's output dot into the next node's input — signals travel left to right: prompt → generator → editor. Changed your mind? Click a wire and press Delete.",
    Art: WireArt,
  },
  {
    kicker: "Step 4 of 5 · Run",
    title: "Press Run and watch it flow.",
    body: "Hit ▶ Run on any node and the chain executes left to right, with progress streaming into the Log tab. A node missing an input is skipped — you're never charged for skipped nodes.",
    Art: RunArt,
  },
  {
    kicker: "Step 5 of 5 · Live prices",
    title: "Dollars, before you commit.",
    body: "Every node carries a live USD estimate from Cheap.dev's price catalog before it runs, and the Log compares each estimate with the actual charge. No credits, no guessing — just the number.",
    Art: PriceArt,
  },
];

export function TutorialModal() {
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const last = i === STEPS.length - 1;

  const complete = () => {
    markTutorialDone();
    const S = useStore.getState();
    const wasNew = !!S.newAccount;
    S.set({ modal: null, newAccount: false });
    // First-timers still need their API token — hand off to the key prompt, but only
    // once this overlay is down and only if nothing else opened in the meantime.
    if (wasNew && !S.apiKeySet) {
      setTimeout(() => {
        const T = useStore.getState();
        if (!T.modal && !T.apiKeySet) T.set({ modal: "key" });
      }, 450);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && /input|textarea|select/i.test(el.tagName) || el?.isContentEditable) return;
      if (e.key === "ArrowRight") { e.preventDefault(); setI((v) => (v >= STEPS.length - 1 ? v : v + 1)); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); setI((v) => (v <= 0 ? v : v - 1)); }
      else if (e.key === "Escape") { e.preventDefault(); complete(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { Art } = step;
  // On the demo route the tour must never imply a real charge: the run step
  // says out loud that everything there is simulated.
  const demoNote =
    isDemoRoute() && step.kicker.includes("Run")
      ? " On the demo canvas every run is simulated — no API call, no charge."
      : "";
  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Welcome tour">
      <div className="w-full max-w-[680px] overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_24px_80px_-12px_rgba(0,0,0,.8)]">
        <div className="relative h-40 w-full overflow-hidden sm:h-48">
          <Art />
          <button
            type="button"
            onClick={complete}
            aria-label="Skip tutorial"
            className="absolute right-2 top-2 rounded-md border border-white/15 bg-black/40 p-1.5 text-white/70 transition hover:text-white"
          >
            <X size={14} />
          </button>
        </div>
        <div className="px-6 pb-5 pt-4">
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">{step.kicker}</div>
          <h2 className="mt-1 text-lg font-semibold leading-snug text-ink">{step.title}</h2>
                <p className="mt-1.5 min-h-[66px] text-[13px] leading-relaxed text-mute">{step.body}{demoNote}</p>

          <div className="mt-3 flex items-center gap-1.5" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
            {STEPS.map((s, idx) => (
              <button
                key={s.kicker}
                type="button"
                aria-label={`Go to step ${idx + 1}`}
                onClick={() => setI(idx)}
                className={cx(
                  "h-1.5 rounded-full transition-all",
                  idx === i ? "w-6 bg-accent" : idx < i ? "w-3 bg-accent/45" : "w-3 bg-line hover:bg-mute/50",
                )}
              />
            ))}
            <span className="ml-2 font-mono text-[10px] text-mute">{i + 1} / {STEPS.length}</span>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <Btn variant="ghost" size="sm" onClick={complete}>Skip tour</Btn>
            <span className="flex-1" />
            {i > 0 && (
              <Btn variant="subtle" size="sm" onClick={() => setI((v) => Math.max(0, v - 1))}>
                <ArrowLeft size={13} className="mr-1 inline" /> Back
              </Btn>
            )}
            <Btn variant="primary" size="sm" onClick={() => (last ? complete() : setI((v) => v + 1))}>
              {last ? "Start creating" : "Next"} <ArrowRight size={13} className="ml-1 inline" />
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
