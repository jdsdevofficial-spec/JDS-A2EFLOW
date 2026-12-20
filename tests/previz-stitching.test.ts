import { describe, expect, it } from "vitest";
import { type CameraPose, type PrevizCamera, type PrevizSnap } from "../src/lib/previz";
import {
  analyzeCameraStitching,
  buildSequenceClips,
  buildSequenceTimeline,
  sequenceManifest,
  sequenceSourceSummary,
  stitchCameraPaths,
  suggestShotTransition,
  totalSequenceDuration,
  validateSequenceSources,
} from "../src/lib/previzStitching";
import { storyboardTimeline } from "../src/lib/storyboard";
import { buildPrevizVideoReferenceNode, inspectPrevizShot } from "../src/lib/previzShot";
import { makeNode, previzVideoReferenceTargets } from "../src/lib/store";
import { analyzeShotContinuity } from "../src/lib/previzProduction";
import { defaultParams, MODELS, visiblePorts } from "../src/lib/registry";

function camera(id: string, x0: number, x1: number): PrevizCamera {
  const poseA: CameraPose = { position: [x0, 2, 6], target: [0, 1, 0], focalMm: 35 };
  const poseB: CameraPose = { position: [x1, 2, 4], target: [0.3, 1, 0], focalMm: 50 };
  return { id, label: id, aspect: "16:9", focalMm: 35, position: poseA.position, target: poseA.target, visible: true, poseA, poseB, moveDurationSec: 4 };
}

function shot(id: string, cameraSnapshot?: PrevizCamera, durationSec = 4): PrevizSnap {
  return { id, label: id, cameraId: cameraSnapshot?.id ?? id, cameraSnapshot, dataUrl: `data:image/png;base64,${id}`, prompt: `Prompt ${id}`, durationSec, createdAt: 1 };
}

