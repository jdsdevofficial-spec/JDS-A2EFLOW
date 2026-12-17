import type { Edge } from "@xyflow/react";
import type { FlowNode, RuntimeState } from "../types";
import { MODELS } from "../registry";
import { auditWorkflow } from "../audit";
import { optimizeRoutes, type RouteProfile } from "../routeOptimizer";
import { computeAutoLayout, computeGrid } from "../layout";
import { parseWorkflow, serializeWorkflow, type WorkflowFormat } from "../workflowFormat";
import { TEMPLATES } from "../templates";
import { estimateModelUsd } from "../modelSwitch";
import { collectStoryboardClips, formatSrt } from "../storyboard";
import { planLocalizationFanout } from "../localize";
import { createDryRunPlan } from "../dryRun";
import type { PriceTable } from "../api";

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
}

export const MCP_TOOLS: McpToolDef[] = [
  {
    name: "flow_list_models",
    description: "List supported A2E Flow video, image, audio, and tool model definitions.",
    inputSchema: {
      type: "object",
      properties: { kind: { type: "string", enum: ["video", "image", "audio", "tool"] } },
    },
  },
  {
    name: "flow_estimate_cost",
    description: "Estimate live USD cost across workflow model nodes using a supplied Cheap.dev USD catalog snapshot (fail-closed).",
    inputSchema: {
      type: "object",
      required: ["nodes"],
      properties: {
        nodes: { type: "array" },
        priceTable: { type: "object" },
      },
    },
  },
  {
    name: "flow_audit_workflow",
    description: "Audit workflow nodes and edges for missing required inputs, prompt limits, local blobs, aspect mismatches, and unpriced modes.",
    inputSchema: {
      type: "object",
      required: ["nodes", "edges"],
      properties: {
        nodes: { type: "array" },
        edges: { type: "array" },
        runtime: { type: "object" },
        priceTable: { type: "object" },
      },
    },
  },
  {
    name: "flow_optimize_route",
    description: "Compute a budget/balanced/hero model routing plan with live Before/After USD and zero dropped wires.",
    inputSchema: {
      type: "object",
      required: ["nodes", "edges"],
      properties: {
        nodes: { type: "array" },
        edges: { type: "array" },
        runtime: { type: "object" },
        profile: { type: "string", enum: ["budget", "balanced", "hero"] },
        maxBudgetUsd: { type: "number" },
        priceTable: { type: "object" },
      },
    },
  },
  {
    name: "flow_layout_nodes",
    description: "Compute overlap-free node positions via grid arrangement or layered LR/TB auto-layout with fan-out wrapping.",
    inputSchema: {
      type: "object",
      required: ["nodes", "edges"],
      properties: {
        nodes: { type: "array" },
        edges: { type: "array" },
        mode: { type: "string", enum: ["lr", "tb", "grid"] },
        cols: { type: "number" },
        gap: { type: "number" },
      },
    },
  },
  {
    name: "flow_validate_workflow",
    description: "Parse and validate a versioned JSON or YAML A2E Flow workflow document.",
    inputSchema: {
      type: "object",
      required: ["content"],
      properties: { content: { type: "string" }, filename: { type: "string" } },
    },
  },
  {
    name: "flow_serialize_workflow",
    description: "Serialize a workflow object into versioned JSON or YAML.",
    inputSchema: {
      type: "object",
      required: ["workflow"],
      properties: { workflow: { type: "object" }, format: { type: "string", enum: ["json", "yaml"] } },
    },
  },
  {
    name: "flow_list_templates",
    description: "List built-in starter templates (short drama, UGC ad, motion comic, multi-reference, comparison).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "flow_plan_localization",
    description: "Generate a grid-arranged localized variant subgraph for EN/JA/KO/ES/TL/ZH/FR/DE.",
    inputSchema: {
      type: "object",
      required: ["sourceNode", "languages"],
      properties: {
        sourceNode: { type: "object" },
        languages: { type: "array", items: { type: "string" } },
      },
    },
  },
  {
    name: "flow_build_storyboard_srt",
    description: "Collect completed storyboard clips and return ordered clip metadata plus SRT subtitle output.",
    inputSchema: {
      type: "object",
      required: ["nodes", "edges", "runtime"],
      properties: {
        nodes: { type: "array" },
        edges: { type: "array" },
        runtime: { type: "object" },
        frameId: { type: "string" },
      },
    },
  },
  {
    name: "flow_dry_run_plan",
    description: "Build a zero-cost topological dry-run execution plan without invoking paid providers.",
    inputSchema: {
      type: "object",
      required: ["nodes", "edges"],
      properties: {
        nodes: { type: "array" },
        edges: { type: "array" },
        runtime: { type: "object" },
      },
    },
  },
  {
    name: "flow_request_run_approval",
    description: "Cost-gate gatekeeper: returns whether a paid run is permitted under maxBudgetUsd and always requires explicit human approval.",
    inputSchema: {
      type: "object",
      required: ["nodes", "edges"],
      properties: {
        nodes: { type: "array" },
        edges: { type: "array" },
        runtime: { type: "object" },
        maxBudgetUsd: { type: "number" },
        priceTable: { type: "object" },
      },
    },
  },
];

