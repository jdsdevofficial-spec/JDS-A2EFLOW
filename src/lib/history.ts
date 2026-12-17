import { a2e, A2EError } from "./api";
import { MODELS } from "./registry";
import { exactModelTierLabel } from "./modelName";
import type { Media } from "./types";
import type { ModelDef } from "./types";

/**
 * Account-wide finished-task history.
 *
 * Every A2E model family exposes `GET <base>/allRecords` (the same base as its
 * `<base>/<id>` detail endpoint). That is the only way to see work this browser did
 * not run itself — runs from the web app, another machine, or a workflow since deleted.
 * Records carry `result_url` / `video_url` / `hd_video` / `cover_url`, `coins`,
 * `createdAt` and an expiry (`expirationDate`, `remainingDays`, `isExpired`) — A2E
 * deletes results after a few days, so the list flags anything about to vanish.
 */

export interface HistoryItem {
  id: string;
  /** True when the provider says the file is already gone. */
  expired?: boolean;
  /** The endpoint family — used for sync bookkeeping, never shown to the user. */
  family: string;
  /** The exact model, e.g. "A2E v3" — this is the only model label the UI displays. */
  model: string;
  kind: Media;
  url: string;
  cover?: string;
  coins?: number;
  createdAt?: number;
  expiresAt?: number;
  expiresInDays?: number;
  status?: string;
}

export interface HistorySync {
  items: HistoryItem[];
  /** Families that answered, and how many records each returned. */
  perFamily: { family: string; model: string; count: number; error?: string; reason?: string; via?: string }[];
  fetchedAt: number;
}

/**
 * The history endpoint for a family, in the order to try.
 *
 * `allRecords` is not universal — it was assumed to be, and the assumption cost every image family
 * its history. A2E documents a different history operation per family:
 *
 *   GPT Image, Nano Banana, Wan images, Qwen, Flux, Kling Image → GET <base>/list
 *   video families                                             → GET <base>/allRecords
 *
 * So each family gets a list of candidates and the scanner takes the first that answers. A family
 * that answers with an empty list still counts as answered — that is a real "you have none", which is
 * a different fact from "this endpoint refused".
 */
export const HISTORY_ENDPOINTS = (base: string, kind?: Media | null, familyKind?: Media | null): string[] => {
  const family = base.split("/").pop() ?? "";
  const all = [`${base}/allRecords`, `${base}/list`, `${base}/records`];
  const list = [`${base}/list`, `${base}/allRecords`, `${base}/records`];
  // The family's own deliverable decides first, because a family *name* lies: `/v1/userImage2Video`
  // is A2E Video, an image-to-video family that produces clips, and a name-based rule sent it to
  // `list` — the verb for families that produce stills. Asking the wrong one is only harmless when
  // it fails; when it answers with an empty envelope the scan reads "you have no history".
  // `kind` is this model's own output; `familyKind` is what every model at the same base agrees on,
  // which is what an ambiguous tool (image *or* video) has to be judged by.
  const k = kind ?? familyKind ?? null;
  if (k === "video" || k === "audio") return all;
  if (k === "image") return list;
  // No single output kind (a tool that returns either): fall back to the name, but check "video"
  // before "image" for the same reason — `userImage2Video` contains both words.
  if (/video/i.test(family)) return all;
  if (/Image|Gpt|Nano|Flux|Qwen/i.test(family)) return list;
  return all;
};

const isUrl = (s: unknown): s is string => typeof s === "string" && /^https?:\/\//.test(s);

const EXT: [RegExp, Media][] = [
  [/\.(mp4|mov|webm|m4v)(\?|$)/i, "video"],
  [/\.(png|jpe?g|webp|gif)(\?|$)/i, "image"],
  [/\.(mp3|wav|m4a|aac|ogg)(\?|$)/i, "audio"],
];

const kindFromUrl = (url: string): Media | null => {
  for (const [re, t] of EXT) if (re.test(url)) return t;
  return null;
};

/**
 * Keys that are *inputs* or *metadata*, never deliverables: the source image a video was
 * animated from, the prompt, avatar/voice pickers, covers, thumbnails. A video task must
 * not put its input still image into the downloads list.
 */
/**
 * Keys that are never a deliverable, whatever the family.
 *
 * `image_url` used to be here, and it is the output for every image family: a2e's own schemas list
 * `data.image_url` and `data.result_image_url` as the result of a text-to-image task. Skipping it meant
 * a finished image whose record carried only `image_url` produced no row at all — while
 * `input_images` below was collected, which is exactly backwards: the reference photo went into the
 * download list and the generated picture did not.
 */
