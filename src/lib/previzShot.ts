import { defaultParams, getDef, portMax, portMin, visiblePorts } from "./registry";
import { makeNode, uid } from "./store";
import type { FlowNode } from "./types";
import type { PrevizSnap } from "./previz";
import { shotGenerationPrompt } from "./previzProduction";

export interface PrevizShotReadiness {
  ready: boolean;
  modelName: string;
  inputs: string[];
  warnings: string[];
}

/** Inspect this shot against its actual selected model ports; never infer compatibility from names. */
export function inspectPrevizShot(shot: PrevizSnap): PrevizShotReadiness {
  const def = getDef(shot.modelId);
  if (!def || def.kind !== "video") return { ready: false, modelName: def?.name ?? "No video model selected", inputs: [], warnings: ["Choose an available video model before preparing this shot."] };
  const params = { ...defaultParams(def), ...(shot.modelParams ?? {}) };
  const ports = visiblePorts(def, params);
  const inputs: string[] = [];
  const warnings: string[] = [];
  let blocked = false;
  for (const port of ports) {
    const types = Array.isArray(port.type) ? port.type : [port.type];
    if (types.includes("image")) {
      const max = portMax(port, params);
      const references = (shot.references ?? []).filter((url) => /^https?:\/\//i.test(url));
      const referenceCapacity = Number.isFinite(max) ? Math.max(0, max - 1) : references.length;
      inputs.push(`${port.label}: captured previz frame${referenceCapacity ? ` + up to ${referenceCapacity} reference${referenceCapacity === 1 ? "" : "s"}` : ""}`);
      if (references.length > referenceCapacity) warnings.push(`${references.length} image references provided; this model port can accept ${referenceCapacity} alongside the captured frame. Extra references will not be sent.`);
    } else if (portMin(port, params) > 0 && !port.textKey) {
      blocked = true;
      warnings.push(`Required ${types.join("/")} input “${port.label}” is not connected for this shot.`);
    }
  }
  if (!ports.some((port) => (Array.isArray(port.type) ? port.type : [port.type]).includes("image"))) inputs.push("Text prompt only; the captured previz frame is not accepted as a model input.");
  if (!shot.prompt.trim()) { blocked = true; warnings.push("Add a shot prompt before generation."); }
  if (def.validate) {
    const validation = def.validate(params, {});
    if (validation) { blocked = true; warnings.push(validation); }
  }
  return { ready: !blocked, modelName: def.name, inputs, warnings };
}

/** Build a canvas model node from a shot revision, preserving the shot prompt/settings and inputs. */
export function buildPrevizShotNode(
  shot: PrevizSnap,
  position: { x: number; y: number },
): FlowNode {
  const def = getDef(shot.modelId);
  if (!def || def.kind !== "video") throw new Error("Choose a video model for this shot before generating a clip.");
  const params = { ...defaultParams(def), ...(shot.modelParams ?? {}), prompt: shotGenerationPrompt(shot) };
  const node = makeNode("model", position, { modelId: def.id });
  const imagePort = visiblePorts(def, params).find((port) => (Array.isArray(port.type) ? port.type : [port.type]).includes("image"));
  const manual: Record<string, string> = {};
  if (imagePort) {
    const max = portMax(imagePort, params);
    const inputs = (shot.references ?? []).filter((url) => /^https?:\/\//i.test(url));
    // The connected captured frame takes the first image slot; references must not displace it.
    const referenceCapacity = Number.isFinite(max) ? Math.max(0, max - 1) : inputs.length;
    manual[imagePort.id] = inputs.slice(0, referenceCapacity).join(" ");
  }
  node.data = {
    ...node.data,
    title: `Shot ${shot.label}`,
    params,
    manual,
    previzShotId: shot.id,
    previzShotRevision: shot.revision ?? 1,
  };
  return node;
}

/** Create a typed Canvas media source for the actual rendered video, preserving shot lineage. */
export function buildPrevizVideoReferenceNode(shot: PrevizSnap, videoUrl: string, position: { x: number; y: number }): FlowNode {
  if (!/^https:\/\//i.test(videoUrl)) throw new Error("Only a hosted HTTPS video can be handed to the canvas; local blob previews are not provider-accessible.");
  const node = makeNode("media", position, { media: "video" });
  const extension = new URL(videoUrl).pathname.match(/\.(mp4|webm|mov|m4v)$/i)?.[1]?.toLowerCase() ?? "video";
  node.data = {
    ...node.data,
    title: `Rendered video · ${shot.label}`,
    items: [{ id: uid(), url: videoUrl, name: `${shot.label || "shot"}-rendered.${extension}`, source: "previz", shotId: shot.id, shotRevision: shot.revision ?? 1 }],
    previzShotId: shot.id,
    previzShotRevision: shot.revision ?? 1,
    previzReferenceKind: "rendered-video",
  };
  return node;
}

export function previzShotImagePortId(shot: PrevizSnap): string | null {
  const def = getDef(shot.modelId);
  if (!def || def.kind !== "video") return null;
  const params = { ...defaultParams(def), ...(shot.modelParams ?? {}) };
  return visiblePorts(def, params).find((port) => (Array.isArray(port.type) ? port.type : [port.type]).includes("image"))?.id ?? null;
}
