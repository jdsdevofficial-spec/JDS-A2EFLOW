import { NextResponse } from "next/server";
import { MCP_TOOLS, runMcpTool } from "@/lib/mcp/tools";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    name: "a2e-flow-mcp",
    version: "1.0.0",
    protocolVersion: "2024-11-05",
    description: "Cost-gated, stateless MCP endpoint for A2E Flow.",
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
}

export async function POST(request: Request) {
  let payload: any;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }

  const { id = null, method, params } = payload ?? {};
  try {
    if (method === "initialize") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "a2e-flow-mcp", version: "1.0.0" },
        },
      });
    }
    if (method === "tools/list") {
      return NextResponse.json({ jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } });
    }
    if (method === "tools/call") {
      const result = runMcpTool(String(params?.name ?? ""), params?.arguments ?? {});
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] },
      });
    }
    return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${String(method)}` } }, { status: 404 });
  } catch (err: any) {
    return NextResponse.json({ jsonrpc: "2.0", id, error: { code: -32000, message: err?.message ?? String(err) } }, { status: 400 });
  }
}
