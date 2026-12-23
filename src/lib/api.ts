import { clearKeyProfiles, notifyKeyProfilesChanged } from "./keyProfiles";

// Browser-side media API client. The default is Cheap.dev; the compatible A2E API remains an explicit option.
export const DEFAULT_BASE = "https://cheap.dev";
export const A2E_BASE = "https://api.a2e.ai";

/** Official API hosts plus local development. Custom origins still require explicit acknowledgement. */
export const TRUSTED_HOSTS = ["cheap.dev", "api.a2e.ai", "localhost", "127.0.0.1"];

export type ApiGateway = "cheapdev" | "a2e" | "custom";

/** Non-secret browser marker; server endpoints resolve the actual key from the redeemed grant. */
export const POOLED_API_TOKEN = "__A2E_FLOW_REDEEMED_ACCESS__";

export function apiGateway(baseUrl: string): ApiGateway {
  const host = parseHost(baseUrl);
  return host === "cheap.dev" ? "cheapdev" : host === "api.a2e.ai" ? "a2e" : "custom";
}

export function apiGatewayLabel(baseUrl: string): string {
  const gateway = apiGateway(baseUrl);
  return gateway === "cheapdev" ? "Cheap.dev" : gateway === "a2e" ? "A2E.ai" : "Custom API";
}

export function isCheapDevBaseUrl(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return url.hostname === "cheap.dev" && url.protocol === "https:";
  } catch {
    return false;
  }
}

/** The hostname inside a base URL, or null when it is not a valid absolute URL. */
export function parseHost(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return null;
  }
}

/** True only for the official HTTPS API origins (local development is also permitted). */
export function isTrustedHost(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    if (url.hostname === "cheap.dev" || url.hostname === "api.a2e.ai") return url.protocol === "https:";
    return TRUSTED_HOSTS.includes(url.hostname);
  } catch {
    return false;
  }
}

const LS_TRUSTED_API_ORIGIN = "a2e-flow:trusted-api-origin";
const LS_ACCOUNT_BALANCE = "a2e-flow:account-balance";
const ACCOUNT_BALANCE_CACHE_VERSION = 1;
const LS_KEYS_BY_ORIGIN = "a2e-flow:api-keys-v1";
const SS_KEYS_BY_ORIGIN = "a2e-flow:api-keys-session-v1";
const SS_KEY = "a2e-flow:key-session";

const lsGet = (k: string, fallback = "") => {
  try { return localStorage.getItem(k) || fallback; } catch { return fallback; }
};
const ssGet = (k: string, fallback = "") => {
  try { return sessionStorage.getItem(k) || fallback; } catch { return fallback; }
};

function apiOrigin(baseUrl: string): string | null {
  try {
    const url = new URL(baseUrl);
    return url.origin === "null" ? null : url.origin;
  } catch {
    return null;
  }
}

