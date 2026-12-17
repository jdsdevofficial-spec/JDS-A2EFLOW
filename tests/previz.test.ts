import { describe, expect, it } from "vitest";
import {
  FOCAL_MAX,
  FOCAL_MIN,
  aspectRatioValue,
  buildSceneFromPrompt,
  clampRoll,
  createStarterScene,
  describeCameraMove,
  describeCameraShot,
  exportDimensions,
  focalLengthToFov,
  interpolatePose,
} from "../src/lib/previz";
import { parseWorkflow, serializeWorkflow } from "../src/lib/workflowFormat";

describe("3D Director Desk (previz)", () => {
  it("builds valid starter sets for all 4 presets", () => {
    for (const preset of ["orbital", "studio", "alley", "tabletop"] as const) {
      const s = createStarterScene(preset);
      expect(s.setPreset).toBe(preset);
      expect(s.cameras.length).toBeGreaterThanOrEqual(2);
      expect(s.props.length).toBeGreaterThanOrEqual(1);
      if (preset === "orbital") expect(s.actors).toHaveLength(3);
      if (preset === "alley") expect(s.cameras[0].aspect).toBe("9:16");
    }
  });

  it("computes physically grounded vertical FOV from focal length and aspect ratio", () => {
    const wide = focalLengthToFov(24, "16:9");
    const normal = focalLengthToFov(35, "16:9");
    const tele = focalLengthToFov(85, "16:9");
    expect(wide).toBeGreaterThan(normal);
    expect(normal).toBeGreaterThan(tele);
    // Vertical 9:16 uses taller sensor height on the same 35mm lens than 16:9.
    expect(focalLengthToFov(35, "9:16")).toBeGreaterThan(normal);
  });

  it("computes even export dimensions matching requested aspect ratio", () => {
    expect(aspectRatioValue("16:9")).toBeCloseTo(16 / 9, 4);
    expect(exportDimensions("16:9", 960)).toEqual({ w: 960, h: 540 });
    expect(exportDimensions("9:16", 960)).toEqual({ w: 540, h: 960 });
    expect(exportDimensions("1:1", 960)).toEqual({ w: 960, h: 960 });
    const scope = exportDimensions("2.39:1", 960);
    expect(scope.w).toBe(960);
    expect(scope.h % 2).toBe(0);
    expect(scope.w / scope.h).toBeCloseTo(2.39, 1);
  });

  it("interpolates camera A->B poses smoothly with clamped endpoints", () => {
    const a = { position: [0, 2, 6] as [number, number, number], target: [0, 1, 0] as [number, number, number], focalMm: 28 };
    const b = { position: [2, 1, 2] as [number, number, number], target: [0, 1.5, 0] as [number, number, number], focalMm: 50 };
    expect(interpolatePose(a, b, -0.5)).toEqual(a);
    expect(interpolatePose(a, b, 1.5)).toEqual(b);
    const mid = interpolatePose(a, b, 0.5);
    expect(mid.position[0]).toBeCloseTo(1, 3);
    expect(mid.position[2]).toBeCloseTo(4, 3);
    expect(mid.focalMm).toBeCloseTo(39, 3);
  });

  it("builds a 3D blockout deterministically from natural language", () => {
    const scene = buildSceneFromPrompt("Three people meet at the airlock. Push in from a wide shot.");
    expect(scene.setPreset).toBe("orbital");
    expect(scene.actors).toHaveLength(3);
    expect(scene.cameras[0].focalMm).toBe(24);
    expect(scene.cameras[0].poseA && scene.cameras[0].poseB).toBeTruthy();
    expect(describeCameraMove(scene.cameras[0])).toContain("push-in");

    const vertical = buildSceneFromPrompt("Two detectives in a neon alley, 9:16 low angle orbit");
    expect(vertical.setPreset).toBe("alley");
    expect(vertical.actors).toHaveLength(2);
    expect(vertical.cameras[0].aspect).toBe("9:16");
    expect(describeCameraMove(vertical.cameras[0])).toContain("arc/truck right");

    const table = buildSceneFromPrompt("Perfume bottle commercial on tabletop, 2.39:1 close-up");
    expect(table.setPreset).toBe("tabletop");
    expect(table.cameras[0].aspect).toBe("2.39:1");
    expect(table.cameras[0].focalMm).toBe(50);
  });

  it("describes camera blocking left-to-right with shot size and angle", () => {
    const s = createStarterScene("orbital");
    const desc = describeCameraShot(s, s.cameras[2]);
    expect(desc).toContain("Pilot (left");
    expect(desc).toContain("Commander (center");
    expect(desc).toContain("Engineer (right");
    expect(desc).toContain("16:9");
  });

  it("round-trips previzScene cleanly across workflow JSON and YAML", () => {
    const previzScene = createStarterScene("orbital");
    previzScene.cameras[0].rollDeg = -18;
    const wf = { schemaVersion: 1, name: "Previz Test", nodes: [], edges: [], previzScene };
    const json = serializeWorkflow(wf, "json");
    const yaml = serializeWorkflow(wf, "yaml");
    expect(parseWorkflow(json, "test.json").previzScene?.setPreset).toBe("orbital");
    expect(parseWorkflow(yaml, "test.yaml").previzScene?.actors).toHaveLength(3);
    expect(parseWorkflow(json, "test.json").previzScene?.cameras[0].rollDeg).toBe(-18);
  });

  it("supports ultra-wide/telephoto 12-200mm lenses and clamped Dutch angle roll", () => {
    expect(FOCAL_MIN).toBe(12);
    expect(FOCAL_MAX).toBe(200);
    expect(focalLengthToFov(12, "16:9")).toBeGreaterThan(focalLengthToFov(24, "16:9"));
    expect(focalLengthToFov(200, "16:9")).toBeLessThan(focalLengthToFov(85, "16:9"));

    expect(clampRoll(-90)).toBe(-45);
    expect(clampRoll(90)).toBe(45);
    expect(clampRoll(undefined)).toBe(0);

    const a = { position: [0, 2, 6] as [number, number, number], target: [0, 1, 0] as [number, number, number], focalMm: 14, rollDeg: -15 };
    const b = { position: [0, 1.5, 3] as [number, number, number], target: [0, 1.2, 0] as [number, number, number], focalMm: 135, rollDeg: 15 };
    const mid = interpolatePose(a, b, 0.5);
    expect(mid.rollDeg).toBeCloseTo(0, 3);
    expect(mid.focalMm).toBeCloseTo(74.5, 1);

    const scene = createStarterScene("orbital");
    const dutchCam = { ...scene.cameras[2], rollDeg: -12, poseA: a, poseB: b };
    expect(describeCameraShot(scene, dutchCam)).toContain("Dutch angle -12°");
    expect(describeCameraMove(dutchCam)).toContain("clockwise Dutch roll");
  });
});
