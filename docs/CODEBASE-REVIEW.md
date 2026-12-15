# A2E Flow — codebase review

Historical snapshot written after an earlier pass over `src/`. It predates the Cheap.dev migration; for current API, pricing and billing behavior, see [CHEAPDEV-MIGRATION.md](./CHEAPDEV-MIGRATION.md).

> **Point in time — not a live description.** The file counts, line counts and test numbers below are
> what the review found when it was written. They have moved since (the suite is now 19 files and
> 190 tests, and the canvas gained a gated build variant). Treat this as the reasoning behind the
> architecture, not as a status report.

## Shape of the codebase

| Area | Files | Lines | Verdict |
|---|---|---|---|
| `lib/registry/*` | 6 | ~1,100 | Clean. One `ModelDef` per model, fields/ports/build. |
| `lib/videoDurations.ts` | 1 | — | Current duration choices only; pricing moved to Cheap.dev live USD catalog. |
| `lib/build.ts` | 1 | 172 | Request construction + validation. |
| `lib/quote.ts` | 1 | 157 | The pricing chain, and nothing else. |
| `lib/engine.ts` | 1 | 333 | Submit, poll, extract, join, stop. |
| `tests/` | 9 (at the time) | ~900 | 109 tests at the time: rates, quotes, building, prompts, resume, layout, persistence. |
| `lib/store.ts` | 1 | 450 | Zustand with undo/redo snapshots. Sound. |
| `components/*` | 16 | ~3,000 | Consistent shell (`NodeShell`) + design tokens. |

Structure is **better than typical for a single-file tool**: one registry entry per model means
adding a model is one object, and live USD estimate matching is kept separate from request definitions. The weaknesses are the two mega-modules (`engine.ts`, `ModelNode.tsx`) and the fact
that the app has no test suite — every verification so far has been ad-hoc harnesses.

## Fixed in this pass

1. **Estimates went blank on every edit.** Changing any control cleared the price, so the cost
   looked broken until you clicked Estimate. Now a 400 ms debounced re-quote follows the control,
   with `quoting` shown on the node. A background quote never opens the API-key modal or throws
   "Prompt is required" at the user; a half-built node just has no price.
   *Verified: three rapid edits → one requote → 1800 credits for Kling 4.0 1080p × 15 s.*
2. **Empty canvas was a dead end.** It said "drag a model from the library" and nothing else.
   It now offers the four starter templates as one-click cards plus *Search models* and
   *All templates* — the fastest path from blank page to running graph.
3. **Shortcuts were buried in a settings tab.** There is now a `?` sheet (toolbar icon + `?`
   key) listing all ten bindings, and the settings tab links to it instead of duplicating it.
4. **Two toolbar buttons had the same download icon** (export JSON vs finished files). Export is
   now `FileDown`, finished files `FolderDown`, shortcuts `Keyboard`.

## Done since the first pass

| # | Change | Result |
|---|---|---|
| 1 | **Split `engine.ts`** into `build.ts` / `quote.ts` / `engine.ts` | 620 lines → 333 + 172 + 157. `engine.ts` re-exports the moved symbols, so no component changed. |
| 2 | **Extract `<CostBadge>`** out of `ModelNode` | Pricing UI is one file that reads a quote; it no longer computes anything. |
| 3 | **Vitest suite** | 83 tests over the four things that broke by hand. `npm test`. |
| 4 | **Version the price cache** | `PRICE_CACHE_VERSION` — a stale 24 h cache can no longer survive a rate change. |
| 5 | ~~Decide the joiner~~ | **Removed.** The Joiner node, `joiner.ts`, `join-plan.ts`, `core-cache.ts` and the merge server are gone; see below. |

### Bugs the test suite found immediately

- **A2E Image 4K quoted 25 instead of 40.** `bandPrice()` fell down to the 2K band when a
  tier was missing, so any 4K request was 15 credits cheap. It now only falls *down* when the
  requested tier is not the table's top, and returns `null` (ask A2E) otherwise.
- `quoteNode` had a `silent ? error : error` no-op and threw on a half-built node even in the
  background path, which is how "Prompt is required" could reach a user who was only typing.

### The joiner is gone

Video joining was removed at the user's request: the Joiner node, `joiner.ts`, `join-plan.ts`,
`core-cache.ts`, the ffmpeg.wasm worker inlining in `vite.config.ts`, the optional
`server/index.mjs` merge server, and their tests. The app is now ~686 kB instead of 722 kB, and
three of the four `@ffmpeg/*` dependencies plus `ffmpeg-static` are out of the tree.

The lesson worth keeping: a 31 MB wasm core plus a one-thread encode is the wrong tool for
cutting two clips together, which is why a server merge path was added — and why the honest
conclusion was to remove both rather than keep maintaining them. If joining is wanted again, a
host-side ffmpeg endpoint is the smaller thing to build.

## Deliberately not changed

- **No plan selector, no client-side gating.** A2E exposes credits but not the account role, so a
  client gate protects nothing; the rules are stated as facts instead (see proposal notes).
- **No invented prices.** Third-party models A2E will quote go through the API; only models A2E
  refuses to quote are priced locally.
- **Single-file deliverable.** It is the product's main convenience claim; splitting it would
  need a real deployment story first.

## "Validation Failed" on A2E Video (fixed)

Reported from the log panel: `POST /v1/userImage2Video/start` → **Validation Failed**.

**Cause.** A2E's OpenAPI schema types `video_time` as an integer. Every control in the app
stores text, and `buildRequest` rewrote the duration fields with `String(billable)` — so the
body carried `"video_time": "5"`. A2E checks the type, not the value, and rejects with a
message that says nothing about which field is wrong.

**Scope.** Not just one model. A sweep of all 44 models found **17** sending a numeric field as
a string: every Seedance, Kling, Wan, HappyHorse, Grok, Hailuo and MiniMax node — `duration`
as `"5"`. They were one schema check away from the same error.

**Fix.** `numericBody()` converts declared-numeric fields at the wire boundary, in one place,
so the UI keeps its string controls and every model is corrected at once. A non-numeric value
is left untouched rather than coerced to `NaN`.

**Also.**
- A2E Video now validates the per-mode duration sets from the schema (reference 3/4/5/10/15,
  text 5/10/15, extend 5–20) and names the problem instead of letting the API say "invalid".
- `image_url` is confirmed omitted for text/reference modes, as the schema requires.
- A rejected body now reports *which fields it sent*, so the next occurrence is diagnosable
  from the log alone instead of by rebuilding the request by hand.

**Tests.** 98 total. Two new suites: one pins the integer type for every mode of A2E Video and
for every numeric field of all 44 models; the other pins the per-mode duration rules.

## Running the second node now generates the first

`exec()` refused with **"Run upstream first"** when an upstream node had no result — and that
check sat *above* the `await Promise.all(ups.map(exec))` line that starts upstream. So clicking
Run on the downstream node never triggered anything upstream; it just errored and told the user
to go do it themselves.

Order is now: generate upstream → wait for real outputs → build and send this node's request.
`exec()` already memoises, so an upstream that has finished is reused, not re-billed — verified
by a test that runs the downstream twice and asserts the image task is submitted only once.

Two guards replace the old one, and both fire *after* upstream has been given its chance:

- an upstream that **failed** stops the chain, naming the node, and no downstream task is
  submitted;
- an upstream that "succeeded" but returned **no usable output** stops it too, rather than
  sending a request with blank inputs.

`tests/ordering.test.ts` runs the real thing against a fake A2E: image task submitted first,
video task second, and the video body carries the real upstream URL rather than
`placehold.co`. Reverting the fix makes that test fail, which is how it was confirmed.
