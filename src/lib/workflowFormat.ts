import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import type { Workflow } from "./store";

/** Bump when the portable workflow document shape changes incompatibly. */
export const WORKFLOW_SCHEMA_VERSION = 1;

export type WorkflowFormat = "json" | "yaml";

/**
 * Recursively sort object keys without reordering arrays. Node and edge order is meaningful in the
 * canvas, while stable object keys make exports diffable, reviewable, and suitable for source control.
 */
function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (!value || typeof value !== "object") return value;
  const object = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(object)
      .filter((key) => object[key] !== undefined)
      .sort((a, b) => a.localeCompare(b))
      .map((key) => [key, stableValue(object[key])]),
  );
}

export function versionWorkflow<T extends Workflow>(workflow: T): T & { schemaVersion: number } {
  return { ...workflow, schemaVersion: WORKFLOW_SCHEMA_VERSION };
}

export function serializeWorkflow(workflow: Workflow, format: WorkflowFormat = "json"): string {
  const document = stableValue(versionWorkflow(workflow));
  return format === "yaml"
    ? stringifyYaml(document, { lineWidth: 0, sortMapEntries: false })
    : `${JSON.stringify(document, null, 2)}\n`;
}

function validateWorkflow(value: unknown): Workflow & { schemaVersion: number } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Workflow file must contain an object.");
  const doc = value as Record<string, unknown>;
  const version = doc.schemaVersion == null ? 1 : Number(doc.schemaVersion);
  if (!Number.isInteger(version) || version < 1) throw new Error("Workflow schemaVersion must be a positive integer.");
  if (version > WORKFLOW_SCHEMA_VERSION) {
    throw new Error(`This workflow uses schema version ${version}; this build supports up to ${WORKFLOW_SCHEMA_VERSION}. Update A2E Flow before importing it.`);
  }
  if (!Array.isArray(doc.nodes) || !Array.isArray(doc.edges)) throw new Error("Workflow file must include nodes and edges arrays.");
  for (const [index, node] of doc.nodes.entries()) {
    if (!node || typeof node !== "object" || typeof (node as any).id !== "string" || typeof (node as any).type !== "string" || !(node as any).position || typeof (node as any).data !== "object") {
      throw new Error(`Workflow node ${index + 1} is missing its id, type, position, or data.`);
    }
  }
  for (const [index, edge] of doc.edges.entries()) {
    if (!edge || typeof edge !== "object" || typeof (edge as any).source !== "string" || typeof (edge as any).target !== "string") {
      throw new Error(`Workflow connection ${index + 1} is missing its source or target.`);
    }
  }
  // Versionless .a2eflow.json files are the legacy schema-v1 format and migrate in-place.
  return { ...doc, schemaVersion: WORKFLOW_SCHEMA_VERSION, name: typeof doc.name === "string" ? doc.name : "Imported workflow" } as Workflow & { schemaVersion: number };
}

/** Parse JSON or YAML, accepting legacy versionless JSON exports as schema v1. */
export function parseWorkflow(text: string, filename = "workflow.json"): Workflow & { schemaVersion: number } {
  let value: unknown;
  const yamlFile = /\.(ya?ml)$/i.test(filename);
  if (yamlFile) {
    value = parseYaml(text);
  } else {
    try {
      value = JSON.parse(text);
    } catch {
      // Useful for pasted YAML even if the user gave the file a generic name.
      value = parseYaml(text);
    }
  }
  return validateWorkflow(value);
}
