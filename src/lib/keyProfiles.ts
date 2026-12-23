const PROFILE_DEFAULT_BASE = "https://cheap.dev";

export interface ApiKeyProfile {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  /** User-entered USD value for one provider credit. Unset means no USD equivalent is shown. */
  usdPerCredit?: number;
  storage: "device" | "session";
}

export interface ApiCredential {
  apiKey: string;
  baseUrl: string;
}

const DEVICE_KEY = "a2e-flow:key-profiles-v1";
const SESSION_KEY = "a2e-flow:key-profiles-session-v1";
const DEVICE_API_KEYS_KEY = "a2e-flow:api-keys-v1";
const SESSION_API_KEYS_KEY = "a2e-flow:api-keys-session-v1";
const SAVED_ORIGIN_PROFILE_PREFIX = "saved-api-origin:";
const PROFILE_EXPORT_FORMAT = "a2e-flow-api-key-profiles";
const PROFILE_EXPORT_VERSION = 1;
const MAX_IMPORTED_PROFILES = 100;
const MAX_PROFILE_EXPORT_BYTES = 1_000_000;
const listeners = new Set<() => void>();
let cached: ApiKeyProfile[] | null = null;
let cachedSelectable: ApiKeyProfile[] | null = null;
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (event) => {
    if ([DEVICE_KEY, SESSION_KEY, DEVICE_API_KEYS_KEY, SESSION_API_KEYS_KEY, null].includes(event.key)) emit();
  });
}

function normalizeRate(value: unknown): number | undefined {
  const rate = typeof value === "number" ? value : Number(value);
  return Number.isFinite(rate) && rate > 0 ? rate : undefined;
}

function parse(raw: string | null, storage: ApiKeyProfile["storage"]): ApiKeyProfile[] {
  try {
    const list = JSON.parse(raw || "[]");
    if (!Array.isArray(list)) return [];
    return list.filter((item): item is ApiKeyProfile =>
      !!item && typeof item.id === "string" && typeof item.name === "string" &&
      typeof item.apiKey === "string" && typeof item.baseUrl === "string",
    ).map((item) => ({ ...item, usdPerCredit: normalizeRate(item.usdPerCredit), storage }));
  } catch { return []; }
}

function readAll(): ApiKeyProfile[] {
  if (typeof window === "undefined") return [];
  try {
    return [
      ...parse(window.localStorage.getItem(DEVICE_KEY), "device"),
      ...parse(window.sessionStorage.getItem(SESSION_KEY), "session"),
    ];
  } catch { return []; }
}

function savedGatewayProfiles(): ApiKeyProfile[] {
  if (typeof window === "undefined") return [];
  try {
    const device = JSON.parse(window.localStorage.getItem(DEVICE_API_KEYS_KEY) || "{}");
    const session = JSON.parse(window.sessionStorage.getItem(SESSION_API_KEYS_KEY) || "{}");
    const profiles: ApiKeyProfile[] = [];
    for (const [origin, providerName] of [["https://cheap.dev", "Cheap.dev"], ["https://api.a2e.ai", "A2E.ai"]] as const) {
      const apiKey = typeof session?.[origin] === "string" && session[origin]
        ? session[origin]
        : typeof device?.[origin] === "string" ? device[origin] : "";
      if (!apiKey) continue;
      profiles.push({
        id: `${SAVED_ORIGIN_PROFILE_PREFIX}${origin}`,
        name: `Saved ${providerName} token`,
        baseUrl: origin,
        apiKey,
        storage: session?.[origin] ? "session" : "device",
      });
    }
    return profiles;
  } catch { return []; }
}

function emit() {
  cached = readAll();
  cachedSelectable = [...cached, ...savedGatewayProfiles()];
  listeners.forEach((listener) => listener());
}

