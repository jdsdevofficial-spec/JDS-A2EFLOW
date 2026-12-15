import { beforeEach, describe, expect, it } from "vitest";
import { buildRequest } from "../src/lib/build";
import { useStore } from "../src/lib/store";

/**
 * Which picture gets sent when a one-slot port has both a pasted URL and a wire.
 *
 * The bug this pins: an image node connected to a video node that already held a pasted first frame
 * dropped the frame. The box went on showing it, the request did not carry it, and nothing said so —
 * a control that visibly holds a value the request ignores is the worst kind of wrong, because the
 * screen is the only evidence the user has.
 */
const model = (id: string, modelId: string, y = 0) =>
  ({ id, type: "model", position: { x: 0, y }, data: { modelId, params: {}, manual: {} } });

beforeEach(() => useStore.getState().set({ runtime: {} } as any));

const load = (nodes: any[], edges: any[] = []) => useStore.getState().load({ name: "t", nodes, edges } as any, { force: true });

describe("a pasted URL on a port that also has a wire", () => {
  it("is what gets sent, because it is what the box shows", async () => {
    load([model("img", "a2e-image"), model("v", "wan-2.6", 100)]);
    // Wire first, then paste — the order a person actually does it in, and the one the Inspector
    // then marks the row unavailable for.
    expect(useStore.getState().toggleVideoLink("img", "v")).toBe(true);
    useStore.getState().updateData("v", { manual: { image: "https://cdn.test/frame.png" } });

    const both = await buildRequest("v", true);
    // The box shows the pasted frame, so the request must carry it — not the wire behind it.
    expect(both.body.image_url).toBe("https://cdn.test/frame.png");
    // And the wire it displaced is reported, not swallowed.
    expect(both.note).toContain("Image: used 1 of 2 supplied");
  });

  it("still sends the wire when there is no pasted URL", async () => {
    load([model("img", "a2e-image"), model("v", "wan-2.6", 100)]);
    useStore.getState().toggleVideoLink("img", "v");
    expect((await buildRequest("v", true)).body.image_url).toMatch(/^https:\/\//);
  });
});

describe("the Inspector switch and a pasted URL", () => {
  it("offers no wire where the box already holds a picture, because the picture wins", async () => {
    load([model("img", "a2e-image"), model("v", "wan-2.6", 100)]);
    const seat = (await import("../src/lib/store")).imageSeat;
    const at = () => useStore.getState().nodes.find((n) => n.id === "v")!;
    expect(seat(at(), [])).not.toBeNull();

    useStore.getState().updateData("v", { manual: { image: "https://cdn.test/frame.png" } });
    // The slot would accept a wire, but the pasted URL is sent, so the wire would do nothing.
    expect(seat(at(), [])).toBeNull();
    expect(useStore.getState().toggleVideoLink("img", "v")).toBe(false);
    expect(useStore.getState().edges).toEqual([]);

    // Clearing the box frees the slot again.
    useStore.getState().updateData("v", { manual: {} });
    expect(seat(at(), [])).not.toBeNull();
    expect(useStore.getState().toggleVideoLink("img", "v")).toBe(true);
  });
});

describe("surplus on a one-slot port", () => {
  it("is reported by a preview build, not only by a run", async () => {
    // The Inspector quotes from a preview. A trimmed connection that only appears in the log after
    // a run is a surprise that arrives after the request is charged.
    load(
      [model("i1", "a2e-image"), model("i2", "seedream", 50), model("v", "wan-2.6", 100)],
      [
        { id: "e1", source: "i1", sourceHandle: "out", target: "v", targetHandle: "image" },
        { id: "e2", source: "i2", sourceHandle: "out", target: "v", targetHandle: "image" },
      ],
    );
    const r = await buildRequest("v", true);
    expect(r.note).toContain("Image: used 1 of 2 supplied — the rest are not sent");
  });
});
