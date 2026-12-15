/**
 * Tolerant reader for A2E's `{code, data, trace_id, msg}` envelopes.
 *
 * The quote endpoint (and a few others) answer HTTP 200 with a business error in
 * `code`/`msg` instead of `data`, and some tenants return the payload with a different
 * top-level key. Everything that reads a quote goes through here so a malformed or
 * error response can never look like a valid price.
 */

export interface Envelope<T> {
  ok: boolean;
  data: T | null;
  error?: string;
  /** What we actually received, for diagnostics. */
  shape: string;
}

const deepen = (v: any): any =>
  typeof v === "string" && /^[[{]/.test(v.trim()) ? (() => { try { return JSON.parse(v); } catch { return v; } })() : v;

export function readEnvelope<T = any>(raw: any): Envelope<T> {
  const shape = describe(raw);
  let body: any = deepen(raw);
  // Unwrap transport-shaped responses: { response: … } or { body: "<json string>" }.
  for (const k of ["response", "body", "payload"]) {
    if (body && typeof body === "object" && k in body) {
      const inner = deepen((body as any)[k]);
      if (inner && typeof inner === "object") { body = inner; break; }
    }
  }

  if (body == null) return { ok: false, data: null, error: "Empty response", shape };

  const codeRaw = body.code ?? body.status;
  if (codeRaw !== undefined) {
    const code = Number(codeRaw);
    if (Number.isFinite(code) && code !== 0 && code !== 200) {
      return { ok: false, data: null, error: String(body.msg ?? body.message ?? body.err_message ?? `Business error ${code}`), shape };
    }
  }
  if (body.success === false) {
    return { ok: false, data: null, error: String(body.msg ?? body.message ?? "Request failed"), shape };
  }

  let data = deepen(body.data);
  if (data === undefined || data === null) {
    for (const k of ["result", "quote", "estimate", "payload"]) {
      if (body[k] !== undefined) { data = deepen(body[k]); break; }
    }
  }
  if (data === undefined) data = body;
  if (data === null) return { ok: false, data: null, error: String(body.msg ?? "No data in response"), shape };
  return { ok: true, data: data as T, shape };
}

/** Short structural description of a value: keys + primitive preview. */
export function describe(v: any, depth = 0): string {
  if (v === null) return "null";
  if (v === undefined) return "undefined";
  if (Array.isArray(v)) return `[${v.length}${v.length && depth < 2 ? ` · ${describe(v[0], depth + 1)}` : ""}]`;
  if (typeof v === "object") {
    const keys = Object.keys(v);
    if (!keys.length) return "{}";
    return `{${keys.slice(0, 6).join(", ")}${keys.length > 6 ? ", …" : ""}}`;
  }
  return JSON.stringify(v)?.slice(0, 28) ?? String(v).slice(0, 28);
}
