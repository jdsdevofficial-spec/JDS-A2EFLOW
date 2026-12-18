import { describe, expect, it } from "vitest";
import {
  ACTOR_SCALE_MAX,
  ACTOR_SCALE_MIN,
  CAMERA_MOVE_TEMPLATES,
  DEFAULT_PROP_LIGHT,
  FOCAL_MAX,
  FOCAL_MIN,
  PROP_GALLERY,
  PROP_GALLERY_CATEGORIES,
  PROP_LIGHT_COLORS,
  actorScaleVec,
  applyCameraMoveTemplate,
  aspectRatioValue,
  buildSceneFromPrompt,
  clampRoll,
  createGalleryProp,
  createStarterScene,
  describeCameraMove,
  describeCameraShot,
  exportDimensions,
  focalLengthToFov,
  interpolatePose,
  isLightShape,
  sampleCameraMovePose,
} from "../src/lib/previz";
import { collectStoryboardClips } from "../src/lib/storyboard";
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

  it("normalizes scalar/non-uniform actor scales and spawns animal species from prompts", () => {
    expect(actorScaleVec(1.5)).toEqual([1.5, 1.5, 1.5]);
    expect(actorScaleVec([0.05, 9, 1.2])).toEqual([ACTOR_SCALE_MIN, ACTOR_SCALE_MAX, 1.2]);
    expect(actorScaleVec(undefined)).toEqual([1, 1, 1]);

    const mixed = buildSceneFromPrompt("A pilot and a dog meet a horse at the airlock");
    expect(mixed.actors.some((a) => (a.species ?? "human") === "human")).toBe(true);
    expect(mixed.actors.some((a) => a.species === "dog")).toBe(true);
    expect(mixed.actors.some((a) => a.species === "horse")).toBe(true);

    const dragon = buildSceneFromPrompt("A dragon flying overhead");
    expect(dragon.actors.some((a) => a.species === "dragon" && a.pose === "fly")).toBe(true);
  });

  it("collects exported 3D previz snapshot nodes into Storyboard Studio clips", () => {
    const frame = { id: "f1", type: "frame", position: { x: 0, y: 0 }, width: 900, height: 420, data: { title: "Previz Storyboard" } } as any;
    const s1 = { id: "m1", type: "media", position: { x: 40, y: 60 }, data: { media: "image", previzSnap: true, label: "Shot 01", note: "Wide establishing", durationSec: 2.5, items: [{ id: "i1", url: "data:image/jpeg;base64,abc" }] } } as any;
    const s2 = { id: "m2", type: "media", position: { x: 400, y: 60 }, data: { media: "image", previzSnap: true, label: "Shot 02", note: "Close-up", durationSec: 4, items: [{ id: "i2", url: "data:image/jpeg;base64,def" }] } } as any;
    const clips = collectStoryboardClips([frame, s1, s2], [], {}, "f1");
    expect(clips).toHaveLength(2);
    expect(clips[0].title).toBe("Shot 01");
    expect(clips[0].durationSec).toBe(2.5);
    expect(clips[1].caption).toBe("Close-up");
    expect(clips[1].durationSec).toBe(4);
  });

  it("ships curated camera move templates with curved orbit, barrel roll & whip sampling", () => {
    expect(CAMERA_MOVE_TEMPLATES.length).toBeGreaterThanOrEqual(40);
    const ids = new Set(CAMERA_MOVE_TEMPLATES.map((m) => m.id));
    expect(ids.size).toBe(CAMERA_MOVE_TEMPLATES.length);

    const scene = createStarterScene("orbital");
    scene.pillMode = true;
    const baseCam = scene.cameras[0];

    // 360 orbit maintains radius and never plows through center target.
    const orbitCam = applyCameraMoveTemplate(baseCam, "CAM48-OrbitWalk", scene);
    expect(orbitCam.movePath).toBe("orbit360");
    expect(describeCameraMove(orbitCam)).toContain("Orbit 360°");
    const r0 = Math.hypot(orbitCam.poseA!.position[0] - orbitCam.poseA!.target[0], orbitCam.poseA!.position[2] - orbitCam.poseA!.target[2]);
    const mid = sampleCameraMovePose(orbitCam, 0.5);
    const rMid = Math.hypot(mid.position[0] - mid.target[0], mid.position[2] - mid.target[2]);
    expect(rMid).toBeCloseTo(r0, 1);

    // 180 orbit stays on perimeter at midpoint.
    const arcCam = applyCameraMoveTemplate(baseCam, "CAM06-Orbit", scene);
    const arcMid = sampleCameraMovePose(arcCam, 0.5);
    const arcDist = Math.hypot(arcMid.position[0] - arcMid.target[0], arcMid.position[2] - arcMid.target[2]);
    expect(arcDist).toBeGreaterThan(1.5);

    // Barrel roll sweeps a full 360°.
    const rollCam = applyCameraMoveTemplate(baseCam, "CAM28-BarrelRoll", scene);
    expect(sampleCameraMovePose(rollCam, 1).rollDeg).toBeCloseTo(360, 1);

    // Whip pan holds near A at t=0.25 compared to linear.
    const whipCam = applyCameraMoveTemplate(baseCam, "CAM13-WhipPan", scene);
    const whipQ = sampleCameraMovePose(whipCam, 0.25);
    expect(Math.abs(whipQ.target[0] - whipCam.poseA!.target[0])).toBeLessThan(0.4);

    // Dolly zoom changes focal length inversely against distance.
    const dzCam = applyCameraMoveTemplate(baseCam, "CAM05-DollyZoom", scene);
    expect(dzCam.poseB!.focalMm).toBeGreaterThan(dzCam.poseA!.focalMm);

    // Round-trip pillMode and camera template metadata across JSON workflow serialization.
    scene.cameras[0] = orbitCam;
    const wf = { schemaVersion: 1, name: "Moves Test", nodes: [], edges: [], previzScene: scene };
    const parsed = parseWorkflow(serializeWorkflow(wf, "json"), "moves.json");
    expect(parsed.previzScene?.pillMode).toBe(true);
    expect(parsed.previzScene?.cameras[0].moveTemplateId).toBe("CAM48-OrbitWalk");
  });

  it("adds practical light-source props and round-trips them through workflow JSON", () => {
    // Fixture shapes are recognized as light sources with sane defaults.
    expect(isLightShape("lamp")).toBe(true);
    expect(isLightShape("neon")).toBe(true);
    expect(isLightShape("bulb")).toBe(true);
    expect(isLightShape("crate")).toBe(false);
    expect(DEFAULT_PROP_LIGHT.intensity).toBeGreaterThan(0);
    expect(DEFAULT_PROP_LIGHT.distance).toBeGreaterThan(0);
    expect(PROP_LIGHT_COLORS.length).toBeGreaterThanOrEqual(6);

    // The prompt parser spawns a glowing neon tube with an active light when "neon" is named.
    const scene = buildSceneFromPrompt("detective under a neon sign, low angle");
    const neon = scene.props.find((p) => p.shape === "neon");
    expect(neon).toBeTruthy();
    expect(neon!.light?.intensity).toBeGreaterThan(0);
    expect(neon!.emissive).toBeTruthy();

    // Any prop shape may carry a practical light; it survives JSON round-trip intact.
    scene.props.push({
      id: "prop-lamp",
      label: "Key Lamp",
      shape: "lamp",
      color: "#fde68a",
      position: [2, 0.85, -1],
      rotationY: 0,
      scale: [0.7, 1.7, 0.7],
      visible: true,
      light: { color: "#93c5fd", intensity: 7, distance: 20 },
    });
    const wf = { schemaVersion: 1, name: "Light Test", nodes: [], edges: [], previzScene: scene };
    const parsed = parseWorkflow(serializeWorkflow(wf, "json"), "light.json");
    const back = parsed.previzScene?.props.find((p) => p.id === "prop-lamp");
    expect(back?.shape).toBe("lamp");
    expect(back?.light).toEqual({ color: "#93c5fd", intensity: 7, distance: 20 });
  });

  it("ships an extensive prop gallery and spawns scenery props from prompts", () => {
    // 26 curated shapes across 6 categories, each with a unique shape id and sane footprint.
    expect(PROP_GALLERY.length).toBeGreaterThanOrEqual(24);
    const shapes = new Set(PROP_GALLERY.map((i) => i.shape));
    expect(shapes.size).toBe(PROP_GALLERY.length);
    expect(PROP_GALLERY_CATEGORIES).toHaveLength(6);
    expect(new Set(PROP_GALLERY.map((i) => i.category)).size).toBe(6);
    for (const item of PROP_GALLERY) {
      expect(item.scale.every((v) => v > 0 && v <= 12)).toBe(true);
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.hint.length).toBeGreaterThan(0);
    }
    // Named essentials from the request are all present.
    for (const shape of ["tree", "car", "house", "bridge", "pine", "truck", "bus", "fence", "bench"] as const) {
      expect(shapes.has(shape)).toBe(true);
    }

    // Prompt parsing spawns matched scenery (capped at 3) standing on the floor.
    const scene = buildSceneFromPrompt("a car parked beside a house near the bridge");
    const got = new Set(scene.props.map((p) => p.shape));
    expect(got.has("car")).toBe(true);
    expect(got.has("house")).toBe(true);
    expect(got.has("bridge")).toBe(true);
    const spawned = scene.props.filter((p) => ["car", "house", "bridge"].includes(p.shape));
    expect(spawned.length).toBeLessThanOrEqual(3);
    for (const p of spawned) expect(p.position[1]).toBeCloseTo(p.scale[1] / 2, 5);

    // Gallery helper stages props on the floor; fixtures come pre-lit.
    const tree = createGalleryProp(PROP_GALLERY.find((i) => i.shape === "tree")!, 0);
    expect(tree.position[1]).toBeCloseTo(tree.scale[1] / 2, 5);
    const lamp = createGalleryProp(PROP_GALLERY.find((i) => i.shape === "lamp")!, 1);
    expect(lamp.light?.intensity).toBeGreaterThan(0);
    expect(isLightShape(lamp.shape)).toBe(true);
  });
});