let seq = 0;
const nextId = () => `mcp-${Date.now().toString(36)}-${++seq}`;

export function runMcpTool(name: string, args: Record<string, any> = {}): unknown {
  switch (name) {
    case "flow_list_models": {
      const kind = args.kind as string | undefined;
      return MODELS.filter((m) => !kind || m.kind === kind).map((m) => ({
        id: m.id,
        name: m.name,
        kind: m.kind,
        group: m.group,
        out: m.out,
        endpoint: m.endpoint,
        ports: m.ports.map((p) => ({ id: p.id, type: p.type, label: p.label })),
      }));
    }
    case "flow_estimate_cost": {
      const nodes = (args.nodes ?? []) as FlowNode[];
      const table = (args.priceTable ?? null) as PriceTable | null;
      const items = nodes
        .filter((n) => n.type === "model")
        .map((n) => {
          const def = MODELS.find((m) => m.id === n.data.modelId);
          const est = def ? estimateModelUsd(def, n.data.params ?? {}, table) : null;
          return { id: n.id, modelId: n.data.modelId, usd: est?.totalUsd ?? null, unit: est?.unit ?? null };
        });
      const totalUsd = Number(items.reduce((s, x) => s + (x.usd ?? 0), 0).toFixed(4));
      return { totalUsd, unpricedCount: items.filter((i) => i.usd == null).length, items };
    }
    case "flow_audit_workflow":
      return auditWorkflow((args.nodes ?? []) as FlowNode[], (args.edges ?? []) as Edge[], (args.runtime ?? {}) as Record<string, RuntimeState>, (args.priceTable ?? null) as PriceTable | null);
    case "flow_optimize_route":
      return optimizeRoutes(
        (args.nodes ?? []) as FlowNode[],
        (args.edges ?? []) as Edge[],
        (args.runtime ?? {}) as Record<string, RuntimeState>,
        (args.profile ?? "balanced") as RouteProfile,
        { maxBudgetUsd: args.maxBudgetUsd, table: (args.priceTable ?? null) as PriceTable | null },
      );
    case "flow_layout_nodes": {
      const nodes = (args.nodes ?? []) as FlowNode[];
      const edges = (args.edges ?? []) as Edge[];
      const mode = (args.mode ?? "lr") as "lr" | "tb" | "grid";
      if (mode === "grid") {
        const res = computeGrid(nodes.filter((n) => n.type !== "frame"), { cols: args.cols, gap: args.gap });
        return { cols: res.cols, rows: res.rows, positions: Object.fromEntries(res.positions) };
      }
      const positions = computeAutoLayout(nodes, edges, { direction: mode, gap: args.gap, scope: "all" });
      return { mode, positions: Object.fromEntries(positions) };
    }
    case "flow_validate_workflow": {
      const wf = parseWorkflow(String(args.content ?? ""), args.filename ?? "workflow.json");
      return { valid: true, schemaVersion: wf.schemaVersion, name: wf.name, nodeCount: wf.nodes.length, edgeCount: wf.edges.length };
    }
    case "flow_serialize_workflow":
      return { content: serializeWorkflow(args.workflow, (args.format ?? "json") as WorkflowFormat) };
    case "flow_list_templates":
      return TEMPLATES.map((t) => ({ id: t.id, name: t.name, desc: t.desc, tags: t.tags, category: t.category ?? "Multi-model" }));
    case "flow_plan_localization":
      return planLocalizationFanout(args.sourceNode as FlowNode, (args.languages ?? ["en", "ja", "es"]) as string[], nextId);
    case "flow_build_storyboard_srt": {
      const clips = collectStoryboardClips((args.nodes ?? []) as FlowNode[], (args.edges ?? []) as Edge[], (args.runtime ?? {}) as Record<string, RuntimeState>, args.frameId);
      return { clips, srt: formatSrt(clips) };
    }
    case "flow_dry_run_plan":
      return createDryRunPlan((args.nodes ?? []) as FlowNode[], (args.edges ?? []) as Edge[], (args.runtime ?? {}) as Record<string, RuntimeState>);
    case "flow_request_run_approval": {
      const report = auditWorkflow((args.nodes ?? []) as FlowNode[], (args.edges ?? []) as Edge[], (args.runtime ?? {}) as Record<string, RuntimeState>, (args.priceTable ?? null) as PriceTable | null);
      const max = typeof args.maxBudgetUsd === "number" ? args.maxBudgetUsd : undefined;
      const withinBudget = max == null || report.totalUsd <= max;
      return {
        requiresHumanApproval: true,
        estimatedUsd: report.totalUsd,
        unpricedCount: report.unpricedCount,
        withinBudget,
        maxBudgetUsd: max ?? null,
        blockingErrors: report.errors,
        canExecute: report.ok && withinBudget && report.unpricedCount === 0,
      };
    }
    default:
      throw new Error(`Unknown MCP tool: ${name}`);
  }
}
