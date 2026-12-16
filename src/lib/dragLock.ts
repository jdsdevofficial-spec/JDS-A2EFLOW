import type { FlowNode } from "./types";

/**
 * When a press on an object moves it, and when it moves the canvas.
 *
 * Reported as "moving around is hard without moving the objects". Before this, a press anywhere on a
 * node started dragging it, so panning meant finding empty canvas, and on a full canvas there was no
 * empty canvas to find. Two rules replace that:
 *
 *  - **On empty canvas: always pan.** This rule cannot drift, because it lives in ReactFlow itself:
 *    `NodeWrapper` puts `nopan` on every draggable node, so a press that lands inside a node never
 *    reaches the pane's pan handler.
 *  - **On an object: select first, then a press moves it.** The first press selects; once the object
 *    is selected, a press on it drags.
 *
 * The order is forced by the same `nopan` line: by the time anything can react to a press inside a
 * node, the pane is already out of the running. So a not-yet-selected object must be un-draggable for
 * the press that selects it, and that decision has to be made on the way *down*.
 *
 * The decision is taken from the selection **as it was before the press**, and stored with the press.
 * Reading it later would read the selection this same press just changed, and every first press would
 * be its own second press — the object would move on the gesture that was meant to select it.
 */

/** The nodes a press holds still: everything unselected, or everything when the press is a pan. */
export function heldAtPress(
  nodes: FlowNode[],
  pressedOn: { id: string | null; modifier: boolean; onSelection?: boolean },
): string[] {
  const { id, modifier, onSelection } = pressedOn;
  // A modifier press (shift / ctrl / cmd) adds to or toggles a selection — never drag.
  if (modifier) return nodes.map((n) => n.id);
  // Pressing inside the multi-selection box moves the selected nodes together, so hold only the rest.
  if (onSelection) return nodes.filter((n) => !n.selected).map((n) => n.id);
  // Empty canvas: this gesture pans the viewport, so hold every node still.
  if (!id) return nodes.map((n) => n.id);
  return nodes.filter((n) => !n.selected).map((n) => n.id);
}

/**
 * Hold those nodes still for as long as the press lasts.
 *
 * Removal is the default: a node this function locked is freed the moment it is no longer in the held
 * set, so a press that ended somewhere unexpected — released off the window, a drop that swallowed the
 * mouseup — cannot leave an object unable to move until the page reloads.
 *
 * A `draggable: false` this function never set is left alone. Freeing it would quietly overrule a
 * decision taken elsewhere, and a lock that also unlocks is the kind of helper that creates bugs in
 * code it was never asked about.
 */
const LOCKED_BY_PRESS = new WeakSet<object>();

export function withLock(nodes: FlowNode[], held: string[] | null): FlowNode[] {
  const ids = new Set(held ?? []);
  let changed = false;
  const out = nodes.map((n) => {
    if (ids.has(n.id)) {
      if (n.draggable === false) return n;
      changed = true;
      const copy = { ...n, draggable: false };
      LOCKED_BY_PRESS.add(copy);
      return copy;
    }
    if (n.draggable !== false || !LOCKED_BY_PRESS.has(n)) return n;
    changed = true;
    return { ...n, draggable: undefined };
  });
  return changed ? out : nodes;
}
