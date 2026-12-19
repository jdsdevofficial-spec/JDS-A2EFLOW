import { buildRequest } from "./build";
import { a2e } from "./api";
import { extractResults, gather, taskIds } from "./engine";
import { submitHappyWan } from "./happyWanStart";
import { gatewayCoinsToUsd } from "./usdPricing";
import type { FlowNode, ModelDef, Result } from "./types";

export async function runWorkspaceModel(node: FlowNode, signal: AbortSignal, onTick: (message: string) => void = () => {}): Promise<{ results: Result[]; coins?: number }> {
  const { def, body, error } = await buildRequest(node.id, false, { node });
  if (error) throw new Error(error);
  const sent = new Set<string>();
  JSON.stringify(body, (_key, value) => { if (typeof value === "string" && /^https?:\/\//.test(value)) sent.add(value); return value; });
  const send = () => a2e(def.endpoint, { method: "POST", body, signal });
  const response: any = def.id === "happy-wan" ? await submitHappyWan(send, signal) : await send();
  let results: Result[] = [];
  let coins: number | undefined = typeof response.data?.coins === "number" ? response.data.coins : undefined;
  if (def.sync) results = def.sync(response).filter((result) => result.url);
  else {
    const ids = taskIds(response.data);
    if (!ids.length) throw new Error(`No task id in response: ${JSON.stringify(response).slice(0, 200)}`);
    const { datas, failures } = await gather(def, ids, signal, onTick);
    if (!datas.length) throw new Error(`All ${ids.length} tasks failed — ${failures[0] ?? "unknown error"}`);
    for (const data of datas) {
      results.push(...extractResults(def, data, sent));
      const text = def.textResult?.(data);
      if (text) results.push({ type: "text", text });
    }
    const total = datas.reduce((sum, data) => sum + (typeof data?.coins === "number" ? data.coins : 0), 0);
    if (total) coins = total;
    if (failures.length) onTick(`${failures.length} output${failures.length === 1 ? "" : "s"} failed; showing completed results.`);
  }
  if (!results.length) throw new Error("Task finished but no output URL was found in the response.");
  return { results, coins };
}

export function workspaceCharge(coins?: number): number | undefined {
  return coins == null ? undefined : gatewayCoinsToUsd(coins);
}