const ALWAYS_SKIP = /^(prompt|negative_prompt|name|_id|id|avatar_url|voice_url|source_url|input_url|input_images?|end_image_url|starting_video_url|cover_url|result_cover|cover|thumb|thumbnail|preview_url)$/i;

/**
 * `image_urls` is the outputs list for image models, but reference stills on video tasks.
 *
 * The same is true of the singular `image_url`, which is the *poster frame* on a video task and the
 * deliverable on an image task — so it is the output kind, not the key, that decides.
 */
const isNotAResult = (key: string, kind: Media | null) =>
  ALWAYS_SKIP.test(key) || (/^image_urls?$/i.test(key) && (kind === "video" || kind === "audio"));

const typeOf = (kind: Media | null, key: string, url: string): Media | null => {
  if (!kind) {
    // No known output kind: trust the key, then the file extension.
    if (/video/i.test(key) && !/cover|image|source|input|starting/i.test(key)) return "video";
    if (/audio|music|sound/i.test(key) && !/add_audio|voice/i.test(key)) return "audio";
    if (/cover|image|thumb/i.test(key)) return "image";
    return kindFromUrl(url);
  }
  // Known output kind: keep only URLs that can be that kind of deliverable.
  const byExt = kindFromUrl(url);
  if (kind === "video") {
    if (byExt === "image" || byExt === "audio") return null; // poster / audio track
    if (byExt === "video") return "video";
    return /video|hd|result|output|url|file/i.test(key) ? "video" : null;
  }
  if (kind === "audio") {
    if (byExt === "image" || byExt === "video") return null;
    return /audio|music|sound|result|output|url|file/i.test(key) ? "audio" : null;
  }
  if (kind === "image") {
    if (byExt === "video" || byExt === "audio") return null;
    return byExt === "image" || /image|result|output|url|file/i.test(key) ? "image" : null;
  }
  return null;
};

/**
 * Pull every *result* URL out of a task record, whatever key naming the family uses.
 * `kind` is the model's output kind, so a video task contributes only videos (its poster
 * frame is kept separately as `cover`, and its input image is ignored).
 */
export function urlsIn(record: any, kind?: Media | null): { url: string; type: Media }[] {
  const found = new Map<string, Media>();
  const walk = (v: any, key: string, depth: number) => {
    if (depth > 4 || v == null) return;
    if (Array.isArray(v)) { v.forEach((x) => walk(x, key, depth + 1)); return; }
    if (typeof v === "string") {
      if (!isUrl(v) || isNotAResult(key, kind ?? null)) return;
      const t = typeOf(kind ?? null, key, v);
      if (t && !found.has(v)) found.set(v, t);
      return;
    }
    if (typeof v === "object") for (const [k, val] of Object.entries(v)) walk(val, k, depth + 1);
  };
  walk(record, "", 0);
  return [...found].map(([url, type]) => ({ url, type }));
}

const firstUrl = (record: any, keys: string[]): string | undefined => {
  for (const k of keys) if (isUrl(record?.[k])) return record[k];
  return undefined;
};

/**
 * The tier a history record was produced by.
 *
 * A2E's record shapes are inconsistent per family, and the model selector is not always under a
 * `params` object — for some families it sits at the top level of the record. Rather than guess one
 * shape and silently fall back to the family name for the rest, this collects every candidate
 * object (named buckets first, then the record itself, then its direct children) and lets
 * `exactModelTierLabel` take the first selector key it finds. Depth is capped so a big record can't
 * turn this into a tree walk on every row.
 */
const SELECTOR_KEYS = ["model", "model_version", "model_type"];

const recordParams = (r: any): Record<string, unknown> => {
  if (!r || typeof r !== "object") return {};
  // Named buckets first: on most families the request echo lives here.
  for (const k of ["params", "request", "input", "req", "payload", "body", "config"]) {
    const v = r[k];
    if (v && typeof v === "object" && SELECTOR_KEYS.some((s) => v[s] !== undefined)) {
      return v as Record<string, unknown>;
    }
  }
  // Then the record itself: several families echo the selector at the top level.
  if (SELECTOR_KEYS.some((s) => r[s] !== undefined)) return r as Record<string, unknown>;
  // Then nested envelopes such as `{ request_data: { params: { model_type } } }`, bounded so a
  // large record can't turn this into an unbounded walk on every row.
  return nested(r, 2);
};

