import { auth } from "./api";
import { syncHistory, type HistorySync } from "./history";

export const HISTORY_CACHE_KEY = "a2e-flow:history-cache:v1";
export const DOWNLOADS_HIDDEN_KEY = "a2e-flow:downloads-hidden:v1";
/** Keep a scanned snapshot persistent across tab switches, reloads, and short absences. */
export const HISTORY_FRESH_MS = 5 * 60_000;
/** Discard persisted history older than 7 days (well past provider retention). */
const HISTORY_MAX_AGE_MS = 7 * 86_400_000;

export interface HistoryCacheState {
  hist: HistorySync | null;
  syncing: boolean;
  error: string | null;
}

interface PersistedHistory {
  scope: string;
  hist: HistorySync;
}

/** Non-cryptographic FNV-1a fingerprint so cache isolation never stores raw API tokens. */
function hashScope(raw: string): string {
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function currentScope(): string {
  const a = auth as { baseUrl?: string; apiKey?: string; key?: string };
  const token = a?.apiKey ?? a?.key ?? "";
  return hashScope(`${a?.baseUrl ?? ""}\u0000${token}`);
}

let stateScope = "";
let state: HistoryCacheState = { hist: null, syncing: false, error: null };
let inflight: { scope: string; promise: Promise<HistorySync | null> } | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

function readPersisted(scope: string): HistorySync | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(HISTORY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedHistory;
    if (!parsed || parsed.scope !== scope || !parsed.hist || !Array.isArray(parsed.hist.items)) return null;
    if (!Number.isFinite(parsed.hist.fetchedAt) || Date.now() - parsed.hist.fetchedAt > HISTORY_MAX_AGE_MS) return null;
    return parsed.hist;
  } catch {
    return null;
  }
}

function writePersisted(scope: string, hist: HistorySync) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(HISTORY_CACHE_KEY, JSON.stringify({ scope, hist } satisfies PersistedHistory));
  } catch {
    /* storage full or unavailable */
  }
}

function ensureScope() {
  const scope = currentScope();
  if (scope === stateScope) return scope;
  stateScope = scope;
  state = { hist: readPersisted(scope), syncing: false, error: null };
  if (inflight && inflight.scope !== scope) inflight = null;
  return scope;
}

export function getHistoryCache(): HistoryCacheState {
  ensureScope();
  return state;
}

export function subscribeHistoryCache(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function clearHistoryCache() {
  stateScope = currentScope();
  state = { hist: null, syncing: false, error: null };
  inflight = null;
  try {
    if (typeof localStorage !== "undefined") localStorage.removeItem(HISTORY_CACHE_KEY);
  } catch {
    /* ignore */
  }
  emit();
}

export function isHistoryFresh(hist: HistorySync | null, maxAgeMs = HISTORY_FRESH_MS): boolean {
  return !!hist && Number.isFinite(hist.fetchedAt) && Date.now() - hist.fetchedAt < maxAgeMs;
}

/**
 * Refresh account history with caching, deduplication, and stale-while-revalidate.
 *
 * - Fresh cache (`< HISTORY_FRESH_MS`) returns immediately unless `force` is true.
 * - Overlapping callers share one in-flight scan so tab switches never trigger 429 bursts.
 * - Existing rows stay visible during background refreshes and are preserved if a refresh fails.
 */
export async function refreshHistory(opts?: {
  force?: boolean;
  onSuccess?: (hist: HistorySync) => void;
}): Promise<HistorySync | null> {
  const scope = ensureScope();
  if (!opts?.force && isHistoryFresh(state.hist)) return state.hist;
  if (inflight && inflight.scope === scope) return inflight.promise;

  state = { ...state, syncing: true, error: null };
  emit();

  const promise = syncHistory()
    .then((h) => {
      if (currentScope() !== scope) return null;
      writePersisted(scope, h);
      state = { hist: h, syncing: false, error: null };
      emit();
      opts?.onSuccess?.(h);
      return h;
    })
    .catch((e: any) => {
      if (currentScope() !== scope) return null;
      state = { ...state, syncing: false, error: e?.message ?? String(e) };
      emit();
      return null;
    })
    .finally(() => {
      if (inflight?.promise === promise) inflight = null;
    });

  inflight = { scope, promise };
  return promise;
}

export function readHiddenDownloads(): Record<string, boolean> {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(DOWNLOADS_HIDDEN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function writeHiddenDownloads(hidden: Record<string, boolean>) {
  try {
    if (typeof localStorage === "undefined") return;
    const active = Object.fromEntries(Object.entries(hidden).filter(([, v]) => v));
    if (Object.keys(active).length) localStorage.setItem(DOWNLOADS_HIDDEN_KEY, JSON.stringify(active));
    else localStorage.removeItem(DOWNLOADS_HIDDEN_KEY);
  } catch {
    /* ignore */
  }
}