describe("Previz sequence director and camera stitching", () => {
  it("lays out shot edges with transition overlaps and computes exact total sequence time", () => {
    const shots = [shot("one", camera("cam-1", 0, 1), 4), shot("two", camera("cam-2", 5, 6), 5)];
    const cut = buildSequenceTimeline(shots);
    expect(cut.map(({ startSec, endSec }) => [startSec, endSec])).toEqual([[0, 4], [4, 9]]);
    const settings = { transitions: { one: { type: "cross-dissolve" as const, durationSec: 1 } } };
    const timeline = buildSequenceTimeline(shots, settings);
    expect(timeline[1].startSec).toBe(3);
    expect(timeline[1].endSec).toBe(8);
    expect(totalSequenceDuration(shots, settings)).toBe(8);
    const clips = buildSequenceClips(shots, {}, settings);
    expect(storyboardTimeline(clips).at(-1)?.endSec).toBe(8);
  });

  it("aligns continuous camera start poses to preceding endpoints without changing shot composition snapshots", () => {
    const shots = [shot("one", camera("cam-1", 0, 1)), shot("two", camera("cam-2", 5, 7))];
    const before = structuredClone(shots[1].cameraSnapshot);
    expect(analyzeCameraStitching(shots).some((finding) => finding.category === "camera" && finding.severity === "review")).toBe(true);
    const stitched = stitchCameraPaths(shots);
    expect(stitched[1].cameraSnapshot!.poseA!.position).toEqual(stitched[0].cameraSnapshot!.poseB!.position);
    expect(stitched[1].cameraSnapshot!.poseA!.target).toEqual(stitched[0].cameraSnapshot!.poseB!.target);
    expect(shots[1].cameraSnapshot).toEqual(before); // caller snapshots are immutable
    expect(analyzeCameraStitching(stitched).filter((finding) => finding.category === "camera" && finding.message.includes("position gap"))).toHaveLength(0);
  });

  it("flags explicit screen-direction, time-of-day, and atmosphere changes for director review", () => {
    const shots = [shot("a", camera("cam-a", 0, 1)), shot("b", camera("cam-b", 1, 2))];
    shots[0].screenDirection = "left-to-right";
    shots[1].screenDirection = "right-to-left";
    shots[0].timeOfDay = "night";
    shots[1].timeOfDay = "day";
    shots[0].atmosphere = "foggy";
    shots[1].atmosphere = "clear";
    shots[0].sceneSnapshot = { id: "scene", name: "Set", setPreset: "orbital", lightPreset: "orbital", exposure: 1, actors: [], props: [] };
    shots[1].sceneSnapshot = structuredClone(shots[0].sceneSnapshot);
    const findings = analyzeShotContinuity(shots);
    expect(findings.some((finding) => finding.category === "screen-direction")).toBe(true);
    expect(findings.some((finding) => finding.message.includes("Time of day"))).toBe(true);
    expect(findings.some((finding) => finding.message.includes("Atmosphere"))).toBe(true);
  });

  it("inspects each planned shot against its selected model ports, not model-name similarity", () => {
    const shotWithNoModel = inspectPrevizShot(shot("no-model"));
    expect(shotWithNoModel.ready).toBe(false);
    const imageVideoModel = MODELS.find((model) => model.kind === "video" && model.ports.some((port) => (Array.isArray(port.type) ? port.type : [port.type]).includes("image")));
    expect(imageVideoModel).toBeTruthy();
    const readiness = inspectPrevizShot({ ...shot("ready"), modelId: imageVideoModel!.id });
    expect(readiness.modelName).toBe(imageVideoModel!.name);
    expect(readiness.inputs.some((input) => input.includes("captured previz frame"))).toBe(true);
  });

  it("hands a hosted rendered shot to an explicit Canvas video input as a typed video source", () => {
    const sourceShot = { ...shot("rendered"), revision: 3 };
    const node = buildPrevizVideoReferenceNode(sourceShot, "https://cdn.test/rendered.mp4", { x: 10, y: 20 });
    expect(node.type).toBe("media");
    expect(node.data.media).toBe("video");
    expect(node.data.items[0]).toMatchObject({ url: "https://cdn.test/rendered.mp4", shotId: "rendered", shotRevision: 3 });
    expect(() => buildPrevizVideoReferenceNode(sourceShot, "blob:https://app.test/temporary", { x: 0, y: 0 })).toThrow(/hosted HTTPS/);

    const targetModel = MODELS.find((model) => model.kind === "video" && visiblePorts(model, defaultParams(model)).some((port) => (Array.isArray(port.type) ? port.type : [port.type]).includes("video")));
    expect(targetModel).toBeTruthy();
    const target = makeNode("model", { x: 500, y: 20 }, { modelId: targetModel!.id });
    const targetOptions = previzVideoReferenceTargets([target], []);
    expect(targetOptions.some((option) => option.node.id === target.id && (option.port.type === "video" || Array.isArray(option.port.type) && option.port.type.includes("video")))).toBe(true);
  });

  it("preserves approved revisions and provides deterministic editorial transition suggestions", () => {
    const shots = [shot("approved", camera("cam-1", 0, 1)), shot("draft", camera("cam-2", 3, 4))];
    shots[0].approvalState = "approved";
    const output = stitchCameraPaths(shots, { preserveApproved: true });
    expect(output[0].cameraSnapshot).toEqual(shots[0].cameraSnapshot);
    expect(output[1].cameraSnapshot!.poseA!.position).toEqual(shots[0].cameraSnapshot!.poseB!.position);
    expect(suggestShotTransition(shots[0], shots[1]).type).toBe("match-cut");
  });

  it("uses generated video URLs when present and falls back to the captured still per shot", () => {
    const shots = [shot("gen", camera("cam-1", 0, 1)), shot("still", camera("cam-2", 1, 2))];
    const clips = buildSequenceClips(shots, { gen: { kind: "video", url: "https://cdn.test/a.mp4", modelId: "wan-v2" } });
    expect(clips.map((clip) => [clip.kind, clip.url])).toEqual([
      ["video", "https://cdn.test/a.mp4"],
      ["image", shots[1].dataUrl],
    ]);
    expect(sequenceSourceSummary(clips)).toMatchObject({ videoCount: 1, fallbackCount: 1, modelIds: ["wan-v2"] });
    expect(validateSequenceSources(clips).some((message) => message.includes("captured still"))).toBe(true);
    const manifest = sequenceManifest(shots, { outputAspect: "9:16", frameRate: 24 }, { gen: { kind: "video", url: "https://cdn.test/a.mp4", modelId: "wan-v2" } });
    expect(manifest).toMatchObject({ durationSec: 8, output: { aspect: "9:16", frameRate: 24 } });
    expect(manifest.shots[0]).toMatchObject({ cameraId: "cam-1", modelId: "wan-v2", source: { kind: "video", url: "https://cdn.test/a.mp4" } });
  });
});