export function subscribeKeyProfiles(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function listKeyProfiles(): ApiKeyProfile[] {
  return cached ?? (cached = readAll());
}

/** Named profiles plus any official-provider keys saved through the main API token settings. */
export function listSelectableKeyProfiles(): ApiKeyProfile[] {
  if (!cachedSelectable) cachedSelectable = [...listKeyProfiles(), ...savedGatewayProfiles()];
  return cachedSelectable;
}

/** Let API token settings invalidate the selector after changing origin-scoped credentials. */
export function notifyKeyProfilesChanged() {
  emit();
}

/** Plaintext local backup of persistent profiles only; session-only keys are deliberately omitted. */
export function exportKeyProfilesJson(): string {
  const profiles = listKeyProfiles()
    .filter((profile) => profile.storage === "device")
    .map(({ id, name, baseUrl, apiKey, usdPerCredit }) => ({ id, name, baseUrl, apiKey, usdPerCredit }));
  return JSON.stringify({ format: PROFILE_EXPORT_FORMAT, version: PROFILE_EXPORT_VERSION, exportedAt: new Date().toISOString(), profiles }, null, 2);
}

/** Validate and merge an exported JSON file into device storage, preserving unrelated/session profiles. */
export function importKeyProfilesJson(raw: string): number {
  if (raw.length > MAX_PROFILE_EXPORT_BYTES) throw new Error("That API key backup is too large to import.");
  let parsed: any;
  try { parsed = JSON.parse(raw); } catch { throw new Error("This file is not valid JSON."); }
  if (!parsed || parsed.format !== PROFILE_EXPORT_FORMAT || parsed.version !== PROFILE_EXPORT_VERSION || !Array.isArray(parsed.profiles)) {
    throw new Error("This is not a supported A2E Flow API key profile backup.");
  }
  if (parsed.profiles.length > MAX_IMPORTED_PROFILES) throw new Error(`A backup can contain at most ${MAX_IMPORTED_PROFILES} profiles.`);

  const seen = new Set<string>();
  const imported: Omit<ApiKeyProfile, "storage">[] = parsed.profiles.map((item: any, index: number) => {
    const baseUrl = typeof item?.baseUrl === "string" ? item.baseUrl.trim() : "";
    let url: URL;
    try { url = new URL(baseUrl); } catch { throw new Error(`Profile ${index + 1} has an invalid API base URL.`); }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
      throw new Error(`Profile ${index + 1} has an invalid API base URL.`);
    }
    const id = typeof item?.id === "string" ? item.id.trim() : "";
    const name = typeof item?.name === "string" ? item.name.trim() : "";
    const apiKey = typeof item?.apiKey === "string" ? item.apiKey.trim() : "";
    if (!id || id.length > 200 || !name || name.length > 100 || !apiKey || apiKey.length > 8192) {
      throw new Error(`Profile ${index + 1} is missing a valid name, ID, or API key.`);
    }
    if (seen.has(id)) throw new Error("This backup contains duplicate profile IDs.");
    seen.add(id);
    const usdPerCredit = item.usdPerCredit == null ? undefined : normalizeRate(item.usdPerCredit);
    if (item.usdPerCredit != null && usdPerCredit == null) throw new Error(`Profile ${index + 1} has an invalid USD-per-credit rate.`);
    return { id, name, baseUrl: baseUrl.replace(/\/+$/, ""), apiKey, usdPerCredit };
  });

  if (typeof window === "undefined") throw new Error("API key profiles can only be imported in a browser.");
  const next = [...listKeyProfiles().filter((profile) => !seen.has(profile.id)), ...imported.map((profile) => ({ ...profile, storage: "device" as const }))];
  const device = next.filter((profile) => profile.storage === "device").map(({ id, name, baseUrl, apiKey, usdPerCredit }) => ({ id, name, baseUrl, apiKey, usdPerCredit }));
  const session = next.filter((profile) => profile.storage === "session").map(({ id, name, baseUrl, apiKey, usdPerCredit }) => ({ id, name, baseUrl, apiKey, usdPerCredit }));
  const previousDevice = window.localStorage.getItem(DEVICE_KEY);
  const previousSession = window.sessionStorage.getItem(SESSION_KEY);
  try {
    if (device.length) window.localStorage.setItem(DEVICE_KEY, JSON.stringify(device));
    else window.localStorage.removeItem(DEVICE_KEY);
    if (session.length) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    try {
      if (previousDevice == null) window.localStorage.removeItem(DEVICE_KEY);
      else window.localStorage.setItem(DEVICE_KEY, previousDevice);
      if (previousSession == null) window.sessionStorage.removeItem(SESSION_KEY);
      else window.sessionStorage.setItem(SESSION_KEY, previousSession);
    } catch { /* storage rollback is best effort */ }
    throw new Error("Could not import API key profiles into browser storage.");
  }
  emit();
  return imported.length;
}