const nested = (obj: any, depth: number): Record<string, unknown> => {
  if (depth < 0 || !obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  if (SELECTOR_KEYS.some((s) => obj[s] !== undefined)) return obj as Record<string, unknown>;
  for (const v of Object.values(obj)) {
    const hit = nested(v, depth - 1);
    if (Object.keys(hit).length) return hit;
  }
  return {};
};

/**
 * Resolve hosted-file expiration metadata across A2E / Cheap.dev task schemas.
 *
 * Families do not agree on one field name:
 *  - `GenerationTask` / `SunoMusicTask` / `KlingOmniTask`: `expirationDate`, `remainingDays`, `isExpired` (+ total `expirationDays`)
 *  - `happyWanVideo`: `result_url_expires_at`
 *  - `SeedAudioTask`: `expiration_time`, `expiration_days` (total retention days from creation)
 *  - `share/downloadUrl`: `expires_at`
 */
export function resolveExpiry(r: any, created?: number, now = Date.now()): { expiresAt?: number; expiresInDays?: number; expired?: boolean } {
  const directExpires = parseWhen(
    r?.expirationDate ??
      r?.expiration_date ??
      r?.result_url_expires_at ??
      r?.expiration_time ??
      r?.expirationTime ??
      r?.expireAt ??
      r?.expire_at ??
      r?.expiresAt ??
      r?.expires_at ??
      r?.expiredAt,
  );
  // `expirationDays` / `expiration_days` is the *total retention period* from creation, not days
  // left today — only convert it to a deadline when we know when the task was created.
  const rawRetention = r?.expirationDays ?? r?.expiration_days;
  const retentionDays = rawRetention === undefined || rawRetention === null || rawRetention === "" ? NaN : Number(rawRetention);
  const expires =
    directExpires !== undefined
      ? directExpires
      : created !== undefined && Number.isFinite(retentionDays) && retentionDays > 0
        ? created + retentionDays * 86_400_000
        : undefined;
  // `remainingDays` is only one of the ways A2E reports this, and it is frequently absent even when
  // `expirationDate` is present. A2E deletes results after a few days, so a missing countdown must
  // fall back to the date rather than showing nothing.
  const rawDays = r?.remainingDays ?? r?.remaining_days ?? r?.remaining_day ?? r?.daysLeft ?? r?.leftDays;
  const parsedDays = rawDays === undefined || rawDays === null || rawDays === "" ? NaN : Number(rawDays);
  const days =
    Number.isFinite(parsedDays) ? parsedDays
      : expires !== undefined ? (expires - now) / 86_400_000
        : NaN;
  const expired = r?.isExpired === true || r?.is_expired === true || (expires !== undefined && expires <= now) ? true : undefined;
  return {
    expiresAt: expires,
    expiresInDays: Number.isFinite(days) ? days : undefined,
    expired,
  };
}

const toItem = (family: string, model: string, r: any, kind: Media | null, def?: ModelDef): HistoryItem[] => {
  const urls = urlsIn(r, kind);
  const coins = Number(r?.coins);
  const created = parseWhen(r?.createdAt ?? r?.created_at ?? r?.createTime ?? r?.created);
  const { expiresAt: expires, expiresInDays: days, expired } = resolveExpiry(r, created);
  // Poster/thumbnail only — shown next to a row, never listed as its own download.
  const cover = firstUrl(r, ["cover_url", "result_cover", "result_cover_url", "cover", "thumb_url", "preview_url", "image_url"]);
  // The exact model only: records from one family can come from different tiers, and the family
  // name is the less informative half of that pair. `family` is kept on the item for sync bookkeeping.
  const exact = (def ? exactModelTierLabel(def, recordParams(r)) : undefined) ?? model;
  return urls.map((u) => ({
    id: String(r?._id ?? r?.id ?? ""),
    family,
    model: exact,
    kind: u.type,
    url: u.url,
    cover: cover && cover !== u.url ? cover : undefined,
    coins: Number.isFinite(coins) ? coins : undefined,
    createdAt: created,
    expiresAt: expires,
    expiresInDays: days,
    expired,
    status: r?.current_status ?? r?.status,
  }));
};

/**
 * `GET /v1/userImage2Video/507…` → `GET /v1/userImage2Video/allRecords`
 *
 * Two shapes exist, and only one used to work. Video families put the id directly after the base
 * (`/v1/klingVideo/<id>`); every image family inserts a `detail` segment (`/v1/userGrokImage/detail/<id>`).
 * Cutting the last segment off the second shape left `/v1/userGrokImage/detail`, so the scan asked for
 * `/detail/allRecords` — a URL that does not exist — and every image family failed: Nano Banana, GPT
 * Image, Wan images, Qwen, Flux, Grok, Kling Image. The finished images were on the account the whole
 * time; the scanner was asking the wrong address.
 */
export const familyBase = (detail?: (id: string) => string): string | null => {
  if (!detail) return null;
  const p = detail("__ID__");
  const m = /^(.*)\/[^/]+$/.exec(p);
  if (!m) return null;
  return m[1].replace(/\/detail$/, "");
};

function recordsOf(payload: any): any[] {
  const d = payload?.data ?? payload;
  const cands = [d, d?.list, d?.records, d?.data, d?.items, d?.result, d?.rows];
  for (const c of cands) if (Array.isArray(c)) return c;
  // Sometimes the collection is wrapped in a single record's `all_records`.
  if (Array.isArray(d?.all_records)) return d.all_records;
  return [];
}

/**
 * Record timestamps arrive in several shapes: ISO strings, epoch milliseconds, epoch seconds, or a
 * numeric string. `Date.parse` silently returns NaN for the last two, and a NaN timestamp sorts a
 * record to the *bottom* of a newest-first list — which looks like a sort bug rather than a parse
 * bug. Everything is normalised to epoch ms, and anything unparseable is left undefined so the row
 * can show "unknown" instead of a 1970 date.
 */
export function parseWhen(v: unknown): number | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.getTime() : undefined;
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v <= 0) return undefined;
    // Anything below this is seconds, not milliseconds (year 2286 in ms).
    return v < 1e11 ? Math.round(v * 1000) : Math.round(v);
  }
  if (typeof v === "string") {
    const t = v.trim();
    if (/^\d+(\.\d+)?$/.test(t)) return parseWhen(Number(t));
    const ms = Date.parse(t);
    return Number.isFinite(ms) ? ms : undefined;
  }
  return undefined;
}

