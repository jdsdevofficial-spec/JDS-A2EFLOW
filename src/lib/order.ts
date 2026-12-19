/**
 * The order models appear in, in one place.
 *
 * Two rules, both from the user:
 *
 *  1. **A2E's own models come first**, in every section, so the platform's own
 *     endpoints are the first thing you see rather than the last family alphabetically.
 *  2. **A family never interleaves.** The old sidebar printed a family header whenever
 *     `group` changed, so one model filed in the wrong place in the registry source split
 *     a family into two blocks with the same header twice — the reason "reorganising the
 *     models" appeared to do nothing. Nothing here depends on source order any more: the
 *     list is sorted by (A2E first, then the order below, then name), so moving a model in
 *     the source cannot break it.
 *
 * Everything is derived from `MODELS`, so adding a model needs no change here.
 */
import { MODELS } from "./registry";
import type { ModelDef } from "./types";

/** Group name for A2E's own endpoints. The one thing worth exporting as a constant. */
export const A2E_GROUP = "A2E";

/**
 * Preferred family order. Families not listed keep alphabetical order after these, so an
 * unlisted group still appears — it just goes last. Edit this to re-rank the palette.
 */
export const GROUP_ORDER: string[] = [
  A2E_GROUP,
  "Seedance",
  "PixVerse",
  "Kling",
  "Wan",
  "Google",
  "OpenAI",
  "MiniMax",
  "Alibaba",
  "Black Forest Labs",
  "ByteDance",
  "xAI",
  "HappyHorse",
  "HappyWan",
  "Image tools",
  "Audio",
  "Tools",
];

const rank = (group: string) => {
  const i = GROUP_ORDER.indexOf(group);
  return i === -1 ? GROUP_ORDER.length + 1 : i;
};

/**
 * Sort key for a family. A2E is ranked by `GROUP_ORDER` like everything else, but it is
 * checked explicitly first so a future edit to the array cannot accidentally rank it last.
 */
export function compareGroups(a: string, b: string) {
  if (a === A2E_GROUP && b !== A2E_GROUP) return -1;
  if (b === A2E_GROUP && a !== A2E_GROUP) return 1;
  const d = rank(a) - rank(b);
  return d !== 0 ? d : a.localeCompare(b);
}

/** Order two models inside one family: newest/most specific first is the registry's own
 *  business, so only the name breaks ties. Kept stable rather than alphabetical on id. */
export function compareModels(a: ModelDef, b: ModelDef) {
  return a.name.localeCompare(b.name, undefined, { numeric: true });
}

/** Families present in the data, in display order. */
export function groupOrder(models: ModelDef[] = MODELS): string[] {
  return [...new Set(models.map((m) => m.group))].sort(compareGroups);
}

/** Models grouped by family, families in display order, models sorted within each. */
export function groupModels(models: ModelDef[] = MODELS): { group: string; models: ModelDef[] }[] {
  const by = new Map<string, ModelDef[]>();
  for (const m of models) {
    const list = by.get(m.group);
    if (list) list.push(m);
    else by.set(m.group, [m]);
  }
  return groupOrder(models).map((group) => ({
    group,
    models: (by.get(group) ?? []).slice().sort(compareModels),
  }));
}

/**
 * Families for one kind (`video` / `image` / `audio` / `tool`), in display order, with the
 * count each family contributes. An empty family is dropped rather than shown as a header
 * with nothing under it.
 */
export function familiesFor(kind: ModelDef["kind"], models: ModelDef[] = MODELS) {
  return groupModels(models.filter((m) => m.kind === kind));
}

/**
 * Move a family up or down in the stored preference list.
 *
 * The palette lets a user re-rank families, and this is the function that makes that
 * controllable — a plain array in, a new array out, with the family's own position
 * respected even when it is not in `GROUP_ORDER` yet (an unlisted family is appended
 * first, then moved, so the result is always a complete, deterministic order).
 */
export function moveGroup(order: string[], group: string, delta: number, all: string[]): string[] {
  // Normalise: everything known, in current order, then anything unfamiliar.
  const complete = [...order.filter((g) => all.includes(g)), ...all.filter((g) => !order.includes(g))];
  const i = complete.indexOf(group);
  if (i === -1) return complete;
  const j = Math.max(0, Math.min(complete.length - 1, i + delta));
  if (i === j) return complete;
  const next = complete.slice();
  next.splice(j, 0, ...next.splice(i, 1));
  // A2E stays first: it is the platform's own endpoints and the user asked for it up front.
  const a2e = next.indexOf(A2E_GROUP);
  if (a2e > 0) next.splice(0, 0, ...next.splice(a2e, 1));
  return next;
}

/** Apply a user's family order to model groups, falling back to the default order. */
export function applyGroupOrder<T extends { group: string }>(rows: T[], order: string[]): T[] {
  const pos = (g: string) => {
    const i = order.indexOf(g);
    return i === -1 ? order.length + 1 : i;
  };
  return rows.slice().sort((a, b) => {
    if (a.group === A2E_GROUP && b.group !== A2E_GROUP) return -1;
    if (b.group === A2E_GROUP && a.group !== A2E_GROUP) return 1;
    const d = pos(a.group) - pos(b.group);
    return d !== 0 ? d : a.group.localeCompare(b.group);
  });
}