export function saveKeyProfile(input: { id?: string; name: string; baseUrl: string; apiKey: string; usdPerCredit?: number; storage?: "device" | "session" }): ApiKeyProfile {
  if (typeof window === "undefined") throw new Error("Key profiles can only be saved in a browser.");
  const usdPerCredit = input.usdPerCredit == null ? undefined : normalizeRate(input.usdPerCredit);
  if (input.usdPerCredit != null && usdPerCredit == null) throw new Error("USD per credit must be a positive finite number.");
  const profile: ApiKeyProfile = {
    id: input.id || (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `key-${Date.now()}-${Math.random().toString(36).slice(2)}`),
    name: input.name.trim() || "API key",
    baseUrl: input.baseUrl.trim().replace(/\/+$/, "") || PROFILE_DEFAULT_BASE,
    apiKey: input.apiKey.trim(),
    usdPerCredit,
    storage: input.storage ?? "device",
  };
  if (!profile.apiKey) throw new Error("Enter an API key before saving this profile.");
  const existing = listKeyProfiles().filter((item) => item.id !== profile.id);
  const next = [...existing, profile];
  try {
    const device = next.filter((item) => item.storage === "device").map(({ id, name, baseUrl, apiKey, usdPerCredit }) => ({ id, name, baseUrl, apiKey, usdPerCredit }));
    const session = next.filter((item) => item.storage === "session").map(({ id, name, baseUrl, apiKey, usdPerCredit }) => ({ id, name, baseUrl, apiKey, usdPerCredit }));
    if (device.length) window.localStorage.setItem(DEVICE_KEY, JSON.stringify(device));
    else window.localStorage.removeItem(DEVICE_KEY);
    if (session.length) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    throw new Error("Could not save the API key profile in browser storage.");
  }
  emit();
  return profile;
}

export function deleteKeyProfile(id: string): boolean {
  if (typeof window === "undefined") return false;
  const next = listKeyProfiles().filter((item) => item.id !== id);
  try {
    const device = next.filter((item) => item.storage === "device").map(({ id: profileId, name, baseUrl, apiKey, usdPerCredit }) => ({ id: profileId, name, baseUrl, apiKey, usdPerCredit }));
    const session = next.filter((item) => item.storage === "session").map(({ id: profileId, name, baseUrl, apiKey, usdPerCredit }) => ({ id: profileId, name, baseUrl, apiKey, usdPerCredit }));
    if (device.length) window.localStorage.setItem(DEVICE_KEY, JSON.stringify(device));
    else window.localStorage.removeItem(DEVICE_KEY);
    if (session.length) window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch { return false; }
  emit();
  return true;
}

export function credentialForProfile(id?: string | null): ApiCredential | null {
  if (!id) return null;
  const profile = listSelectableKeyProfiles().find((item) => item.id === id);
  return profile ? { apiKey: profile.apiKey, baseUrl: profile.baseUrl } : null;
}

export function replaceKeyProfiles(profiles: Array<Omit<ApiKeyProfile, "storage">>, storage: "device" | "session" = "device") {
  if (typeof window === "undefined") throw new Error("Key profiles can only be restored in a browser.");
  const valid = profiles.filter((item) => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.baseUrl === "string" && typeof item.apiKey === "string")
    .map((item) => ({ ...item, usdPerCredit: normalizeRate(item.usdPerCredit) }));
  try {
    const writeTarget = storage === "device" ? window.localStorage : window.sessionStorage;
    const other = storage === "device" ? window.sessionStorage : window.localStorage;
    const targetKey = storage === "device" ? DEVICE_KEY : SESSION_KEY;
    const otherKey = storage === "device" ? SESSION_KEY : DEVICE_KEY;
    writeTarget.setItem(targetKey, JSON.stringify(valid));
    other.removeItem(otherKey);
  } catch { throw new Error("Could not restore the API key profiles in browser storage."); }
  emit();
}

export function clearKeyProfiles() {
  try {
    window.localStorage.removeItem(DEVICE_KEY);
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch { /* storage may be unavailable */ }
  emit();
}
