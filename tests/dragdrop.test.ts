import { describe, expect, it } from "vitest";
import { HISTORY_MIME, hasDroppedUrl, readDroppedUrl, readHistoryDrag } from "../src/lib/media";

/**
 * Dragging a finished file out of History and into a node. The failure mode is silent — the
 * drop just does nothing — so the payload handling is pinned here.
 */

/** Minimal DataTransfer: the parts the app uses. */
function dt(data: Record<string, string>, files: any[] = [], types?: string[]) {
  return {
    getData: (k: string) => data[k] ?? "",
    types: types ?? Object.keys(data),
    files,
    dropEffect: "",
    setData: () => undefined,
  };
}

const ev = (d: any) => ({ dataTransfer: d, preventDefault() {}, stopPropagation() {} }) as any;

const item = { url: "https://cdn.a2e.ai/out/abc.png", type: "image", name: "A2E Image #1" };

describe("history payload", () => {
  it("round-trips through the custom MIME type", () => {
    const got = readHistoryDrag(ev(dt({ [HISTORY_MIME]: JSON.stringify(item) })));
    expect(got).toEqual(item);
  });

  it("still resolves when the browser dropped the custom type and kept text/plain", () => {
    const got = readDroppedUrl(ev(dt({ "text/plain": item.url })));
    expect(got?.url).toBe(item.url);
    expect(got?.type).toBe("image");
  });

  it("prefers our own payload over a stray text/plain value", () => {
    const d = dt({ [HISTORY_MIME]: JSON.stringify(item), "text/plain": "https://elsewhere.test/x.png" });
    expect(readDroppedUrl(ev(d))?.url).toBe(item.url);
  });

  it("rejects junk, javascript: URLs and empty payloads", () => {
    expect(readHistoryDrag(ev(dt({ [HISTORY_MIME]: "{not json" })))).toBeNull();
    expect(readHistoryDrag(ev(dt({ [HISTORY_MIME]: '{"url":"javascript:alert(1)"}' })))).toBeNull();
    expect(readDroppedUrl(ev(dt({ "text/plain": "just some words" })))).toBeNull();
    expect(readDroppedUrl(ev(dt({})))).toBeNull();
  });
});

describe("what counts as a draggable file", () => {
  it("accepts our payload and plain URLs", () => {
    expect(hasDroppedUrl(ev(dt({}, [], [HISTORY_MIME])))).toBe(true);
    expect(hasDroppedUrl(ev(dt({}, [], ["text/plain"])))).toBe(true);
  });

  it("leaves desktop files to the upload path", () => {
    expect(hasDroppedUrl(ev(dt({}, [], ["Files"])))).toBe(false);
  });
});
