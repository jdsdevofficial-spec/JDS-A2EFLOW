# Model runtime core — protected boundary

## Goal

> [!CAUTION]
> **DO NOT REWRITE / EDIT THE MODEL RUNTIME CORE**
>
> The protected model-node and provider-runtime files are audited production contracts.
> Do not rewrite, edit, refactor, reformat, rename, move, regenerate, or replace these files
> as part of UI, dashboard, canvas, workflow-editor, styling, or unrelated feature work.
> Do not copy their provider logic into new files or create competing implementations.
> Treat the protected runtime as read-only. Build new features around its existing public
> interfaces.
>
> **Only exception:** make a runtime change when the user explicitly authorizes that
> specific change and it is handled in a dedicated runtime-contract PR with regression
> tests, full validation, deliberate lock-manifest updates, and owner review. Never
> remove or weaken the guard to make a check pass.

Prevent UI, dashboard, canvas, workflow-editor, or unrelated feature work from accidentally changing model definitions, provider request behavior, pricing, execution, or result handling.

The runtime is a behavior contract. A file move or rename is not a safe isolation strategy by itself.

## Audited baseline

- Repository: `jdsdevofficial-spec/JDS-A2EFLOW1`
- Baseline commit: `7bd1d79988acffde639023d0a7153b9be97596d3`
- Registered nodes at audit: 50 (23 video, 11 image, 4 audio, 12 tools)
- Protected manifest: `model-runtime-lock.json`
- Enforcement: `scripts/check-model-runtime-lock.mjs` and `.github/workflows/model-core-lock.yml`

## Protected runtime surface

The protected surface intentionally includes all runtime dependencies, not only `registry/`:

| Responsibility | Current source paths |
| --- | --- |
| Model UI/runtime seam | `src/components/ModelNode.tsx` |
| Model definitions, ports, schemas, normalization | `src/lib/registry/**` |
| Request building and graph input resolution | `src/lib/build.ts` |
| Execution, polling, retry and task lifecycle | `src/lib/engine.ts`, `src/lib/batch.ts`, `src/lib/happyWanStart.ts` |
| Provider routing and transport | `src/lib/providers.ts`, `src/lib/api.ts` |
| Quotes, pricing and option availability | `src/lib/quote.ts`, `src/lib/providerPricing.ts`, `src/lib/a2eCreditPricing.ts`, `src/lib/usdPricing.ts` |
| Credentials and profile selection | `src/lib/keyProfiles.ts` |
| Media and duration contracts | `src/lib/media.ts`, `src/lib/duration.ts`, `src/lib/videoDurations.ts` |
| Shared execution types and persisted run state | `src/lib/types.ts`, `src/lib/store.ts` |

The manifest protects the audited source files by Git blob hash and fails if a required runtime file or tracked registry TypeScript file is omitted. New runtime modules must be added to the manifest and CODEOWNERS in the same change.

## Rules for ordinary feature work

1. Do not edit protected runtime files for ordinary UI/UX, dashboard, campaign, canvas, or unrelated feature work.
2. Prefer consuming stable runtime interfaces over copying provider logic into UI components.
3. A change to the protected surface must be intentional and isolated in a dedicated PR.
4. The PR must explain which model/provider contracts change and why.
5. Add or update request-builder, quote, lifecycle, and result-contract regression tests before refreshing the lock.
6. Preserve provider routing, credential selection, pricing, option visibility, graph inputs, outputs, retries, and failure handling unless explicitly part of the change.
7. Do not combine mechanical extraction with a behavior change.
8. Never refresh the hash manifest merely to make a failing check green.

## Intentional runtime-change procedure

1. Identify the affected model IDs, providers, operations, parameters, and media inputs.
2. Add tests using the actual built provider request as the pricing/contract input; avoid hand-built estimator-only fixtures where builder mapping is relevant.
3. Run TypeScript, focused contract tests, the full unit suite, and production build.
4. Obtain CODEOWNERS review.
5. Refresh only the changed blob hashes in `model-runtime-lock.json`.
6. Explain each manifest change and attach before/after contract evidence in the PR.
7. Verify the required CI checks are green before merge.

## In-code enforcement

The runtime hash check is wired into the standard npm lifecycle:

- `npm test` runs `pretest`, which verifies the protected runtime lock before Vitest starts.
- `npm run build` runs `prebuild`, which verifies the protected runtime lock before the production build starts (including Vercel builds that use the standard build script).
- `npm run check:model-runtime` runs the guard directly for local development and CI.

This makes the guard part of the repository's normal test/build path rather than relying only on a GitHub ruleset. It is a fail-closed change detector: a protected runtime edit stops the standard test/build unless the change is deliberately reviewed and the lock is refreshed. It cannot prevent someone with repository write access from bypassing CI, changing the guard itself, or merging without required GitHub checks; repository-side enforcement remains the strongest additional layer.

## Enforcement limitations

- CODEOWNERS only enforces approval when repository rules require Code Owner review.
- The CI lock detects protected-file changes and incomplete registry coverage. It does not prove provider correctness or replace tests.
- GitHub branch protection/ruleset enforcement was not verifiable through the available integration during the audit. A repository administrator must enable required status checks and Code Owner review.
- This PR does not change production runtime behavior, database state, provider credentials, or deployments.

## Safe extraction plan

A wholesale move is intentionally deferred because the current runtime has cross-imports and UI/runtime coupling. Moving it all at once could alter behavior while making regressions hard to isolate.

Extract in small steps:

1. Create pure contract modules under `src/lib/model-runtime/` for shared model/provider types and stable interfaces.
2. Move one dependency group at a time (registry contracts first, then quote interfaces, then request building, then execution adapters).
3. Keep existing import paths as compatibility re-exports while callers migrate.
4. Keep React and XYFlow presentation outside the pure runtime package.
5. Add parity tests that compare old and new request payloads, pricing results, provider selection, media handling, and lifecycle behavior.
6. Remove compatibility re-exports only after all callers and regression suites prove parity.

Do not start the extraction until the baseline guard is active and the affected contracts have passing regression tests.