function readKeyMap(storage: Storage, key: string): Record<string, string> {
  try {
    const value = JSON.parse(storage.getItem(key) || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

function writeKeyMap(storage: Storage, key: string, map: Record<string, string>) {
  try {
    if (Object.keys(map).length) storage.setItem(key, JSON.stringify(map));
    else storage.removeItem(key);
  } catch { /* storage unavailable or full */ }
}

function credentialFor(baseUrl: string): { key: string; mode: "device" | "session" | null } {
  const origin = apiOrigin(baseUrl);
  if (!origin) return { key: "", mode: null };
  try {
    const sessionKey = readKeyMap(sessionStorage, SS_KEYS_BY_ORIGIN)[origin];
    if (sessionKey) return { key: sessionKey, mode: "session" };
    const deviceKey = readKeyMap(localStorage, LS_KEYS_BY_ORIGIN)[origin];
    if (deviceKey) return { key: deviceKey, mode: "device" };
  } catch { /* storage unavailable */ }
  return { key: "", mode: null };
}

function setCredential(baseUrl: string, key: string, persist: boolean) {
  const origin = apiOrigin(baseUrl);
  if (!origin) return;
  try {
    const local = readKeyMap(localStorage, LS_KEYS_BY_ORIGIN);
    const session = readKeyMap(sessionStorage, SS_KEYS_BY_ORIGIN);
    delete local[origin];
    delete session[origin];
    if (key) (persist ? local : session)[origin] = key;
    writeKeyMap(localStorage, LS_KEYS_BY_ORIGIN, local);
    writeKeyMap(sessionStorage, SS_KEYS_BY_ORIGIN, session);
    // Remove the pre-profile single-key slots after the selected profile has been saved.
    localStorage.removeItem("a2e-flow:key");
    sessionStorage.removeItem(SS_KEY);
  } catch { /* storage may be unavailable — the live client still holds the key */ }
}

/** A custom API host is usable only after explicit acknowledgement for that origin. */
export function isApiHostAllowed(baseUrl: string): boolean {
  if (isTrustedHost(baseUrl)) return true;
  const origin = apiOrigin(baseUrl);
  return !!origin && lsGet(LS_TRUSTED_API_ORIGIN) === origin;
}

/** Remember an explicit custom-host acknowledgement, scoped to its origin. */
export function acknowledgeApiHost(baseUrl: string): boolean {
  if (isTrustedHost(baseUrl)) return true;
  const origin = apiOrigin(baseUrl);
  if (!origin) return false;
  try {
    localStorage.setItem(LS_TRUSTED_API_ORIGIN, origin);
    return true;
  } catch {
    return false;
  }
}

/**
 * Upgrade the former single-token storage into origin-scoped credentials. Old installs without
 * a saved base used api.a2e.ai, so preserve that token there rather than forwarding it to Cheap.dev.
 */
const savedBase = lsGet("a2e-flow:base");
const hasLegacyDeviceKey = !!lsGet("a2e-flow:key");
const hasLegacySessionKey = !!ssGet(SS_KEY);
const legacyBase = savedBase || (hasLegacyDeviceKey || hasLegacySessionKey ? A2E_BASE : DEFAULT_BASE);
const legacyDeviceKey = lsGet("a2e-flow:key");
const legacySessionKey = ssGet(SS_KEY);
if (legacyDeviceKey || legacySessionKey) {
  const origin = apiOrigin(legacyBase);
  if (origin) {
    const local = readKeyMap(localStorage, LS_KEYS_BY_ORIGIN);
    const session = readKeyMap(sessionStorage, SS_KEYS_BY_ORIGIN);
    if (legacySessionKey && !session[origin] && !local[origin]) session[origin] = legacySessionKey;
    if (legacyDeviceKey && !local[origin] && !session[origin]) local[origin] = legacyDeviceKey;
    writeKeyMap(localStorage, LS_KEYS_BY_ORIGIN, local);
    writeKeyMap(sessionStorage, SS_KEYS_BY_ORIGIN, session);
  }
  try {
    localStorage.removeItem("a2e-flow:key");
    sessionStorage.removeItem(SS_KEY);
  } catch { /* storage may be unavailable */ }
}

// Remove browser data from retired integrations and local credit-price overrides.
try {
  localStorage.removeItem("a2e-flow:drived");
  localStorage.removeItem("a2e-flow:rates");
  localStorage.removeItem("a2e-flow:preferCard");
} catch { /* storage may be unavailable */ }

const initialBaseUrl = legacyBase;
const storedKey = credentialFor(initialBaseUrl).key;
// Never start authenticated calls to a previously saved custom host until explicitly acknowledged.
export const auth = {
  apiKey: storedKey && isApiHostAllowed(initialBaseUrl) ? storedKey : "",
  baseUrl: initialBaseUrl,
};

export function keyStorageMode(baseUrl = auth.baseUrl): "device" | "session" | null {
  return credentialFor(baseUrl).mode;
}

/** The credential scoped to the selected API origin; changing gateways never reuses another host's key. */
export function readStoredKey(baseUrl = auth.baseUrl): string {
  return credentialFor(baseUrl).key;
}

export function clearAccountBalanceCache() {
  try { localStorage.removeItem(LS_ACCOUNT_BALANCE); } catch { /* storage may be unavailable */ }
}

/** Store this API token in the browser, scoped to the selected origin. */
export function setAuth(apiKey: string, baseUrl: string, opts?: { persist?: boolean }) {
  const nextKey = apiKey.trim();
  const nextBase = (baseUrl || DEFAULT_BASE).trim().replace(/\/+$/, "");
  if (auth.apiKey !== nextKey || auth.baseUrl !== nextBase) clearAccountBalanceCache();
  auth.apiKey = nextKey;
  auth.baseUrl = nextBase;
  setCredential(nextBase, nextKey, opts?.persist !== false);
  try { localStorage.setItem("a2e-flow:base", auth.baseUrl); } catch { /* storage unavailable */ }
  notifyKeyProfilesChanged();
}

/**
 * Clears everything this browser holds about the signed-in user's work — called
 * on sign-out and when a different account signs in on the same browser.
 */
export function wipeLocalWorkspace() {
  for (const k of ["a2e-flow:key", "a2e-flow:base", LS_KEYS_BY_ORIGIN, "a2e-flow:key-profiles-v1", LS_TRUSTED_API_ORIGIN, "a2e-flow:prices", "a2e-flow:rates", "a2e-flow:preferCard", LS_ACCOUNT_BALANCE, "a2e-flow:workflow", "a2e-flow:workflow-at", "a2e-flow:library"]) {
    localStorage.removeItem(k);
  }
  try {
    sessionStorage.removeItem(SS_KEY);
    sessionStorage.removeItem(SS_KEYS_BY_ORIGIN);
    sessionStorage.removeItem("a2e-flow:key-profiles-session-v1");
  } catch { /* storage may be unavailable */ }
  clearKeyProfiles();
  auth.apiKey = "";
}

export class ApiError extends Error {
  status: number;
  retryAfter?: number;
  /**
   * Symbolic code from the provider, e.g. `AUTO_AUDIO_WEB_ONLY`, `INSUFFICIENT_BALANCE`.
   * The gateway returns these in `msg` ("… (code X)") or in a separate field, never as `code`
   * alone — `code` is numeric (0 = success, 10000 = insufficient balance, …).
   */
  apiCode?: string;
  /** Correlation ID from the API error envelope, useful when the message lacks field detail. */
  traceId?: string;
  constructor(msg: string, status = 0, apiCode?: string, traceId?: string) {
    super(msg);
    this.status = status;
    this.apiCode = apiCode;
    this.traceId = traceId;
  }
}

// Backward-compatible alias for the existing engine's typed retry handling.
export { ApiError as A2EError };

/** Pull a symbolic error code out of a provider's message text, e.g. "… (code RATE_LIMIT)". */
export function extractApiCode(msg: string): string | undefined {
  const m = /code[\s:]*([A-Z][A-Z0-9_]{3,})/.exec(msg);
  return m?.[1];
}

export class TaskFailed extends Error {}

/** Keep model definitions provider-neutral (/v1/...). Cheap.dev adds its /api gateway prefix; A2E.ai uses /v1 directly. */
export function resolveApiUrl(baseUrl: string, path: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  let route = path.startsWith("/") ? path : `/${path}`;
  try {
    if (new URL(base).hostname === "cheap.dev" && route.startsWith("/v1/")) route = `/api${route}`;
  } catch { /* fetch will report an invalid custom base URL */ }
  return `${base}${route}`;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Build the exact API cURL command, including the gateway prefix and a safe shell-quoted body. */
export function buildApiCurl(baseUrl: string, path: string, body: unknown, keyVariable = apiGateway(baseUrl) === "a2e" ? "A2E_API_KEY" : "CHEAPDEV_API_KEY"): string {
  if (!/^[A-Z_][A-Z0-9_]*$/.test(keyVariable)) throw new Error("API key environment-variable name is invalid.");
  const json = JSON.stringify(body ?? {});
  return `curl -X POST ${shellQuote(resolveApiUrl(baseUrl, path))} \\\n  -H "Authorization: Bearer $${keyVariable}" \\\n  -H "Content-Type: application/json" \\\n  -d ${shellQuote(json)}`;
}

export async function a2e(
  path: string,
  opts: { method?: string; body?: any; signal?: AbortSignal; modelId?: string; credential?: { apiKey: string; baseUrl: string } } = {},
): Promise<any> {
  const credential = opts.credential ?? auth;
  const baseUrl = credential.baseUrl;
  if (!credential.apiKey) throw new ApiError(`No ${apiGatewayLabel(baseUrl)} API token set — choose an API key profile for this node or add the default token.`, 0);
  if (!isApiHostAllowed(baseUrl)) {
    throw new ApiError("This API host has not been approved. Open API token settings and explicitly acknowledge this host before sending your token.", 0);
  }
  let res: Response;
  try {
    const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
    if (credential.apiKey === POOLED_API_TOKEN) {
      const url = new URL("/api/pooled", window.location.origin);
      if (method === "GET") {
        const query = path.indexOf("?");
        url.searchParams.set("path", query >= 0 ? path.slice(0, query) : path);
        if (query >= 0) new URLSearchParams(path.slice(query + 1)).forEach((value, key) => url.searchParams.set(key, value));
      }
      res = await fetch(url, {
        method,
        headers: {
          ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
          ...(opts.modelId ? { "x-a2e-model-id": opts.modelId } : {}),
        },
        body: method === "POST" ? JSON.stringify({ path, body: opts.body ?? {}, modelId: opts.modelId }) : undefined,
        signal: opts.signal,
      });
    } else {
      res = await fetch(resolveApiUrl(baseUrl, path), {
        method,
        headers: {
          Authorization: `Bearer ${credential.apiKey}`,
          ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: opts.signal,
      });
    }
  } catch (e: any) {
    if (e?.name === "AbortError") throw e;
    throw new ApiError("Network error — check your connection and the API base URL.", 0);
  }
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }
  const badCode = json && typeof json.code === "number" && json.code !== 0 && json.code !== 200;
  if (!res.ok || badCode) {
    const insufficient = Number(json?.code) === 10000;
    const msg = insufficient && apiGateway(baseUrl) === "cheapdev"
      ? `Cheap.dev balance is too low to complete this request. Add funds at https://cheap.dev/pricing. ${json?.err_message || json?.msg || json?.message || ""}`.trim()
      : insufficient
        ? `The ${apiGatewayLabel(baseUrl)} account reports insufficient balance. ${json?.err_message || json?.msg || json?.message || ""}`.trim()
        : json?.err_message || json?.msg || json?.message || text.slice(0, 240) || res.statusText;
    const symbolic = insufficient ? "INSUFFICIENT_BALANCE" : json?.error_code || json?.err_code || json?.code_str || extractApiCode(String(msg));
    const traceId = typeof json?.trace_id === "string" ? json.trace_id : undefined;
    const e = new ApiError(`${msg}${json?.code && json.code !== res.status ? ` (code ${json.code})` : ""}`, res.status, symbolic, traceId);
    e.retryAfter = Number(res.headers.get("retry-after")) || undefined;
    throw e;
  }
  return json ?? {};
}

export const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

/** Cheap.dev gateway limit for a single upload — mirrors its "1 byte … 30 MiB" rule. */
export const UPLOAD_MAX_BYTES = 30 * 1024 * 1024;

export async function uploadFile(file: File, signal?: AbortSignal, credential?: { apiKey: string; baseUrl: string }): Promise<string> {
  // The gateway validates the declared byte count on the presign request
  // (INVALID_RUNTIME_UPLOAD_SIZE: "Uploads must be between 1 byte and 30 MiB"),
  // so fail fast with the same rule instead of round-tripping a doomed request.
  if (file.size < 1) {
    throw new ApiError("That file is empty (0 bytes) — nothing to upload.", 400, "INVALID_UPLOAD_SIZE");
  }
  if (file.size > UPLOAD_MAX_BYTES) {
    throw new ApiError(
      `Files must be 30 MiB or smaller — this one is ${(file.size / (1024 * 1024)).toFixed(1)} MiB. Compress it or paste a public URL instead.`,
      413,
      "INVALID_UPLOAD_SIZE",
    );
  }
  const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const contentType = file.type || "application/octet-stream";
  // `fileSize` is what the gateway range-checks; without it the server sees 0 bytes
  // and refuses with INVALID_RUNTIME_UPLOAD_SIZE even though the file is valid.
  const uploadId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  // The provider schema caps presigned URL lifetime at 600 seconds. A previous
  // 900-second request was rejected by validation before the browser ever PUT the file.
  let r: any;
  try {
    r = await a2e("/v1/r2/upload-presigned-url", {
      method: "POST",
      body: { key: `flow/${uploadId}-${safe}`, contentType, fileSize: file.size, expiresIn: 600 },
      signal,
      credential,
    });
  } catch (error: any) {
    if (error?.name === "AbortError") throw error;
    const details = [
      error?.status ? `HTTP ${error.status}` : "",
      error?.apiCode ? `code ${error.apiCode}` : "",
      error?.traceId ? `trace ${error.traceId}` : "",
    ].filter(Boolean).join(" · ");
    throw new ApiError(
      `Could not request an upload URL${details ? ` (${details})` : ""}: ${error?.message ?? "Provider rejected the request."}`,
      error?.status ?? 0,
      error?.apiCode,
      error?.traceId,
    );
  }
  const d = r.data ?? r;
  if (typeof d.uploadUrl !== "string" || typeof d.cdnUrl !== "string") {
    throw new ApiError("The provider returned an incomplete upload URL response (missing uploadUrl or cdnUrl).");
  }
  let put: Response;
  try {
    // The presigned URL carries its own storage authorization. Do not forward the API token.
    put = await fetch(d.uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": contentType }, signal });
  } catch (e: any) {
    if (e?.name === "AbortError") throw e;
    throw new ApiError("The storage upload request was blocked by the browser (usually a storage CORS/preflight failure). The upload URL was issued, but the file bytes were not confirmed as stored.");
  }
  if (!put.ok) {
    let detail = "";
    try { detail = (await put.text()).replace(/\\s+/g, " ").slice(0, 240); } catch { /* response body may be unavailable */ }
    throw new ApiError(`Storage upload PUT failed (HTTP ${put.status})${detail ? `: ${detail}` : ""}.`, put.status);
  }
  return d.cdnUrl as string;
}

export async function testKey(): Promise<string> {
  // Cheap.dev documents remainingCoins as the token's balance probe; unlike a
  // generation call this is read-only and does not spend the account balance.
  await a2e("/v1/user/remainingCoins");
  return "ok";
}

/* ───────── account probes ───────── */

export interface AccountProbe {
  /** Spendable USD balance reported by Cheap.dev, when available. */
  balanceUsd?: number;
  /** Gateway credits reported by compatible account endpoints. */
  coins?: number;
  diamonds?: number;
  /** Raw payloads that answered, for the UI to inspect. */
  raw: Record<string, unknown>;
  /** Endpoints that were tried and what happened. */
  tried: { path: string; ok: boolean; detail?: string }[];
}

export interface AccountBalanceCache {
  balanceUsd?: number;
  coins?: number;
  checkedAt: number;
  baseUrl: string;
}

/** Restore only a valid cached wallet snapshot for the currently configured API host. */
export function readAccountBalanceCache(baseUrl = auth.baseUrl): AccountBalanceCache | null {
  try {
    const saved = JSON.parse(localStorage.getItem(LS_ACCOUNT_BALANCE) || "null");
    if (saved?.v !== ACCOUNT_BALANCE_CACHE_VERSION || saved.baseUrl !== baseUrl || !Number.isFinite(saved.checkedAt)) return null;
    const balanceUsd = saved.balanceUsd;
    const coins = saved.coins;
    if ((balanceUsd == null || !Number.isFinite(balanceUsd)) && (coins == null || !Number.isFinite(coins))) return null;
    return { balanceUsd, coins, checkedAt: saved.checkedAt, baseUrl: saved.baseUrl };
  } catch {
    return null;
  }
}

/** Persist the actual fields Cheap.dev reported; never write estimates as account balance. */
export function saveAccountBalanceCache(probe: AccountProbe): AccountBalanceCache | null {
  const balanceUsd = probe.balanceUsd;
  const coins = probe.coins;
  if ((balanceUsd == null || !Number.isFinite(balanceUsd)) && (coins == null || !Number.isFinite(coins))) return null;
  const snapshot: AccountBalanceCache = { balanceUsd, coins, checkedAt: Date.now(), baseUrl: auth.baseUrl };
  try { localStorage.setItem(LS_ACCOUNT_BALANCE, JSON.stringify({ v: ACCOUNT_BALANCE_CACHE_VERSION, ...snapshot })); } catch { /* storage quota */ }
  if (typeof window !== "undefined") {
    try { window.dispatchEvent(new CustomEvent("api-account-balance-updated", { detail: snapshot })); } catch { /* non-browser test/runtime */ }
  }
  return snapshot;
}

/**
 * Ask Cheap.dev what it knows about the calling account.
 *
 * The remainingCoins probe can return Cheap.dev's spendable USD wallet balance. Account
 * tiers or app entitlements are intentionally not inferred from that response.
 */
export async function probeAccount(): Promise<AccountProbe> {
  const paths = ["/v1/user/remainingCoins"];
  const out: AccountProbe = { raw: {}, tried: [] };
  for (const path of paths) {
    try {
      const raw = await a2e(path);
      const env = readEnvelope<any>(raw);
      const d = env.data ?? {};
      const rawUsd = d.balance_usd ?? d.balanceUsd;
      const rawCoins = d.coins ?? d.coin ?? d.remainingCoins;
      const rawDiamonds = d.diamonds;
      const balanceUsd = Number(rawUsd);
      const coins = Number(rawCoins);
      const diamonds = Number(rawDiamonds);
      if (rawUsd !== null && rawUsd !== undefined && rawUsd !== "" && Number.isFinite(balanceUsd)) out.balanceUsd = balanceUsd;
      if (rawCoins !== null && rawCoins !== undefined && rawCoins !== "" && Number.isFinite(coins)) out.coins = coins;
      if (rawDiamonds !== null && rawDiamonds !== undefined && rawDiamonds !== "" && Number.isFinite(diamonds)) out.diamonds = diamonds;
      out.raw[path] = raw;
      out.tried.push({ path, ok: true });
    } catch (e: any) {
      out.tried.push({ path, ok: false, detail: e?.message ?? String(e) });
    }
  }
  return out;
}

import { describe, readEnvelope } from "./parse";

/* ───────── live price table ───────── */

export interface PriceTable {
  /** Cheap.dev's authoritative USD amounts, keyed by the public feature catalog. */
  usdPrices?: Record<string, number>;
  /** Billing units in the public catalog, e.g. per_use or per_second. */
  units?: Record<string, string>;
  /** Multiplier entries from the catalog, e.g. `wan26_flash_audio_multiplier: 2`. */
  multipliers?: Record<string, number>;
  packages?: any;
  version?: string;
  fetchedAt: number;
  expiresAt?: number;
  /** The parsed payload, kept so the price-list modal can show it when nothing matches. */
  raw?: any;
}

let priceCache: Promise<PriceTable> | null = null;

/**
 * Read Cheap.dev's current public USD price catalogue (GET /dev/pricing).
 * Read-only — it does not create tasks, presign uploads or spend the USD balance. The payload
 * shape has varied between `data.prices`, a nested map and a flat map of records, so
 * every candidate location is flattened rather than assumed.
 */
const LS_PRICES = "a2e-flow:prices";
const PRICE_TTL_FALLBACK_MS = 5 * 60 * 1000; // use a short cache when the origin omits cache headers
/**
 * Bumped whenever the shape we store or how we read it changes. Old credit-only caches
 * must not satisfy the USD catalog reader.
 */
const PRICE_CACHE_VERSION = 7;

export function readCachedPrices(): PriceTable | null {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_PRICES) || "null");
    if (!raw?.usdPrices || !raw?.units || !raw?.fetchedAt) return null;
    if (raw.v !== PRICE_CACHE_VERSION) return null;
    const expiresAt = Number(raw.expiresAt ?? (Number(raw.fetchedAt) + PRICE_TTL_FALLBACK_MS));
    if (!Number.isFinite(expiresAt) || Date.now() >= expiresAt) return null;
    return raw as PriceTable;
  } catch {
    return null;
  }
}

export function featurePricing(force = false): Promise<PriceTable> {
  if (!force) {
    const cached = readCachedPrices();
    if (cached) {
      priceCache = Promise.resolve(cached);
      return priceCache;
    }
    priceCache = null;
  }
  if (!priceCache || force) {
    priceCache = (async () => {
      const response = await fetch("https://cheap.dev/dev/pricing", { headers: { Accept: "application/json" }, cache: force ? "reload" : "default" });
      if (!response.ok) throw new Error(`Cheap.dev pricing catalog failed (${response.status}).`);
      const maxAge = /(?:^|,)\s*max-age=(\d+)/i.exec(response.headers.get("cache-control") ?? "");
      const expiresAt = Date.now() + (maxAge ? Number(maxAge[1]) * 1000 : PRICE_TTL_FALLBACK_MS);
      const raw = await response.json();
      const env = readEnvelope<any>(raw);
      const d = env.data ?? {};
      const catalog = d.prices ?? {};
      const usdPrices: Record<string, number> = {};
      const units: Record<string, string> = {};
      const multipliers: Record<string, number> = {};
      for (const [feature, value] of Object.entries(catalog)) {
        const rawUsd = (value as any)?.usd ?? (value as any)?.usd_price ?? (value as any)?.usdPrice ?? (value as any)?.price_usd;
        const amount = typeof rawUsd === "string" && rawUsd.trim() ? Number(rawUsd) : rawUsd;
        const unit = typeof (value as any)?.unit === "string" ? (value as any).unit : undefined;
        if (unit) units[feature] = unit;
        if (unit?.toLowerCase() === "multiplier") {
          const rawMult = (value as any)?.multiplier ?? (value as any)?.credits;
          const mult = typeof rawMult === "string" && rawMult.trim() ? Number(rawMult) : rawMult;
          if (typeof mult === "number" && Number.isFinite(mult) && mult > 0) multipliers[feature] = mult;
        } else if (rawUsd !== null && rawUsd !== undefined && typeof amount === "number" && Number.isFinite(amount)) {
          usdPrices[feature] = amount;
        }
      }
      if (!Object.keys(usdPrices).length) {
        throw new Error(`Cheap.dev pricing catalog did not include numeric USD prices (got ${describe(env.ok ? d : raw)}).`);
      }
      const table = { usdPrices, units, multipliers, version: d.version, fetchedAt: Date.now(), expiresAt, raw };
      // Persist only the live USD amount and its denomination; never cache a credits table as estimate data.
      try { localStorage.setItem(LS_PRICES, JSON.stringify({ v: PRICE_CACHE_VERSION, usdPrices, units, multipliers, version: table.version, fetchedAt: table.fetchedAt, expiresAt })); } catch { /* quota */ }
      return table;
    })().catch((e) => {
      priceCache = null;
      throw e;
    });
  }
  return priceCache;
}

// ---------- media probing (browser side) ----------
export function probeDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement("video");
    el.preload = "metadata";
    const done = (v: number) => {
      el.removeAttribute("src");
      resolve(v);
    };
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : 0);
    el.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    el.src = url;
  });
}

