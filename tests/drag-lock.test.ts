import { describe, expect, it } from "vitest";
import { heldAtPress, withLock } from "../src/lib/dragLock";

/**
 * "Moving around is hard without moving the objects."
 *
 * The rule being pinned: a press on empty canvas pans, a press on an unselected object selects it, and
 * a press on a selected object moves it. ReactFlow decides whether a press inside a node pans the
 * canvas from that node's `draggable` flag (`NodeWrapper` adds `nopan` to every draggable node), so
 * "select first, then drag" is only true if the selecting press holds the object still.
 *
 * The subtle half, and the reason these exist: the decision has to be taken from the selection as it
 * was *before* the press. Reading it after the press has selected the object makes every first press
 * look like a second one, and the object moves on the gesture that was meant to select it.
 */
const n = (id: string, selected = false) => ({ id, type: "model", position: { x: 0, y: 0 }, data: {}, selected }) as any;

describe("what a press holds still", () => {
  it("holds nothing still when the object was already selected — that press is the move", () => {
    expect(heldAtPress([n("a", true), n("b")], { id: "a", modifier: false })).toEqual(["b"]);
    // ...and the held one is the *other*, unselected object, not the one being dragged.
    expect(heldAtPress([n("a", true)], { id: "a", modifier: false })).toEqual([]);
  });

  it("holds an unselected object still, because that press is the selection", () => {
    expect(heldAtPress([n("a")], { id: "a", modifier: false })).toEqual(["a"]);
  });

  it("holds everything on empty canvas, because that press pans", () => {
    expect(heldAtPress([n("a"), n("b", true)], { id: null, modifier: false }).sort()).toEqual(["a", "b"]);
  });

  it("holds everything on a modifier press, because shift/ctrl adds to a selection", () => {
    expect(heldAtPress([n("a", true), n("b")], { id: "b", modifier: true }).sort()).toEqual(["a", "b"]);
  });

  it("still holds a selected object when a modifier is down, so a multi-select never drags", () => {
    // Shift-pressing a selected node toggles it out of the selection; moving it instead would make the
    // gesture do two things at once.
    expect(heldAtPress([n("a", true)], { id: "a", modifier: true })).toEqual(["a"]);
  });

  it("keeps multi-selected nodes draggable when pressing inside the selection rect", () => {
    expect(heldAtPress([n("a", true), n("b", true), n("c", false)], { id: null, modifier: false, onSelection: true })).toEqual(["c"]);
  });

  it("still holds everything when a modifier is down on the selection rect", () => {
    expect(heldAtPress([n("a", true), n("b", true)], { id: null, modifier: true, onSelection: true }).sort()).toEqual(["a", "b"]);
  });
});

describe("putting the lock on the nodes ReactFlow receives", () => {
  it("marks the held ones un-draggable", () => {
    const out = withLock([n("a", true), n("b")], ["b"]);
    expect(out.map((x) => [x.id, x.draggable])).toEqual([["a", undefined], ["b", false]]);
  });

  it("gives the lock back when the press ends, so nothing stays stuck", () => {
    // A press that ended somewhere unexpected (released off the window, a drop that swallowed the
    // mouseup) must not leave an object unable to move until the page is reloaded.
    const locked = withLock([n("a")], ["a"]);
    expect(locked[0].draggable).toBe(false);
    const freed = withLock(locked, null);
    expect(freed[0].draggable).toBeUndefined();
  });

  it("frees a node that is no longer held, even if something else still is", () => {
    const first = withLock([n("a"), n("b")], ["a"]);
    const out = withLock(first, ["b"]);
    expect(out.find((x) => x.id === "a")!.draggable).toBeUndefined();
    expect(out.find((x) => x.id === "b")!.draggable).toBe(false);
  });

  it("returns the same array when there is nothing to change, so a press cannot re-render the canvas", () => {
    const nodes = [n("a"), n("b")];
    expect(withLock(nodes, null)).toBe(nodes);
    const alreadyFree = withLock(nodes, []);
    expect(alreadyFree).toBe(nodes);
  });

  it("does not resurrect a node that was deliberately made un-draggable elsewhere", () => {
    // A lock this function never took is not its to release: freeing it would quietly overrule a
    // decision made somewhere else.
    const pinned = { ...n("pinned"), draggable: false };
    const out = withLock([pinned, n("held")], ["held"]);
    expect(out.find((x) => x.id === "pinned")!.draggable).toBe(false);
    // Even with nothing held, it stays pinned.
    expect(withLock([pinned], null).find((x) => x.id === "pinned")!.draggable).toBe(false);
  });
});
