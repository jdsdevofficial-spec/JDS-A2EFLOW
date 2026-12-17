import type { Edge } from "@xyflow/react";
import type { FlowNode, RuntimeState } from "./types";
import { getDef, normalizeParams, portMin, visiblePorts } from "./registry";
import { textLengths, textLimits } from "./limits";
import { readCachedPrices, type PriceTable } from "./api";
import { estimateModelUsd } from "./modelSwitch";

export type AuditSeverity = "error" | "warn" | "info";
export type AuditCode =
  | "unknown_model"
  | "missing_input"
  | "prompt_limit"
  | "unpriced_model"
  | "local_blob"
  | "aspect_mismatch"
  | "orphan_output";

export interface AuditItem {
  id: string;
  nodeId: string;
  nodeTitle: string;
  severity: AuditSeverity;
  code: AuditCode;
  message: string;
  fixHint?: string;
}

export interface AuditReport {
  items: AuditItem[];
  errors: number;
  warnings: number;
  infos: number;
  totalUsd: number;
  unpricedCount: number;
  ok: boolean;
}

function ratioOf(params: Record<string, any>): string | null {
  const raw = String(params.aspect_ratio ?? params.ratio ?? "").trim();
  return /^\d+:\d+$/.test(raw) ? raw : null;
}

export function auditWorkflow(
  nodes: FlowNode[],
  edges: Edge[],
  runtime: Record<string, RuntimeState>,
  table?: PriceTable | null,
): AuditReport {
  const items: AuditItem[] = [];
  const priceTable = table ?? readCachedPrices();
  let totalUsd = 0;
  let unpricedCount = 0;

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const outgoing = new Set(edges.map((e) => e.source));

  for (const node of nodes) {
    if (node.type !== "model") continue;
    const def = getDef(node.data.modelId);
    const title = String(node.data.title || def?.name || node.data.modelId || "Model");

    if (!def) {
      items.push({
        id: `${node.id}:unknown`,
        nodeId: node.id,
        nodeTitle: title,
        severity: "error",
        code: "unknown_model",
        message: `Unknown or gated model "${String(node.data.modelId)}".`,
        fixHint: "Switch to a supported model or delete this node.",
      });
      continue;
    }

    const params = normalizeParams(def, node.data.params);
    const rt = runtime[node.id];

    // Live USD tally / unpriced fail-closed check.
    const est = rt?.quote ?? estimateModelUsd(def, params, priceTable)?.totalUsd ?? null;
    if (est != null && Number.isFinite(est)) totalUsd += est;
    else {
      unpricedCount++;
      items.push({
        id: `${node.id}:unpriced`,
        nodeId: node.id,
        nodeTitle: title,
        severity: "warn",
        code: "unpriced_model",
        message: rt?.quoteError || "No exact live USD rate matched this mode/setting yet (fail-closed).",
        fixHint: "Switch mode/tier or load the live pricing catalog before running batches.",
      });
    }

    // Required input ports.
    for (const port of visiblePorts(def, params)) {
      const minReq = portMin(port, params);
      const inEdges = edges.filter((e) => e.target === node.id && e.targetHandle === port.id);
      const manual = String(node.data.manual?.[port.id] ?? "").trim();
      const inlineText = port.textKey ? String(params[port.textKey] ?? "").trim() : "";

      if (minReq > 0 && !inEdges.length && !manual && !inlineText) {
        items.push({
          id: `${node.id}:missing:${port.id}`,
          nodeId: node.id,
          nodeTitle: title,
          severity: "error",
          code: "missing_input",
          message: `Required input "${port.label}" is empty.`,
          fixHint: port.textKey ? `Type in ${port.label} or wire a Prompt node.` : `Wire an upstream node or paste a URL on "${port.label}".`,
        });
      }

      // Check local blob media wired directly into remote model nodes.
      for (const edge of inEdges) {
        const src = byId.get(edge.source);
        if (!src) continue;
        const srcItems: { url?: string; local?: boolean }[] = src.data.items ?? [];
        const rtResults = runtime[src.id]?.results ?? [];
        const hasBlob = srcItems.some((it) => it.url?.startsWith("blob:") || it.local) || rtResults.some((r) => r.local || r.url?.startsWith("blob:"));
        if (hasBlob) {
          items.push({
            id: `${node.id}:blob:${edge.id}`,
            nodeId: node.id,
            nodeTitle: title,
            severity: "warn",
            code: "local_blob",
            message: `Input "${port.label}" references a local browser blob URL that remote APIs cannot fetch.`,
            fixHint: "Upload the local file first to get a public URL.",
          });
        }

        // Aspect ratio mismatch between upstream image model and downstream video model.
        if (src.type === "model" && def.kind === "video") {
          const srcDef = getDef(src.data.modelId);
          if (srcDef?.kind === "image") {
            const sr = ratioOf(normalizeParams(srcDef, src.data.params));
            const dr = ratioOf(params);
            if (sr && dr && sr !== dr) {
              items.push({
                id: `${node.id}:ratio:${edge.id}`,
                nodeId: node.id,
                nodeTitle: title,
                severity: "warn",
                code: "aspect_mismatch",
                message: `Aspect ratio mismatch: upstream ${srcDef.name} is ${sr}, while ${def.name} is ${dr}.`,
                fixHint: `Align both nodes to ${sr} or ${dr} to avoid framing crop/distortion.`,
              });
            }
          }
        }
      }
    }

    // Prompt character limits.
    const limits = textLimits(def, params);
    if (limits.length) {
      const lens = textLengths(node, def);
      for (const lim of limits) {
        const used = lens[lim.key] ?? 0;
        if (used > lim.max) {
          items.push({
            id: `${node.id}:limit:${lim.key}`,
            nodeId: node.id,
            nodeTitle: title,
            severity: lim.truncates ? "warn" : "error",
            code: "prompt_limit",
            message: `${lim.key} is ${used.toLocaleString()}/${lim.max.toLocaleString()} chars (${lim.truncates ? "will truncate" : "provider rejects"}).`,
            fixHint: `Cut ${(used - lim.max).toLocaleString()} characters before running.`,
          });
        }
      }
    }

    if (rt?.status === "done" && !outgoing.has(node.id)) {
      items.push({
        id: `${node.id}:orphan`,
        nodeId: node.id,
        nodeTitle: title,
        severity: "info",
        code: "orphan_output",
        message: "Completed output is not wired to a Preview or downstream node (still visible on card).",
      });
    }
  }

  const errors = items.filter((i) => i.severity === "error").length;
  const warnings = items.filter((i) => i.severity === "warn").length;
  const infos = items.filter((i) => i.severity === "info").length;

  return {
    items,
    errors,
    warnings,
    infos,
    totalUsd: Number(totalUsd.toFixed(4)),
    unpricedCount,
    ok: errors === 0,
  };
}
