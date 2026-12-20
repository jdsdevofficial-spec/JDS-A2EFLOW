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
  duplicatePrevizShot,
  reviseApprovedPrevizShot,
  snapshotPrevizScene,
  exportDimensions,
  focalLengthToFov,
  estimateDepthOfField,
  interpolatePose,
  isLightShape,
  sampleCameraMovePose,
  setCameraFocalMm,
  setCameraRollDeg,
  SHOT_PROMPT_MAX,
  SOUL_BRIEF_MAX,
  soulBrief,
  type PrevizCamera,
} from "../src/lib/previz";
import { analyzeShotContinuity, shotGenerationPrompt, totalPlannedDuration } from "../src/lib/previzProduction";
import { collectStoryboardClips } from "../src/lib/storyboard";
import { buildPrevizShotNode } from "../src/lib/previzShot";
import { measurePrevizMetrics } from "../src/lib/previzMetrics";
import { MODELS } from "../src/lib/registry";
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

  it("uses the selected sensor for field of view and gives a thin-lens depth-of-field estimate", () => {
    expect(focalLengthToFov(35, "16:9", "aps-c")).toBeLessThan(focalLengthToFov(35, "16:9", "full-frame"));
    const shallow = estimateDepthOfField(85, 1.4, 3, "full-frame");
    const deep = estimateDepthOfField(24, 8, 3, "full-frame");
    expect(shallow.totalM).not.toBeNull();
    expect(deep.totalM).toBeGreaterThan(shallow.totalM!);
    expect(shallow.nearM).toBeLessThan(3);
    expect(shallow.farM).toBeGreaterThan(3);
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

  it("supports selectable movement curves and evenly spaced editable path waypoints", () => {
    const a = { position: [0, 2, 6] as [number, number, number], target: [0, 1, 0] as [number, number, number], focalMm: 24, focusDistanceM: 2 };
    const b = { position: [10, 2, 6] as [number, number, number], target: [0, 1, 0] as [number, number, number], focalMm: 50, focusDistanceM: 8 };
    expect(interpolatePose(a, b, 0.25, "linear").position[0]).toBe(2.5);
    expect(interpolatePose(a, b, 0.25, "ease-in").position[0]).toBeCloseTo(0.625);
    expect(interpolatePose(a, b, 0.25, "ease-out").position[0]).toBeCloseTo(4.375);
    const cam = { ...createStarterScene("studio").cameras[0], poseA: a, poseB: b, waypoints: [{ position: [5, 4, 3] as [number, number, number], target: [0, 1, 0] as [number, number, number], focalMm: 35, focusDistanceM: 4 }], moveEasing: "linear" as const };
    expect(sampleCameraMovePose(cam, 0.5)).toMatchObject({ position: [5, 4, 3], focalMm: 35, focusDistanceM: 4 });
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

    const portrait = buildSceneFromPrompt("Dramatic portrait, slow dolly, 85mm APS-C f/1.4 focus distance 2.5m, film noir, ease-out");
    expect(portrait.cameras[0]).toMatchObject({ focalMm: 85, sensorFormat: "aps-c", apertureF: 1.4, focusDistanceM: 2.5, moveEasing: "ease-out" });
    expect(portrait.lightPreset).toBe("film-noir");
    expect(describeCameraShot(portrait, portrait.cameras[0])).toContain("85mm");
  });

  it("describes camera blocking left-to-right with shot size and angle", () => {
    const s = createStarterScene("orbital");
    const desc = describeCameraShot(s, s.cameras[2]);
    expect(desc).toContain("Pilot (left");
    expect(desc).toContain("Commander (center");
    expect(desc).toContain("Engineer (right");
    expect(desc).toContain("16:9");
  });

  it("reports adjacent-shot continuity issues and totals planned scene duration", () => {
    const base = createStarterScene("studio");
    const firstScene = snapshotPrevizScene(base);
    const nextScene = structuredClone(firstScene);
    nextScene.actors[0].costume = "blue coat";
    nextScene.lightPreset = "neon";
    const firstCamera = { ...base.cameras[0], position: [0, 2, 5] as [number, number, number], target: [0, 1, 0] as [number, number, number] };
    const reverseCamera = { ...base.cameras[0], position: [0, 2, -5] as [number, number, number], target: [0, 1, 0] as [number, number, number] };
    const shots = [
      { id: "one", label: "One", durationSec: 2, cameraId: firstCamera.id, cameraSnapshot: firstCamera, sceneSnapshot: firstScene } as any,
      { id: "two", label: "Two", durationSec: 4, cameraId: reverseCamera.id, cameraSnapshot: reverseCamera, sceneSnapshot: nextScene } as any,
    ];
    const findings = analyzeShotContinuity(shots);
    expect(findings.some((finding) => finding.category === "cast" && finding.message.includes("visual blockout"))).toBe(true);
    expect(findings.some((finding) => finding.category === "lighting")).toBe(true);
    expect(findings.some((finding) => finding.category === "screen-direction")).toBe(true);
    expect(totalPlannedDuration(shots)).toBe(6);
    const generationPrompt = shotGenerationPrompt({ ...shots[1], prompt: "A quiet reverse angle", dialogue: "We made it.", soundEffects: "rain on glass", lightingNotes: "cool backlight", transition: "match-cut", shotSize: "close-up", cameraAngle: "low", subject: "Pilot at airlock" });
    expect(generationPrompt).toContain("A quiet reverse angle");
    expect(generationPrompt).toContain("Dialogue: We made it.");
    expect(generationPrompt).toContain("Transition into next shot: match-cut");
  });

  it("reports revision-linked funnel timings and unit-safe estimate variance", () => {
    const scene = createStarterScene("orbital");
    scene.snaps = [{
      id: "shot-kpi", label: "KPI shot", cameraId: "cam", dataUrl: "data:image/jpeg;base64,x", prompt: "Move in",
      previewCapturedAt: 100, createdAt: 150, revision: 1, approvalState: "approved", approvedAt: 1000,
    }];
    const node = { id: "run-1", type: "model", position: { x: 0, y: 0 }, data: { previzShotId: "shot-kpi", previzShotRevision: 1 } } as any;
    const metrics = measurePrevizMetrics(scene, [node], {
      [node.id]: { status: "done", takes: [{ id: "take-1", createdAt: 4000, durationMs: 2000, modelId: "wan", modelName: "Wan", params: {}, results: [{ type: "video", url: "https://cdn.test/out.mp4" }], quoteCredits: 100, quoteUnit: "credits", runGateway: "a2e", coins: 120 }] },
    });
    expect(metrics.previewToShotMedianMs).toBe(50);
    expect(metrics.approvalToGenerationRatePct).toBe(100);
    expect(metrics.medianApprovalToRunMs).toBe(1000);
    expect(metrics.medianApprovalToResultMs).toBe(3000);
    expect(metrics.revisionLinkageRatePct).toBe(100);
    expect(metrics.estimateVariance.creditsMeanAbsolutePct).toBe(20);
    expect(metrics.estimateVariance.usdMeanAbsolutePct).toBeNull();
  });

  it("builds an approved shot run node with revision provenance, prompt, settings and a safe failure for unknown models", () => {
    const model = MODELS.find((entry) => entry.kind === "video")!;
    const shot = {
      id: "shot-1", label: "Airlock push", cameraId: "cam-1", dataUrl: "data:image/jpeg;base64,frame", prompt: "Slow push toward the airlock.",
      modelId: model.id, modelParams: { duration: 4 }, revision: 3, approvalState: "approved" as const, createdAt: 1, references: ["https://example.test/ref.jpg"], dialogue: "Hold the door.", transition: "match-cut" as const, shotNumber: 4,
    };
    const node = buildPrevizShotNode(shot, { x: 300, y: 500 });
    expect(node.type).toBe("model");
    expect(node.data.modelId).toBe(model.id);
    expect(node.data.params.prompt).toContain(shot.prompt);
    expect(node.data.params.prompt).toContain("Dialogue: Hold the door.");
    expect(node.data.params.prompt).toContain("Transition into next shot: match-cut");
    expect(node.data.params.duration).toBe(4);
    expect(node.data.previzShotId).toBe(shot.id);
    expect(node.data.previzShotRevision).toBe(3);
    expect(node.data.manual).toBeDefined();
    expect(() => buildPrevizShotNode({ ...shot, modelId: "missing-model" }, { x: 0, y: 0 })).toThrow(/video model/i);
  });

  it("round-trips previzScene cleanly across workflow JSON and YAML", () => {
    const previzScene = createStarterScene("orbital");
    previzScene.cameras[0].rollDeg = -18;
    previzScene.cameras[0].sensorFormat = "aps-c";
    previzScene.cameras[0].apertureF = 1.4;
    previzScene.movePresets = [{ id: "move-a", label: "Custom push", path: "linear", durationSec: 3, easing: "ease-out", poseA: { position: [0, 2, 6], target: [0, 1, 0], focalMm: 35 }, poseB: { position: [0, 2, 3], target: [0, 1, 0], focalMm: 50 } }];
    const storyboardPlan = { frameId: "frame-1", order: ["clip-2", "clip-1"], durations: { "clip-1": 2.5 }, sourceInSec: { "clip-2": 1.25 }, audioTracks: [{ id: "music-1", url: "https://cdn.test/music.mp3", label: "Music", startSec: 0.5, gain: 0.8 }], aspect: "16:9" as const, burnCaptions: false };
    const wf = { schemaVersion: 1, name: "Previz Test", nodes: [], edges: [], previzScene, storyboardPlan };
    const json = serializeWorkflow(wf, "json");
    const yaml = serializeWorkflow(wf, "yaml");
    expect(parseWorkflow(json, "test.json").previzScene?.setPreset).toBe("orbital");
    expect(parseWorkflow(yaml, "test.yaml").previzScene?.actors).toHaveLength(3);
    expect(parseWorkflow(json, "test.json").previzScene?.cameras[0].rollDeg).toBe(-18);
    expect(parseWorkflow(json, "test.json").previzScene?.cameras[0].sensorFormat).toBe("aps-c");
    expect(parseWorkflow(json, "test.json").previzScene?.movePresets?.[0].label).toBe("Custom push");
    expect(parseWorkflow(json, "test.json").storyboardPlan).toEqual(storyboardPlan);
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
    const orbitCam = applyCameraMoveTemplate(baseCam, "CAM48-OrbitWalk");
    expect(orbitCam.movePath).toBe("orbit360");
    expect(describeCameraMove(orbitCam)).toContain("Orbit 360°");
    const r0 = Math.hypot(orbitCam.poseA!.position[0] - orbitCam.poseA!.target[0], orbitCam.poseA!.position[2] - orbitCam.poseA!.target[2]);
    const mid = sampleCameraMovePose(orbitCam, 0.5);
    const rMid = Math.hypot(mid.position[0] - mid.target[0], mid.position[2] - mid.target[2]);
    expect(rMid).toBeCloseTo(r0, 1);

    // 180 orbit stays on perimeter at midpoint.
    const arcCam = applyCameraMoveTemplate(baseCam, "CAM06-Orbit");
    const arcMid = sampleCameraMovePose(arcCam, 0.5);
    const arcDist = Math.hypot(arcMid.position[0] - arcMid.target[0], arcMid.position[2] - arcMid.target[2]);
    expect(arcDist).toBeGreaterThan(1.5);

    // Barrel roll sweeps a full 360°.
    const rollCam = applyCameraMoveTemplate(baseCam, "CAM28-BarrelRoll");
    expect(sampleCameraMovePose(rollCam, 1).rollDeg).toBeCloseTo(360, 1);

    // Whip pan holds near A at t=0.25 compared to linear.
    const whipCam = applyCameraMoveTemplate(baseCam, "CAM13-WhipPan");
    const whipQ = sampleCameraMovePose(whipCam, 0.25);
    expect(Math.abs(whipQ.target[0] - whipCam.poseA!.target[0])).toBeLessThan(0.4);

    // Dolly zoom changes focal length inversely against distance.
    const dzCam = applyCameraMoveTemplate(baseCam, "CAM05-DollyZoom");
    expect(dzCam.poseB!.focalMm).toBeGreaterThan(dzCam.poseA!.focalMm);

    // Round-trip pillMode and camera template metadata across JSON workflow serialization.
    scene.cameras[0] = orbitCam;
    const wf = { schemaVersion: 1, name: "Moves Test", nodes: [], edges: [], previzScene: scene };
    const parsed = parseWorkflow(serializeWorkflow(wf, "json"), "moves.json");
    expect(parsed.previzScene?.pillMode).toBe(true);
    expect(parsed.previzScene?.cameras[0].moveTemplateId).toBe("CAM48-OrbitWalk");
  });

  it("builds every move around the Look Target and never moves the target itself", () => {
    // The starter set has a cast — the previous focus was the actors' centroid, which yanked
    // the Look Target off the user's aim the moment a template was applied.
    const scene = createStarterScene("orbital");
    const aim = [2.4, 1.35, -1.2] as [number, number, number];
    const cam = { ...scene.cameras[0], target: [...aim] as [number, number, number] };

    const push = applyCameraMoveTemplate(cam, "CAM03-PushIn");
    // The target is locked on location: applying the move repositions the camera only.
    expect(push.target).toEqual(aim);
    // Poses are built on the Look Target — both aims sit exactly on it…
    expect(push.poseA!.target).toEqual(aim);
    expect(push.poseB!.target).toEqual(aim);
    // …and the push travels toward it.
    const d = (p: [number, number, number]) => Math.hypot(p[0] - aim[0], p[1] - aim[1], p[2] - aim[2]);
    expect(d(push.poseB!.position)).toBeLessThan(d(push.poseA!.position));

    // Sampling keeps the aim on the target for the whole move — no drift as the camera travels.
    for (const t of [0, 0.35, 0.7, 1]) {
      expect(sampleCameraMovePose(push, t).target).toEqual(aim);
    }

    // A curved path orbits the Look Target too: constant radius around it, never the cast.
    const orbit = applyCameraMoveTemplate(cam, "CAM48-OrbitWalk");
    const r0 = Math.hypot(orbit.poseA!.position[0] - aim[0], orbit.poseA!.position[2] - aim[2]);
    const mid = sampleCameraMovePose(orbit, 0.5);
    const rMid = Math.hypot(mid.position[0] - aim[0], mid.position[2] - aim[2]);
    expect(rMid).toBeCloseTo(r0, 1);
  });

  it("carries a linked soul's ≤200-char brief into shot prompts and serializes the link", () => {
    const scene = createStarterScene("orbital");
    const long = "Red hair, freckles, green eyes, denim jacket, always smiling. ".repeat(8);
    expect(long.length).toBeGreaterThan(SOUL_BRIEF_MAX);

    // soulBrief caps at 200 characters with an ellipsis and passes short text through.
    const brief = soulBrief(long);
    expect(brief.length).toBe(SOUL_BRIEF_MAX);
    expect(brief.endsWith("…")).toBe(true);
    expect(soulBrief("  short  ")).toBe("short");
    expect(soulBrief("   ")).toBe("");

    // Only a linked actor carries the brief into the prompt — capped, never "undefined".
    const linked = { ...scene, actors: scene.actors.map((a, i) => (i === 0 ? { ...a, soulId: "char-1" } : a)) };
    const cam = linked.cameras[0];
    const plain = describeCameraShot(linked, cam);
    const withSouls = describeCameraShot(linked, cam, { "char-1": long });
    expect(withSouls).toContain(brief.slice(0, 48));
    expect(withSouls.length - plain.length).toBe(SOUL_BRIEF_MAX + 3); // " — " + the capped brief
    expect(describeCameraShot(linked, cam)).not.toContain("undefined");
    // An unlinked cast carries no identity even when a lookup is supplied.
    expect(describeCameraShot(scene, cam, { "char-1": long })).not.toContain(brief.slice(0, 48));

    // The soul link survives workflow JSON round-trips.
    const wf = { schemaVersion: 1, name: "Souls", nodes: [], edges: [], previzScene: linked };
    const parsed = parseWorkflow(serializeWorkflow(wf, "json"), "souls.json");
    expect(parsed.previzScene?.actors[0].soulId).toBe("char-1");
  });

  it("keeps the shot prompt under A2E's silent 2,000-char truncation and states the move once", () => {
    const scene = createStarterScene("orbital");
    scene.name = "Hangar Bay";
    // A big cast with full briefs would otherwise sail past the wire limit.
    const brief = "Red hair, freckles, green eyes, denim jacket, always smiling. ".repeat(4).trim();
    scene.actors = Array.from({ length: 8 }, (_, i) => ({
      ...scene.actors[0],
      id: `a${i}`,
      label: `Character ${i + 1}`,
      soulId: `c${i}`,
      visible: true,
    }));
    const souls = Object.fromEntries(scene.actors.map((a) => [a.soulId!, brief]));
    const cam: PrevizCamera = { ...scene.cameras[0], poseA: { position: [4, 1.6, 5], target: [0, 1, 0], focalMm: 35, rollDeg: 0 }, poseB: { position: [1.5, 1.6, 2], target: [0, 1, 0], focalMm: 50, rollDeg: 0 } };

    const shot = describeCameraShot(scene, cam, souls);
    expect(shot.length).toBeLessThanOrEqual(SHOT_PROMPT_MAX);
    expect(shot.length).toBeGreaterThan(1000); // the cap trims, it does not gut the prompt

    // The move is stated exactly once, inside describeCameraShot — video composers must not
    // append " Move: …" again (the doubled instruction shipped for weeks and ate prompt budget).
    expect(shot.match(/Camera move:/g)).toHaveLength(1);
    expect(shot).not.toMatch(/Move: .*Move:/);
    // Without poses there is no move to state at all.
    const still = { ...scene.cameras[0], poseA: undefined, poseB: undefined };
    expect(describeCameraShot(scene, still)).not.toContain("Camera move:");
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
    // Curated shapes across 6 categories, each with a unique shape id and sane footprint.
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
    for (const shape of ["tree", "oak-tree", "birch", "willow", "mountain", "mountain-range", "car", "house", "building", "church", "wedding-arch", "aisle-runner", "altar", "pew", "bridge", "pine", "truck", "bus", "train", "boat", "airplane", "bed", "fence", "bench"] as const) {
      expect(shapes.has(shape)).toBe(true);
    }
    expect(PROP_GALLERY.find((item) => item.shape === "car")?.hint).toMatch(/detailed visible cabin.*seats.*dashboard.*steering wheel/i);

    // Species and terrain names resolve to their distinct gallery shapes.
    const variedTrees = buildSceneFromPrompt("An oak tree, birch, and weeping willow");
    expect(variedTrees.props.map((prop) => prop.shape)).toEqual(expect.arrayContaining(["oak-tree", "birch", "willow"]));
    const alpine = buildSceneFromPrompt("A mountain range behind the valley");
    expect(alpine.props.some((prop) => prop.shape === "mountain-range")).toBe(true);
    expect(alpine.props.some((prop) => prop.shape === "mountain")).toBe(false);

    // Wedding prompts assemble a reusable outdoor ceremony set or a detailed church interior.
    const outdoorWedding = buildSceneFromPrompt("A romantic outdoor wedding ceremony with an aisle and floral arch");
    expect(outdoorWedding.props.map((prop) => prop.shape)).toEqual(expect.arrayContaining(["wedding-arch", "aisle-runner", "altar", "pew", "flower"]));
    expect(outdoorWedding.props.filter((prop) => prop.shape === "pew")).toHaveLength(6);
    const churchWedding = buildSceneFromPrompt("A bride and groom wedding inside a church");
    expect(churchWedding.props.some((prop) => prop.shape === "church")).toBe(true);
    expect(churchWedding.props.filter((prop) => prop.shape === "flower")).toHaveLength(2);
    const churchInterior = buildSceneFromPrompt("A quiet chapel interior");
    expect(churchInterior.props.some((prop) => prop.shape === "church")).toBe(true);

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

  it("follows the side-panel focal length and Dutch angle in camera move templates", () => {
    // The panel is the source of truth: applying a template keeps the configured
    // focal/roll and re-bases the template's own deltas onto them; later panel
    // edits re-aim the whole active move curve by the same delta.
    const scene = createStarterScene("orbital");
    const panelCam = { ...scene.cameras[0], focalMm: 70, rollDeg: -12 };

    // Lens zoom deltas survive the rebase: CAM05 authors 24mm → 85mm (+61) raw.
    const dz = applyCameraMoveTemplate(panelCam, "CAM05-DollyZoom");
    expect(dz.focalMm).toBe(70); // panel preserved
    expect(dz.rollDeg).toBe(-12);
    expect(dz.poseA!.focalMm).toBe(70); // panel as the start of the curve
    expect(dz.poseB!.focalMm).toBe(131); // 85 + 46 rebase — template zoom intact
    expect(dz.poseA!.rollDeg).toBe(-12);
    expect(dz.poseB!.rollDeg).toBe(-12);

    // A constant Dutch hold follows the panel instead of its authored -18°…
    const hold = applyCameraMoveTemplate(panelCam, "CAM26-DutchAngle");
    expect(hold.poseA!.rollDeg).toBe(-12);
    expect(hold.poseB!.rollDeg).toBe(-12);
    // …but at panel 0° the authored tilt is what makes the template work, so it stays.
    const holdFlat = applyCameraMoveTemplate({ ...panelCam, rollDeg: 0 }, "CAM26-DutchAngle");
    expect(holdFlat.poseA!.rollDeg).toBe(-18);
    expect(holdFlat.poseB!.rollDeg).toBe(-18);
    expect(holdFlat.rollDeg).toBe(0);

    // A Dutch swing stays relative to the panel base (authored 0° → -24°).
    const dutchPush = applyCameraMoveTemplate(panelCam, "CAM27-DutchPush");
    expect(dutchPush.poseA!.rollDeg).toBe(-12);
    expect(dutchPush.poseB!.rollDeg).toBe(-36);

    // The barrel roll keeps its full 360° turn on top of the configured Dutch.
    const br = applyCameraMoveTemplate(panelCam, "CAM28-BarrelRoll");
    expect(br.poseA!.rollDeg).toBe(-12);
    expect(br.poseB!.rollDeg).toBe(-12); // the turn is authored by the sampler
    expect(sampleCameraMovePose(br, 0).rollDeg).toBeCloseTo(-12, 1);
    expect(sampleCameraMovePose(br, 0.5).rollDeg).toBeCloseTo(168, 1);
    expect(sampleCameraMovePose(br, 1).rollDeg).toBeCloseTo(348, 1); // -12 + 360

    // Sampling carries the configured lens through the whole move (CAM03: +8mm raw).
    const pushIn = applyCameraMoveTemplate(panelCam, "CAM03-PushIn");
    expect(pushIn.focalMm).toBe(70);
    expect(pushIn.poseA!.focalMm).toBe(70);
    expect(pushIn.poseB!.focalMm).toBe(78);
    expect(sampleCameraMovePose(pushIn, 0.5).focalMm).toBeCloseTo(74, 1);

    // Dialing the panel after applying re-aims the entire move curve by the delta.
    const wider = setCameraFocalMm(pushIn, 85); // +15mm
    expect(wider.focalMm).toBe(85);
    expect(wider.poseA!.focalMm).toBe(85);
    expect(wider.poseB!.focalMm).toBe(93);
    const steeper = setCameraRollDeg(pushIn, -20); // -8°
    expect(steeper.rollDeg).toBe(-20);
    expect(steeper.poseA!.rollDeg).toBe(-20);
    expect(steeper.poseB!.rollDeg).toBe(-20);

    // Without an active move the setters just set the panel field.
    const plain = setCameraFocalMm({ ...scene.cameras[0], poseA: undefined, poseB: undefined }, 85);
    expect(plain.focalMm).toBe(85);
    expect(setCameraRollDeg(plain, 30).rollDeg).toBe(30);
  });

  it("generates full scene settings from the setting input (street full of cars)", () => {
    // "street full of cars" → two lanes of traffic between buildings, lit lamps, sign.
    const street = buildSceneFromPrompt("street full of cars");
    const cars = street.props.filter((p) => p.shape === "car");
    expect(cars.length).toBeGreaterThanOrEqual(8); // "full of" → max quantity
    expect(street.props.some((p) => p.shape === "building")).toBe(true);
    expect(street.props.some((p) => p.shape === "box" && p.color === "#1e293b")).toBe(true); // asphalt
    expect(street.props.some((p) => p.shape === "lamp" && !!p.light)).toBe(true);
    expect(new Set(cars.map((c) => Number(c.position[0].toFixed(1)))).size).toBe(2); // two lanes
    expect(street.actors.length).toBeGreaterThan(0); // the cast survives the new setting

    // Explicit counts are honored exactly, with no stray generic spawns.
    const lot = buildSceneFromPrompt("parking lot with 10 cars");
    expect(lot.props.filter((p) => p.shape === "car")).toHaveLength(10);
    expect(lot.props.some((p) => p.shape === "sign")).toBe(true);

    // Nature settings scatter deterministically.
    const forest = buildSceneFromPrompt("a quiet forest");
    expect(forest.props.filter((p) => p.shape === "tree" || p.shape === "pine").length).toBeGreaterThanOrEqual(8);

    const beach = buildSceneFromPrompt("sunny beach");
    expect(beach.props.some((p) => p.shape === "palm")).toBe(true);
    expect(beach.props.some((p) => p.color === "#0369a1")).toBe(true); // water line
    expect(beach.lightPreset).toBe("golden");

    const room = buildSceneFromPrompt("meeting room with 2 tables");
    expect(room.props.filter((p) => p.shape === "table")).toHaveLength(2);
    expect(room.props.some((p) => p.shape === "wall")).toBe(true);

    // New location presets assemble deterministic, location-specific blocking sets.
    const airport = buildSceneFromPrompt("airport with 2 planes");
    expect(airport.props.filter((p) => p.shape === "airplane")).toHaveLength(2);
    expect(airport.props.some((p) => p.shape === "building")).toBe(true);
    const station = buildSceneFromPrompt("busy train station");
    expect(station.setPreset).toBe("studio");
    expect(station.props.some((p) => p.shape === "train")).toBe(true);
    expect(station.props.some((p) => p.shape === "bench")).toBe(true);
    const harbor = buildSceneFromPrompt("harbor with 3 boats");
    expect(harbor.props.filter((p) => p.shape === "boat")).toHaveLength(3);
    expect(harbor.props.some((p) => p.color === "#0369a1")).toBe(true);
    const hospital = buildSceneFromPrompt("hospital ward with 3 beds");
    expect(hospital.props.filter((p) => p.shape === "bed")).toHaveLength(3);
    const bedroom = buildSceneFromPrompt("cozy bedroom");
    expect(bedroom.props.some((p) => p.shape === "bed")).toBe(true);
    const classroom = buildSceneFromPrompt("classroom with 12 students");
    expect(classroom.props.filter((p) => p.shape === "table")).toHaveLength(13); // teacher desk + 12 student desks
    const farm = buildSceneFromPrompt("farmhouse and barn on a farm");
    expect(farm.props.filter((p) => p.shape === "building")).toHaveLength(1);
    expect(farm.props.some((p) => p.shape === "fence")).toBe(true);
    const desert = buildSceneFromPrompt("desert dunes at sunset");
    expect(desert.props.some((p) => p.shape === "mountain-range")).toBe(true);
    expect(desert.props.some((p) => p.color === "#d6a75d")).toBe(true);
    const mountainSet = buildSceneFromPrompt("alpine mountain vista");
    expect(mountainSet.props.some((p) => p.shape === "mountain-range")).toBe(true);
    expect(mountainSet.props.some((p) => p.shape === "pine")).toBe(true);

    // Shot-only prompts keep the classic blockout behavior.
    const airlock = buildSceneFromPrompt("Three people meet at the airlock. Push in from a wide shot.");
    expect(airlock.setPreset).toBe("orbital");
    expect(airlock.actors).toHaveLength(3);
    expect(airlock.props.some((p) => p.shape === "car")).toBe(false);
  });

  it("sits characters inside the car for in-car settings", () => {
    const solo = buildSceneFromPrompt("character sitting inside the car");
    expect(solo.props.filter((p) => p.shape === "car")).toHaveLength(1);
    expect(solo.actors).toHaveLength(1);
    const driver = solo.actors[0];
    expect(driver.pose).toBe("sit");
    expect(driver.scale).toBeCloseTo(0.34);
    expect(driver.position[1]).toBeCloseTo(0.38); // torso in the window band, head under the roof
    expect(Math.abs(driver.position[0])).toBeLessThan(1.3); // inside the cabin
    expect(Math.abs(driver.position[2])).toBeLessThan(0.4);

    // Word counts and seating: two occupants in two seats, road staged for "on a street".
    const pair = buildSceneFromPrompt("two people sitting in the car on a street");
    expect(pair.actors).toHaveLength(2);
    expect(pair.actors.every((a) => a.pose === "sit")).toBe(true);
    expect(new Set(pair.actors.map((a) => Number(a.position[0].toFixed(2)))).size).toBe(2);
    expect(pair.props.some((p) => p.shape === "box" && p.color === "#1e293b")).toBe(true); // asphalt
    expect(pair.props.filter((p) => p.shape === "car")).toHaveLength(3); // hero + 2 parked

    // Animals ride along in the sit pose with their own species colors.
    const dog = buildSceneFromPrompt("dog sitting in the car");
    expect(dog.actors).toHaveLength(1);
    expect(dog.actors[0].species).toBe("dog");
    expect(dog.actors[0].pose).toBe("sit");
    expect(dog.actors[0].scale).toBeCloseTo(0.45);

    // Plain car mentions without in-car phrasing keep the standing cast.
    const street = buildSceneFromPrompt("street full of cars");
    expect(street.actors.every((a) => a.pose !== "sit")).toBe(true);
    expect(street.props.filter((p) => p.shape === "car").length).toBeGreaterThanOrEqual(4);
  });

  it("states where a camera move ends (camera-continuity skill)", () => {
    const scene = createStarterScene("orbital");
    const moving: PrevizCamera = {
      ...scene.cameras[0],
      poseA: { position: [0, 2.2, 6.5], target: [0, 1.1, 0], focalMm: 35 },
      poseB: { position: [0, 1.6, 3.4], target: [0, 1.1, 0], focalMm: 50 },
    };
    // One movement, and where it ends: poseB sits 3.4 away → medium shot.
    expect(describeCameraMove(moving)).toContain("ending on a medium shot");
    const landing_close: PrevizCamera = { ...moving, poseB: { position: [0, 1.3, 1.8], target: [0, 1.1, 0], focalMm: 50 } };
    expect(describeCameraMove(landing_close)).toContain("ending on a close-up");

    // No landing pose → no landing claim anywhere in the shot prompt.
    const still: PrevizCamera = { ...scene.cameras[0], poseA: undefined, poseB: undefined };
    expect(describeCameraMove(still)).not.toContain("ending on");
    expect(describeCameraShot(scene, still)).not.toContain("ending on");
  });

  it("adds a scene-supported light response and reports real practicals only", () => {
    const scene = createStarterScene("orbital");
    const desc = describeCameraShot(scene, scene.cameras[0]);
    expect(desc).toContain("orbital lighting — cool overhead key with blue edge separation");
    // No lit prop in the starter set → no practical, and never an invented fixture.
    expect(desc).not.toContain("practical");
    expect(desc).not.toMatch(/\b(lamp|bulb|sconce)\b/i);

    // A prop that actually emits light is reported by name (material-light: real sources only).
    const lit = { ...scene, props: scene.props.map((p) => (p.id === "prop-arch" ? { ...p, light: DEFAULT_PROP_LIGHT } : p)) };
    expect(describeCameraShot(lit, lit.cameras[0])).toContain("practical glow from the airlock gate");

    // The neon alley set gets its own response cue.
    const alley = createStarterScene("alley");
    expect(describeCameraShot(alley, alley.cameras[0])).toContain("cyan-magenta rims");
  });

  it("archives approved shot revisions and duplicates as a fresh draft", () => {
    const scene = { ...createStarterScene("orbital"), id: "scene-1" };
    const camera = scene.cameras[0];
    const shot = {
      id: "shot-1", label: "Opening", cameraId: camera.id, dataUrl: "data:image/png;base64,preview",
      prompt: "First prompt", durationSec: 4, createdAt: 10, sceneId: scene.id,
      sceneSnapshot: snapshotPrevizScene(scene), cameraSnapshot: structuredClone(camera),
      approvalState: "approved" as const, approvedAt: 20, revision: 1,
      references: ["https://assets.test/ref.png"], referenceProvenance: { "https://assets.test/ref.png": "Licensed by studio" }, modelId: "a2e-video", modelParams: { video_time: 4 },
      comments: [{ id: "note-1", revision: 1, author: "Director", text: "Keep horizon level", createdAt: 12 }],
      generatedResults: [{ url: "https://assets.test/result.mp4", type: "video" }],
    };
    const revised = reviseApprovedPrevizShot(shot, 30);
    expect(revised.revision).toBe(2);
    expect(revised.approvalState).toBe("draft");
    expect(revised.approvedAt).toBeUndefined();
    expect(revised.revisionHistory).toHaveLength(1);
    expect(revised.revisionHistory?.[0]).toMatchObject({
      revision: 1, approvalState: "approved", prompt: "First prompt", references: ["https://assets.test/ref.png"],
      referenceProvenance: { "https://assets.test/ref.png": "Licensed by studio" },
      comments: [{ id: "note-1", revision: 1, author: "Director", text: "Keep horizon level", createdAt: 12 }],
      generatedResults: [{ url: "https://assets.test/result.mp4" }],
    });
    revised.prompt = "New prompt";
    expect(revised.revisionHistory?.[0].prompt).toBe("First prompt");

    const copy = duplicatePrevizShot(shot, "shot-2", 40);
    expect(copy).toMatchObject({ id: "shot-2", label: "Opening copy", approvalState: "draft", revision: 1, revisionHistory: [], generatedResults: [], linkedNodeIds: [] });
  });
});
