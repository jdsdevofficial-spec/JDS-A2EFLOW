import { describe, expect, it } from "vitest";
import { makeNode } from "../src/lib/store";
import { parseWorkflow, serializeWorkflow } from "../src/lib/workflowFormat";
import type { Workflow } from "../src/lib/store";

const workflow = (): Workflow => ({
  name: "Ordered test",
  nodes: [makeNode("prompt", { x: 12, y: 5 })],
  edges: [],
  results: {},
});

describe("portable workflow format", () => {
  it("writes stable, versioned JSON with canonical object-key order", () => {
    const wf = workflow();
    const a = serializeWorkflow(wf, "json");
    const b = serializeWorkflow({ ...wf, nodes: wf.nodes.map((node) => ({ ...node, data: { text: "", title: undefined } })) }, "json");
    expect(a).toContain('"schemaVersion": 1');
    expect(a).toBe(b);
    expect(parseWorkflow(a).nodes[0].id).toBe(wf.nodes[0].id);
  });

  it("round trips YAML and preserves the ordered node and edge arrays", () => {
    const wf = workflow();
    wf.nodes.push(makeNode("note", { x: 80, y: 90 }));
    wf.edges.push({ id: "edge-a", source: wf.nodes[0].id, target: wf.nodes[1].id });
    const yaml = serializeWorkflow(wf, "yaml");
    expect(yaml).toContain("schemaVersion: 1");
    const parsed = parseWorkflow(yaml, "workflow.a2eflow.yaml");
    expect(parsed.nodes.map((node) => node.id)).toEqual(wf.nodes.map((node) => node.id));
    expect(parsed.edges.map((edge) => edge.id)).toEqual(["edge-a"]);
  });

  it("migrates legacy versionless JSON to the current schema", () => {
    const wf = workflow();
    const parsed = parseWorkflow(JSON.stringify(wf), "legacy.json");
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.name).toBe(wf.name);
  });

  it("rejects future schema versions and malformed graph records", () => {
    expect(() => parseWorkflow(JSON.stringify({ schemaVersion: 2, nodes: [], edges: [] }))).toThrow(/supports up to/);
    expect(() => parseWorkflow(JSON.stringify({ nodes: [{ id: "x" }], edges: [] }))).toThrow(/node 1/);
  });
});
