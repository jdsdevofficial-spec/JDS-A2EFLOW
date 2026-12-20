import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DEFAULT_TEMPLATE_ID, TEMPLATES } from "../src/lib/templates";
import { MODELS, getDef } from "../src/lib/registry";
import { buildRequest } from "../src/lib/engine";
import { useStore } from "../src/lib/store";

/**
 * The default canvas is the first thing anyone sees, so what it contains is a product decision,
 * not an implementation detail — and it must actually be runnable.
 */
describe("default canvas template", () => {
  const t = TEMPLATES.find((x) => x.id === DEFAULT_TEMPLATE_ID);

  it("gives template search an actionable empty state that resets both filters", () => {
    const source = readFileSync(new URL("../src/components/Overlays.tsx", import.meta.url), "utf8");
    expect(source).toContain("No templates match those filters.");
    expect(source).toContain("Clear search &amp; filters");
    expect(source).toContain('setQuery(""); setCategory("All")');
  });

  it("exists, and is reachable by id rather than by list position", () => {
    expect(t).toBeTruthy();
    // Reordering the list must not change what a new visitor lands on.
    expect(TEMPLATES[0].id).toBe(DEFAULT_TEMPLATE_ID);
  });

  it("features A2E's own models", () => {
    const w = t!.build();
    const ids = w.nodes.filter((n) => n.type === "model").map((n) => n.data.modelId);
    expect(ids).toContain("a2e-image");
    expect(ids).toContain("a2e-video");
  });

  it("only uses model ids that exist in the registry", () => {
    // A template naming a missing id would render an empty node — silent, and only visible to the
    // user who then can't run the thing.
    for (const n of t!.build().nodes.filter((n) => n.type === "model")) {
      expect(getDef(n.data.modelId as string), `unknown model ${n.data.modelId}`).toBeTruthy();
    }
  });

  it("ships sensible defaults for each A2E node", () => {
    const w = t!.build();
    const img = w.nodes.find((n) => n.data.modelId === "a2e-image")!;
    const vid = w.nodes.find((n) => n.data.modelId === "a2e-video")!;
    expect(img.data.params.model_type).toBe("a2e-v3");
    expect(img.data.params.aspect_ratio).toBe("16:9");
    expect(vid.data.params.gmode).toBe("image-to-video");
    // The image→video mode requires a start frame; the template must supply one or it can't run.
    expect(w.edges.some((e) => e.target === vid.id && e.targetHandle === "image")).toBe(true);
  });

  it("wires every model node so a prompt reaches it", () => {
    const w = t!.build();
    for (const m of w.nodes.filter((n) => n.type === "model")) {
      const def = getDef(m.data.modelId as string)!;
      const needsPrompt = def.ports.some((p: any) => p.id === "prompt");
      if (!needsPrompt) continue;
      expect(w.edges.some((e) => e.target === m.id && e.targetHandle === "prompt"), `${m.data.modelId} has no prompt edge`).toBe(true);
    }
  });

  it("is a valid workflow with unique node ids", () => {
    const w = t!.build();
    const ids = w.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(w.name.length).toBeGreaterThan(0);
  });

  it("does not reach for a model the safe build removes", () => {
    // The default canvas is shipped in both builds, so it must be clean in both.
    const w = t!.build();
    const ids = new Set(MODELS.map((m) => m.id));
    for (const n of w.nodes.filter((n) => n.type === "model")) expect(ids.has(n.data.modelId as string)).toBe(true);
  });
});

describe("the default canvas is runnable as shipped", () => {
  it("builds a real request body for both A2E nodes, wired exactly as the template wires them", async () => {
    // The point of a starter canvas is that pressing Run with only an API key set does something.
    // This loads the template into the store and builds the actual request for each model node.
    const t = TEMPLATES.find((x) => x.id === DEFAULT_TEMPLATE_ID)!;
    useStore.getState().load(t.build());

    for (const modelId of ["a2e-image", "a2e-video"]) {
      const n = useStore.getState().nodes.find((x) => x.data.modelId === modelId)!;
      const { body, error } = await buildRequest(n.id, true);
      expect(error, `${modelId}: ${error}`).toBeUndefined();
      expect(body).toBeTruthy();
      const json = JSON.stringify(body);
      expect(json).not.toContain("undefined");
      expect(json).not.toContain("NaN");
      if (modelId === "a2e-video") {
        // The frame really is attached — an image→video request with no image is a 400 from A2E.
        expect(json).toMatch(/image|first_frame|start_image/i);
      }
    }
  });
});
