import { NextResponse } from "next/server";
import { estimateA2eCredits } from "@/lib/a2eCreditPricing";
import { featurePricing } from "@/lib/api";
import { getDef } from "@/lib/registry";
import { estimateFromUsdCatalog } from "@/lib/usdPricing";
import { pooledApiKey, serviceDb, signedInUser, type RedeemGateway } from "@/lib/redeem/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const fail = (message: string, status: number) => NextResponse.json({ error: message }, { status });
const validPath = (path: unknown): path is string => typeof path === "string" && /^\/v1\/[A-Za-z0-9/_-]{1,280}$/.test(path) && !path.includes("..");

function isModelPath(path: string, method: string, modelId: string, endpoint?: string) {
  const def = getDef(modelId);
  if (!def) return false;
  if (method === "POST" && path === def.endpoint && (!endpoint || endpoint === "start")) return true;
  if (method !== "GET" || !def.detail) return false;
  const sentinel = "__A2E_TASK_ID__";
  const template = def.detail(sentinel);
  const [prefix, suffix] = template.split(sentinel);
  return path.startsWith(prefix) && path.endsWith(suffix ?? "") && path.slice(prefix.length, path.length - (suffix?.length ?? 0)).length > 0 && !path.slice(prefix.length, path.length - (suffix?.length ?? 0)).includes("/");
}

async function quotedAmount(gateway: RedeemGateway, modelId: string, body: Record<string, any>) {
  const def = getDef(modelId);
  if (!def || def.endpoint === "") return null;
  if (gateway === "a2e") {
    const quote = estimateA2eCredits(def, body);
    return quote ? { amount: quote.credits, unit: "credits" as const } : null;
  }
  const table = await featurePricing();
  const estimate = estimateFromUsdCatalog(
    table.usdPrices ?? {}, table.units ?? {},
    { id: def.id, name: def.name, endpoint: def.endpoint }, body, table.multipliers,
  );
  return estimate ? { amount: estimate.totalUsd, unit: "usd" as const } : null;
}

export async function GET(request: Request) {
  return proxy(request, "GET");
}

export async function POST(request: Request) {
  return proxy(request, "POST");
}

async function proxy(request: Request, method: "GET" | "POST") {
  const user = await signedInUser();
  if (!user) return fail("Sign in to use redeem-code access.", 401);
  const requestUrl = new URL(request.url);
  let body: any = undefined;
  if (method === "POST") {
    try { body = await request.json(); } catch { return fail("Invalid provider request body.", 400); }
  }
  const path = method === "GET" ? requestUrl.searchParams.get("path") : body?.path;
  const modelId = request.headers.get("x-a2e-model-id") ?? body?.modelId ?? "";
  if (!validPath(path)) return fail("Invalid provider path.", 400);

  const database = serviceDb();
  const { data: grant, error: grantError } = await database.from("redeem_grants")
    .select("api_slot,gateway,unit,remaining,active")
    .eq("user_id", user.id).maybeSingle();
  if (grantError) return fail(grantError.message, 503);
  const useCampaignWallet = !grant || !grant.active || Number(grant.remaining) <= 0;
  const gateway = (useCampaignWallet ? "a2e" : grant.gateway) as RedeemGateway;
  const apiSlot = useCampaignWallet ? "api1" : grant.api_slot;
  const apiKey = pooledApiKey(apiSlot);
  if (!apiKey) return fail(useCampaignWallet ? "The campaign A2E API1 slot is not configured." : "The server API key assigned to this redeem code is no longer configured.", 503);

  const uploadPresign = method === "POST" && path === "/v1/r2/upload-presigned-url";
  if (!uploadPresign && !isModelPath(path, method, modelId, method === "POST" ? "start" : undefined)) {
    return fail("This provider route is not enabled for redeem-code access.", 403);
  }

  let usageId: string | undefined;
  if (method === "POST" && !uploadPresign) {
    let quote: Awaited<ReturnType<typeof quotedAmount>>;
    try { quote = await quotedAmount(gateway, modelId, body?.body); }
    catch (error: any) { return fail(`Could not verify a current price: ${error?.message ?? String(error)}`, 503); }
    if (!quote) return fail("No verified pre-run price is available for this request. The request was not sent.", 422);
    if (useCampaignWallet) {
      if (quote.unit !== "credits") return fail("Campaign credits can only pay for A2E.ai credit-priced tasks.", 409);
      const { data: reservation, error: reserveError } = await database.rpc("reserve_seo_campaign_usage", {
        p_user_id: user.id, p_amount: Math.ceil(quote.amount), p_endpoint: path,
      });
      if (reserveError) return fail(reserveError.message, 503);
      if (!reservation?.ok) return fail(reservation?.error ?? "No active redeem balance or sufficient campaign credits.", 402);
      usageId = reservation.usageId;
    } else {
      if (quote.unit !== grant.unit) return fail("The request's pricing unit does not match this code's budget.", 409);
      const { data: reservation, error: reserveError } = await database.rpc("reserve_redeem_usage", {
        p_user_id: user.id, p_amount: quote.amount, p_unit: quote.unit, p_endpoint: path,
      });
      if (reserveError) return fail(reserveError.message, 503);
      if (!reservation?.ok) return fail(reservation?.error ?? "Insufficient redeem-code balance.", 402);
      usageId = reservation.usageId;
    }
  }

  const baseUrl = gateway === "a2e" ? "https://api.a2e.ai" : "https://cheap.dev";
  let upstream: Response;
  try {
    const target = new URL(`${baseUrl}${gateway === "cheapdev" && path.startsWith("/v1/") ? `/api${path}` : path}`);
    if (method === "GET") {
      requestUrl.searchParams.forEach((value, key) => { if (key !== "path") target.searchParams.set(key, value); });
    }
    upstream = await fetch(target, {
      method,
      headers: { Authorization: `Bearer ${apiKey}`, ...(method === "POST" ? { "Content-Type": "application/json" } : {}) },
      body: method === "POST" ? JSON.stringify(body.body ?? {}) : undefined,
      signal: request.signal,
      cache: "no-store",
    });
  } catch (error: any) {
    // The request may have reached the upstream despite a network failure; retain the reservation
    // rather than risk refunding a task that can still be billed.
    return fail(error?.message ?? "The provider request failed before a response was received.", 502);
  }

  const responseText = await upstream.text();
  let responseJson: any = null;
  try { responseJson = JSON.parse(responseText); } catch { /* provider may return plain text */ }
  const applicationRejected = typeof responseJson?.code === "number" && responseJson.code !== 0 && responseJson.code !== 200;
  // Refund only explicit 4xx/provider validation failures. A 5xx or network failure may
  // happen after an upstream accepted a billable task, so retain the reservation conservatively.
  const providerRejected = (upstream.status >= 400 && upstream.status < 500) || applicationRejected;
  if (usageId) {
    const settlement = useCampaignWallet
      ? await database.rpc("settle_seo_campaign_usage", { p_usage_id: usageId, p_refund: providerRejected })
      : await database.rpc("settle_redeem_usage", { p_usage_id: usageId, p_refund: providerRejected });
    if (settlement.error) console.error("Could not settle pooled credit usage reservation", settlement.error.message);
  }
  const headers = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  headers.set("cache-control", "no-store");
  return new Response(responseText, { status: upstream.status, headers });
}
