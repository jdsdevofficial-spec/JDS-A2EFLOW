/**
 * The safe gated build.
 *
 * A separate deliverable with a narrower scope: nodes that manipulate a real person's likeness are
 * not included, and no request made by this build sets a flag that disables or skips a content
 * filter. Nothing in the ordinary build imports this module — it is opt-in by env flag, so the
 * default build is unchanged and the two can be built side by side:
 *
 *   npm run build          # full build
 *   npm run build:safe     # gated build (NEXT_PUBLIC_SAFE_GATE=1)
 *
 * The rules live in one place so a rule can be changed (or a model added) without hunting through
 * the registry, and so `tests/safety.test.ts` can assert them against the real model list.
 */
import type { Field, ModelDef } from "./types";

/** The shape the gate actually needs — so tests can pass minimal objects without a cast. */
export type Gated = { id: string; group?: string; fields: Field[] };

/** Loose alias kept for readability at call sites that pass synthetic models. */
export type AnyModel = Gated;

/**
 * Models blocked from the product. Empty as of 2026-12-16: the owner restored actor swap and head
 * swap to the registry (overriding the 2026-12-05 Paddle AUP removal), and putting their names in
 * this list would write them back into the shipped JavaScript where a keyword scan finds them
 * regardless — deletion, not gating, is what keeps face swap and virtual try-on out. The sale's
 * safe build keeps its own fail-closed scan (scripts/safe-gate-loader.cjs throws on all four
 * likeness ids), so the reviewed bundle never contains them while the product ships the two
 * approved tools.
 */
export const BLOCKED_MODEL_IDS: readonly string[] = [];

// NOTE: this must stay a literal `process.env.X === "1"` expression, not an
// import. Next replaces `process.env.NEXT_PUBLIC_*` textually at build time, so
// Terser can see it is `true`, fold the array below to `[]`, and drop the
// string literals in the stripped deliverable.
const SAFE_BUILD = process.env.NEXT_PUBLIC_SAFE_GATE === "1";

/**
 * Request parameters that disable or skip a content filter. Stripped from every non-A2E model:
 * the field disappears from the UI *and* the value would not be sent if something else set it,
 * because the gate is applied to the built model list, not just the interface. A2E's own models
 * keep the provider's documented `force_generate`; the safe deliverable strips it there too (its
 * source-stripping loader removes the definitions outright in that build).
 */
export const BLOCKED_FIELD_KEYS: readonly string[] = SAFE_BUILD ? [] : ["force_generate"];

export const isBlockedModel = (m: { id: string }) => BLOCKED_MODEL_IDS.includes(m.id);

/**
 * Strip blocked fields from a model definition. Pure: returns a new object. A2E's own models keep
 * `force_generate` — it is the provider's documented parameter on its own endpoints (the owner's
 * call, 2026-12-05) — while no other model may carry a filter-skip it does not support.
 */
export function gateModel<T extends Gated>(m: T): T {
  if (m.group === "A2E") return m;
  const fields: Field[] = m.fields.filter((f) => !BLOCKED_FIELD_KEYS.includes(f.key));
  return fields.length === m.fields.length ? m : ({ ...m, fields } as T);
}

/** Filter then gate. Order matters: filtering first avoids gating a model that isn't shipped. */
export function gateModels<T extends Gated>(models: T[]): T[] {
  return models.filter((m) => !isBlockedModel(m)).map((m) => gateModel(m) as T);
}

/**
 * Last line of defence on the outgoing request.
 *
 * Stripping the field from the UI is not enough on its own: a stored workflow, an imported graph or
 * a template could still carry a blocked key in its params. This removes it from the wire payload
 * regardless of where the value came from — except on A2E's own models, where `force_generate` is
 * the provider's documented parameter and stays.
 */
export function stripBlockedBody<T>(body: T, group?: string): T {
  if (!body || typeof body !== "object") return body;
  if (group === "A2E") return body;
  const copy: Record<string, unknown> = { ...(body as Record<string, unknown>) };
  for (const k of BLOCKED_FIELD_KEYS) delete copy[k];
  return copy as T;
}

/** Human-readable summary for the build output, so the difference is auditable. */
export function describeGate(models: ModelDef[]) {
  const removed = models.filter(isBlockedModel).map((m) => m.id);
  const stripped = models
    .filter((m) => !isBlockedModel(m))
    .filter((m) => m.fields.some((f) => BLOCKED_FIELD_KEYS.includes(f.key)))
    .map((m) => m.id);
  return { removed, stripped, kept: models.length - removed.length };
}
