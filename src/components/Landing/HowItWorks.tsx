import Link from "next/link";
import { TEMPLATES } from "@/lib/templates";

/**
 * The detailed instruction module for people new to node workflows — plain-language
 * primer, step-by-step instructions, vocabulary, and the "why won't it run" checklist.
 * Every claim here is checked against the real UI, and the template count is the
 * catalog's own — never a hardcoded number that can drift from it.
 */

/** Non-blank starter graphs in the catalog — the count the guide states. */
const STARTER_COUNT = TEMPLATES.filter((t) => t.id !== "blank").length;

const PRIMER = [
  {
    title: "A node is one step",
    body: "Every box on the board does exactly one job — write a prompt, make an image, animate it, speak a script, preview the result. That's it. A workflow is just several of these boxes."
  },
  {
    title: "A wire is the hand-off",
    body: "Drag from the dot on a node's right edge to a node on the left, and the output of one step becomes the fuel for the next. Wires are typed: an image output only connects to inputs that take images — the app won't let you wire nonsense.",
  },
  {
    title: "The canvas is your workbench",
    body: "Everything stays where you put it. Cheap.dev requests show live USD estimates when matched; direct A2E.ai requests use published credit rates only for exact supported variants, with other requests left unpriced."
  },
];

const STEPS: { n: number; title: string; do: string; happens: string; detail: string }[] = [
  {
    n: 1,
    title: "Connect an API gateway",
    do: "Open “API token” and choose Cheap.dev (default) or A2E.ai API if you already have A2E API access. Paste the token issued by that provider and test it.",
    happens: "Plaintext credentials stay in browser storage, are scoped by API host, and go only to the selected provider. Optional account backup sends an encrypted payload; the app never receives the keys in plaintext.",
    detail:
      "Each provider handles its own account and billing. Cheap.dev estimates use its live USD catalog; A2E.ai estimates use its published credit rates only for exact supported variants. Named profiles can optionally show a USD equivalent based on a rate you enter; it is not an official provider quote. Manage or revoke tokens with their issuing provider, or forget them in A2E Flow.",
  },
  {
    n: 2,
    title: "Open a template — or start empty",
    do: `Click “Templates” in the top bar. ${STARTER_COUNT} starter graphs cover the common jobs: image → video, text → image → video, multi-reference video, comparing video models, and a talking presenter.`,
    happens: "The graph loads with prompts already written and sensible settings — every part of it is yours to change. Or pick “Empty canvas” and build from scratch.",
    detail:
      "Templates are ordinary workflows: nothing is locked. Change models, rewire, delete anything. The demo canvas at /demo loads them with sample media attached so you can explore before signing up.",
  },
  {
    n: 3,
    title: "Add nodes from the library",
    do: "Drag from the left library onto the board. The top section is inputs & extras: Prompt, Image/Video/Audio sets, Parser, Preview, Note, Group frame. Below are the model and tool groups.",
    happens: "Each node opens with sane defaults for its model. The name bar tells you what it is; the body holds its settings.",
    detail:
      "Not sure what something is? Hover it — the library entries carry one-line descriptions. A Note node is a sticky note for your future self. A Group frame bundles nodes so they can be run as one unit.",
  },
  {
    n: 4,
    title: "Wire the steps together",
    do: "Drag from a node's right dot to the next node's left input. Prefer clicking? Double-click any input or output dot to toggle compatible nodes on or off — no dragging needed.",
    happens: "Wires carry media and text between steps: a prompt into a model, a generated image into a video model, audio into a talking photo. Inputs with a red * are required — the node won't run without them.",
    detail:
      "Each input shows what it accepts (text / image / video / audio) and how many it takes, with a live count like 2/10. Connected sources appear as chips you can disconnect with one click. A Parser node splits one block of text into many prompts and feeds them out one-by-one.",
  },
  {
    n: 5,
    title: "Write the prompts",
    do: "Type into a Prompt node and wire it into a model's prompt port — connecting a prompt node hides the model's inline prompt box so there's one clear source of truth.",
    happens: "Where the model publishes a text limit, a counter shows exactly what will be sent — wired text included — and warns before you cross it.",
    detail:
      "Prompts can state settings in plain words (“…, 9:16, 3 seconds”) — the app applies them to controls that fit the model and never overwrites a value you set by hand. Negative prompts live in each model's Advanced section.",
  },
  {
    n: 6,
    title: "Check the estimate before anything spends",
    do: "Look at the USD estimate and billing unit on each node, and at the USD total for a frame or the whole workflow.",
    happens: "Cheap.dev estimates use its live USD catalog and selected request settings. Direct A2E.ai estimates use the published credit rate only when the model and request match exactly; unsupported variants remain unpriced.",
    detail:
      "If the selected provider has no verified matching price and billing unit for a request, the node is marked unpriced and the run panel counts it separately — it never hides inside a total or receives a guessed amount. A2E estimates remain in provider credits; any displayed USD equivalent uses a per-profile rate entered by you."
  },
  {
    n: 7,
    title: "Run — one node, a frame, or everything",
    do: "Press the ▶ Run button on a node to run just that step (anything it needs runs first automatically), or “Run workflow” in the top bar for the whole graph.",
    happens: "Jobs run through your selected Cheap.dev or A2E.ai API, not in your browser — you can watch progress on the node, or close the tab and come back.",
    detail:
      "Group frames define run scopes: run one branch, chain several frames, or the entire canvas — each with its own pre-run cost total. The Log tab records every request and response for when something looks off.",
  },
  {
    n: 8,
    title: "Collect results — and keep the workflow",
    do: "Finished files appear on their node and in the Downloads shelf with previews. Wire them into the next step, or download them.",
    happens: "Workflows save automatically — to your browser, and to your account when signed in. Interrupted renders resume: reopen the page and the canvas reattaches to the task and shows the result when it lands.",
    detail:
      "Keyboard: F fits the graph to the view, ? opens the full shortcut list. Everything you build is exportable as a file you can re-import later.",
  },
];