/**
 * The finished states A2E reports, compared case-insensitively and trimmed.
 *
 * A record whose status is `"Completed"` or `"SUCCESS "` used to be filtered out of the history list
 * entirely: the comparison lowercased nothing, so it read as "still running" and the row vanished
 * without any note. Whitespace matters for the same reason — the value comes from JSON A2E builds,
 * not from a value it normalises first.
 */
const DONE = new Set(["completed", "succeed", "success", "succeeded"]);

export const isFinished = (r: any): boolean => {
  const s = String(r?.current_status ?? r?.status ?? "").trim().toLowerCase();
  if (!s) return true; // no status at all: the record exists, so it is not a running task
  if (/fail|cancel|error|blocked|expired/.test(s)) return false;
  return DONE.has(s);
};

/**
 * Fetch finished tasks from every model family A2E exposes. Sequential-ish (3 at a time)
 * with a small gap so the per-endpoint query budget is not exhausted (429 carries
 * `Retry-After`, honoured once).
 */
/** The families that refused, grouped by why — one line per cause, not one per endpoint. */
export function historyFailures(h: HistorySync): { reason: string; families: string[] }[] {
  const by = new Map<string, string[]>();
  for (const f of h.perFamily) {
    if (!f.error) continue;
    const why = f.reason ?? "unavailable";
    by.set(why, [...(by.get(why) ?? []), f.family.replace(/^\/v1\//, "").replace(/\/detail$/, "")]);
  }
  return [...by].map(([reason, families]) => ({ reason, families }));
}

/**
 * The one output kind a family is known to produce, when every model sharing it agrees.
 *
 * A tool like Upscale returns an image *or* a video, so its family has no single kind
 * and the endpoint verb for its neighbours cannot be inferred from its own output — it has to be read
 * off the other models that live at the same base. Without this, `userImage2Video`'s kind reached the
 * scan but nothing else did.
 */
const sameFamilyKind = (base: string): Media | null => {
  const kinds = new Set<Media>();
  for (const m of MODELS) if (familyBase(m.detail) === base) m.out.forEach((o) => kinds.add(o));
  return kinds.size === 1 ? [...kinds][0] : null;
};

export async function syncHistory(signal?: AbortSignal): Promise<HistorySync> {
  // family base → model name + the kind of deliverable that family produces
  const families = new Map<string, { model: string; def: ModelDef; kind: Media | null }>();
  for (const m of MODELS) {
    const base = familyBase(m.detail);
    if (!base) continue;
    const known = families.get(base);
    const kind = m.out.length === 1 ? m.out[0] : null;
    // Prefer a family entry whose output kind is unambiguous (a video tool also listed as "tool").
    if (!known || (!known.kind && kind)) families.set(base, { model: m.name, def: m, kind });
  }

  const perFamily: HistorySync["perFamily"] = [];
  const items: HistoryItem[] = [];
  const seenId = new Set<string>();
  const entries = [...families.entries()];

  let cursor = 0;
  const worker = async () => {
    while (cursor < entries.length) {
      const [base, entry] = entries[cursor++];
      const { model, def, kind: kindOfModel } = entry;
      if (signal?.aborted) return;
      try {
        // Try each documented history verb until one answers. Every family has one; the mistake was
        // assuming they all shared the same name.
        let payload: any;
        let via: string | undefined;
        let viaPath: string | undefined;
        let last: any;
        for (const path of HISTORY_ENDPOINTS(base, kindOfModel, sameFamilyKind(base))) {
          try {
            try {
              payload = await a2e(path, { signal });
            } catch (e) {
              if (e instanceof A2EError && e.status === 429) {
                const wait = Math.max(3, e.retryAfter ?? 6) * 1000;
                await new Promise((r) => setTimeout(r, wait));
                payload = await a2e(path, { signal });
              } else throw e;
            }
            via = path.split("/").pop();
            viaPath = path;
            break;
          } catch (e) {
            last = e;
          }
        }
        if (via === undefined) throw last;
        let records = recordsOf(payload);
        // A full-ish first page means there may be more: these lists are paged (the documented
        // default page is 20) and a heavy few days can outgrow one page — records silently fell
        // off the end. Follow numbered pages aligned to the page size the family actually used,
        // bounded to 4 pages (up to 400 records per family, far past A2E's result retention).
        // A family that refuses the paging params keeps its first page — partial beats none.
        if (records.length >= 10 && viaPath) {
          const size = records.length;
          for (let page = 2; page <= 4; page++) {
            try {
              const more = recordsOf(await a2e(`${viaPath}?pageNum=${page}&pageSize=${size}`, { signal }));
              records = records.concat(more);
              if (more.length < size) break;
            } catch {
              break;
            }
          }
        }
        const done = records.filter(isFinished);
        for (const r of done) {
          const id = String(r?._id ?? r?.id ?? r?.url ?? "");
          if (id && seenId.has(id)) continue;
          if (id) seenId.add(id);
          // A2E records keep the tier that produced them; prefer it over the family name.
          items.push(...toItem(base, model, r, kindOfModel, def));
        }
        perFamily.push({ family: base, model, count: done.length, via });
      } catch (e: any) {
        // A reason a person can act on, not a status code. "404" says nothing; "this endpoint keeps no
        // history" says the files are not missing, they were never listed here.
        const status = e?.status ?? 0;
        const msg = String(e?.message ?? e);
        // The status is not always on the error: A2E answers some of these with a 404 body and the
        // client sees no status at all, which is how eight families all read as "server error" when
        // the truth was a URL that does not exist.
        const reason =
          status === 401 || status === 403 ? "your key is not allowed to read it"
          : status === 429 || /too many|rate.?limit/i.test(msg) ? "rate-limited, try again shortly"
          : status === 404 || /not found|\b404\b|cannot\s+(get|post)/i.test(msg) ? "this endpoint keeps no history"
          : /validation failed/i.test(msg) ? "A2E rejects the request shape"
          : status >= 500 ? "A2E returned a server error" : msg;
        perFamily.push({ family: base, model, count: 0, error: e?.message ?? String(e), reason });
      }
      await new Promise((r) => setTimeout(r, 180));
    }
  };
  await Promise.all([worker(), worker(), worker()]);

  // Newest first. Undefined timestamps go last rather than sorting as epoch 0 by accident, and the
  // id breaks ties so a run of same-second records keeps a stable order between refreshes.
  items.sort((a, b) => {
    const at = a.createdAt, bt = b.createdAt;
    if (at === undefined && bt === undefined) return a.id.localeCompare(b.id);
    if (at === undefined) return 1;
    if (bt === undefined) return -1;
    return bt - at || a.id.localeCompare(b.id);
  });
  return { items, perFamily, fetchedAt: Date.now() };
}
