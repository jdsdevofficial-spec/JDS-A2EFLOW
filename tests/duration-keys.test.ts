import { describe, expect, it } from "vitest";
import { durationKey, durationValue } from "../src/lib/duration";
import { defaultParams, getDef } from "../src/lib/registry";
import { plannedSourceSeconds } from "../src/lib/quote";
import { makeNode, useStore } from "../src/lib/store";

/**
 * Regression: the image-mode slider's value used to ride into every other mode's
 * request (a2e-video sent video_time 20 while the text-mode select
 * showed 10 s). The duration must be read from the ON-SCREEN control per mode.
 */
describe("A2E Video duration is read from the mode's own control", () => {
  const def = getDef("a2e-video")!;
  const fields = def.fields as any;

  it("image-to-video reads the video_time slider", () => {
    const p = { ...defaultParams(def), gmode: "image-to-video", video_time: 20, video_time_sel: "10" };
    expect(durationValue(p, fields)).toBe(20);
    expect(durationKey(fields, p)).toBe("video_time");
  });

  it("text-to-video reads video_time_sel, not the hidden slider's 20", () => {
    const p = { ...defaultParams(def), gmode: "text-to-video", video_time: 20, video_time_sel: "10" };
    expect(durationValue(p, fields)).toBe(10);
    expect(durationKey(fields, p)).toBe("video_time_sel");
  });

  it("reference-to-video reads video_time_sel", () => {
    const p = { ...defaultParams(def), gmode: "reference-to-video", video_time: 5, video_time_sel: "15" };
    expect(durationValue(p, fields)).toBe(15);
  });

  it("extend-video reads video_time_ext", () => {
    const p = { ...defaultParams(def), gmode: "extend-video", video_time: 5, video_time_ext: 20 };
    expect(durationValue(p, fields)).toBe(20);
    expect(durationKey(fields, p)).toBe("video_time_ext");
  });


});

/**
 * Tools wired to an upstream that has not rendered yet still deserve an estimate:
 * the planned length on the source model node is the honest best figure.
 */
describe("planned source length for pending renders", () => {
  it("reads the wired video model's duration setting", () => {
    const video = makeNode("model", { x: 0, y: 0 }, { modelId: "a2e-video" });
    video.data.params = { ...video.data.params, gmode: "image-to-video", video_time: 15 };
    const up = makeNode("model", { x: 100, y: 0 }, { modelId: "upscale" });
    useStore.setState({
      nodes: [video, up],
      edges: [{ id: "e1", source: video.id, target: up.id, sourceHandle: "out", targetHandle: "source" } as any],
    });
    expect(plannedSourceSeconds(up.id)).toBe(15);
  });

  it("text mode plans from the select, not the stale slider", () => {
    const video = makeNode("model", { x: 0, y: 0 }, { modelId: "a2e-video" });
    video.data.params = { ...video.data.params, gmode: "text-to-video", video_time: 20, video_time_sel: "10" };
    const up = makeNode("model", { x: 100, y: 0 }, { modelId: "upscale" });
    useStore.setState({
      nodes: [video, up],
      edges: [{ id: "e2", source: video.id, target: up.id, sourceHandle: "out", targetHandle: "source" } as any],
    });
    expect(plannedSourceSeconds(up.id)).toBe(10);
  });
});
