import { beforeEach, describe, expect, it } from "vitest";
import { canConnect, makeNode, useStore } from "../src/lib/store";
import { resetSize, resetWorkflow } from "../src/lib/reset";
import { outputsOf, resolveInputs } from "../src/lib/build";
import { getDef } from "../src/lib/registry";
import { fresh } from "./helpers";

describe("character profile nodes", () => {
  beforeEach(fresh);

  it("forwards a named description as text and saved references as images", () => {
    const profile = makeNode("character", { x: 0, y: 0 });
    profile.data.title = "Mina";
    profile.data.description = "Short silver hair, green eyes, and a small crescent scar.";
    profile.data.items = [
      { id: "front", url: "https://cdn.example/mina-front.png", name: "front.png" },
      { id: "side", url: "https://cdn.example/mina-side.png", name: "side.png" },
    ];
    useStore.getState().load({ name: "Character", nodes: [profile], edges: [] }, { force: true });

    expect(outputsOf(profile.id)).toEqual([
      { type: "text", text: "Character identity: Mina\nShort silver hair, green eyes, and a small crescent scar." },
      { assetId: "front", type: "image", url: "https://cdn.example/mina-front.png" },
      { assetId: "side", type: "image", url: "https://cdn.example/mina-side.png" },
    ]);
  });

  it("counts and clears reference files on workflow reset while preserving the reusable identity", () => {
    const profile = makeNode("character", { x: 0, y: 0 });
    profile.data.title = "Mina";
    profile.data.description = "Silver hair and green eyes.";
    profile.data.items = [{ id: "front", url: "https://cdn.example/mina.png" }];
    useStore.getState().load({ name: "Character", nodes: [profile], edges: [] }, { force: true });

    expect(resetSize()).toBe(1);
    const summary = resetWorkflow();
    const saved = useStore.getState().nodes.find((node) => node.id === profile.id)!;
    expect(summary.media).toBe(1);
    expect(saved.data.items).toEqual([]);
    expect(saved.data.title).toBe("Mina");
    expect(saved.data.description).toBe("Silver hair and green eyes.");
  });

  it("connects the same profile to text and image inputs of a compatible model", () => {
    const profile = makeNode("character", { x: 0, y: 0 });
    profile.data.title = "Mina";
    profile.data.description = "Keep her silver hair and green eyes consistent.";
    profile.data.items = [{ id: "front", url: "https://cdn.example/mina.png" }];
    const target = makeNode("model", { x: 400, y: 0 }, { modelId: "wan-2.6" });
    const nodes = [profile, target];

    expect(canConnect(nodes, [], { source: profile.id, target: target.id, targetHandle: "prompt" })).toBe(true);
    expect(canConnect(nodes, [], { source: profile.id, target: target.id, targetHandle: "image" })).toBe(true);
    expect(canConnect(nodes, [], { source: profile.id, target: target.id, targetHandle: "video" })).toBe(false);

    const edges = [
      { id: "text", source: profile.id, sourceHandle: "out", target: target.id, targetHandle: "prompt" },
      { id: "image", source: profile.id, sourceHandle: "out", target: target.id, targetHandle: "image" },
    ];
    useStore.getState().load({ name: "Character workflow", nodes, edges }, { force: true });
    const resolved = resolveInputs(target, getDef("wan-2.6")!, false);
    expect(resolved.prompt).toContain("Character identity: Mina");
    expect(resolved.prompt).toContain("Keep her silver hair and green eyes consistent.");
    expect(resolved.inputs.image).toContain("https://cdn.example/mina.png");
  });
});
