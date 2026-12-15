import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Dragging a node from the library palette onto the canvas.
 *
 * This is the interaction the app leads with, and it broke silently once already: the row was made
 * non-draggable and only a 20px grip handle was left as a drag source — hidden until hover, and a
 * second draggable element inside the row, which swallows the dragstart. Every user who grabbed the
 * row (i.e. all of them) found that dragging did nothing.
 *
 * There is no DOM in this suite, so the contract is pinned at the source level plus on the payload
 * shape — enough to catch the regression that actually happened, without pretending to simulate a
 * browser drag.
 */

const sidebar = readFileSync(path.resolve(__dirname, "../src/components/Sidebar.tsx"), "utf8");

describe("palette drag source", () => {
  it("makes the whole row draggable", () => {
    // The row's <div ... draggable> must still be there.
    const row = sidebar.slice(sidebar.indexOf("function Item"), sidebar.indexOf("export function Sidebar"));
    expect(row).toMatch(/\n\s*draggable\n/);
  });

  it("puts the node payload on the drag, under the MIME type the canvas reads", () => {
    expect(sidebar).toContain('e.dataTransfer.setData("application/a2e-node"');
    expect(sidebar).toContain("JSON.stringify(it.spec)");
  });

  it("does not nest a second draggable element inside the row", () => {
    // A nested draggable is what swallowed the drag before. The grip is an affordance only.
    // Counting JSX attributes, not the word: the comment above the row mentions it too.
    const row = sidebar.slice(sidebar.indexOf("function Item"), sidebar.indexOf("export function Sidebar"));
    // Strip comments first: the prose explaining the fix mentions the word, twice.
    const code = row.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    const attrs = code.match(/\sdraggable(?:=|\s|$)/g) ?? [];
    expect(attrs).toHaveLength(1);
    expect(code).toContain("draggable\n");
  });

  it("matches the MIME type the canvas reads on drop", () => {
    const canvas = readFileSync(path.resolve(__dirname, "../src/components/Canvas.tsx"), "utf8");
    expect(canvas).toContain('getData("application/a2e-node")');
    // Same literal on both sides — a typo here is a silent no-op drop.
    const mime = sidebar.match(/setData\("([^"]+)"/)![1];
    expect(canvas).toContain(`getData("${mime}")`);
  });

  it("declares the canvas as a drop target that allows copy", () => {
    const canvas = readFileSync(path.resolve(__dirname, "../src/components/Canvas.tsx"), "utf8");
    expect(canvas).toContain("onDragOver");
    expect(canvas).toContain("dropEffect = \"copy\"");
    expect(canvas).toContain("onDrop={onDrop}");
  });
});