const VOCAB = [
  ["Node", "one box = one step"],
  ["Wire", "output → input hand-off"],
  ["Port / handle", "the dot you drag from"],
  ["Run scope", "which nodes run together"],
  ["Parser", "one text block → many prompts"],
  ["Estimate vs charge", "estimate = app; charge = Cheap.dev USD balance"],
];

const WONT_RUN = [
  "No API token yet — choose a supported gateway and add its token before a live run.",
  "Insufficient provider balance — check the account for the API gateway you selected.",
  "A required input (red *) has nothing wired to it — the node names the missing port.",
  "A value the model rejects — duration, resolution or reference counts outside its range; the node says which and what it accepts.",
  "Prompt over the published limit — the counter turns amber before you send.",
];

export function HowItWorks() {
  return (
    <section id="how" className="relative z-10 flex w-full max-w-4xl scroll-mt-20 flex-col gap-8">
      <div className="text-center">
        <h2 className="text-2xl font-semibold">New to node workflows? Start here.</h2>
        <p className="mx-auto mt-1.5 max-w-[62ch] text-sm leading-relaxed text-mute">
          A node canvas looks busy and is actually simple. Here&apos;s the whole idea in
          plain words — then every step from empty canvas to finished video, in order.
        </p>
      </div>

      {/* the idea, in three sentences each */}
      <div className="grid gap-3 sm:grid-cols-3">
        {PRIMER.map((p) => (
          <div key={p.title} className="rounded-2xl border border-line bg-panel/80 p-5">
            <h3 className="text-sm font-semibold text-ink">{p.title}</h3>
            <p className="mt-2 text-xs leading-relaxed text-mute">{p.body}</p>
          </div>
        ))}
      </div>

      {/* the steps */}
      <ol className="flex flex-col gap-3">
        {STEPS.map((s) => (
          <li key={s.n} className="rounded-2xl border border-line bg-panel/80 p-5">
            <div className="flex items-start gap-3.5">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-white">
                {s.n}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-semibold text-ink">{s.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-mute">
                  <strong className="font-medium text-ink">What you do:</strong> {s.do}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-mute">
                  <strong className="font-medium text-ink">What happens:</strong> {s.happens}
                </p>
                <details className="group mt-2">
                  <summary className="cursor-pointer list-none text-xs font-medium text-accent">
                    The fine print
                    <span className="ml-1 inline-block transition group-open:rotate-90">›</span>
                  </summary>
                  <p className="mt-1.5 text-xs leading-relaxed text-mute">{s.detail}</p>
                </details>
              </div>
            </div>
          </li>
        ))}
      </ol>

      {/* vocabulary + troubleshooting side by side */}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-line bg-panel/80 p-5">
          <h3 className="text-sm font-semibold text-ink">Six words and you speak the UI</h3>
          <dl className="mt-3 space-y-1.5">
            {VOCAB.map(([k, v]) => (
              <div key={k} className="flex items-baseline gap-2 text-xs">
                <dt className="shrink-0 rounded bg-field px-1.5 py-0.5 font-semibold text-ink">{k}</dt>
                <dd className="text-mute">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-5">
          <h3 className="text-sm font-semibold text-ink">Why won&apos;t it run? Five usual suspects</h3>
          <ul className="mt-3 space-y-1.5">
            {WONT_RUN.map((w) => (
              <li key={w} className="flex items-start gap-2 text-xs leading-relaxed text-mute">
                <span className="mt-0.5 text-amber-400">▸</span> {w}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* practice CTA */}
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-accent/30 bg-accent/5 p-6 text-center">
        <p className="text-sm font-medium text-ink">
          Reading is nice. Dragging is knowing — practice on the demo canvas, no account needed.
        </p>
        <p className="text-xs text-mute">
          Tip: open “Load a setup” on the demo and pick one — a ready graph with prompts and
          sample media already on the nodes.
        </p>
        <Link
          href="/demo"
          className="mt-1 rounded-xl bg-accent px-6 py-2.5 text-sm font-semibold text-white shadow-[0_10px_36px_-8px_var(--c-accent)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0"
        >
          Open the demo canvas →
        </Link>
      </div>
    </section>
  );
}