/** Audio files expose their length on an `<audio>` element, not a `<video>` one. */
export function probeAudioSeconds(url: string): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement("audio");
    el.preload = "metadata";
    const done = (v: number) => {
      el.removeAttribute("src");
      resolve(v);
    };
    el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : 0);
    el.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    el.src = url;
  });
}

export function probeImage(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const im = new Image();
    im.onload = () => resolve({ w: im.naturalWidth, h: im.naturalHeight });
    im.onerror = () => resolve({ w: 1024, h: 1024 });
    setTimeout(() => resolve({ w: 1024, h: 1024 }), 8000);
    im.src = url;
  });
}

const VIDEO_EXT = /\.(mp4|mov|webm|mkv|avi|m4v)(\?|#|$)/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|flac)(\?|#|$)/i;
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|svg|avif)(\?|#|$)/i;
export const guessType = (url: string, fallback: "image" | "video" | "audio" = "image"): "image" | "video" | "audio" =>
  VIDEO_EXT.test(url) ? "video" : AUDIO_EXT.test(url) ? "audio" : IMAGE_EXT.test(url) ? "image" : fallback;
export const looksLikeMedia = (s: string) =>
  /^https?:\/\//i.test(s) && (VIDEO_EXT.test(s) || AUDIO_EXT.test(s) || IMAGE_EXT.test(s));
