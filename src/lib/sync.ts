import type { Workflow } from "./store";
import type { EncryptedKeyVault } from "./keyVaultCrypto";

/**
 * Cloud mirror for the canvas.
 *
 * Design rule: localStorage stays the source of truth for the live session, and
 * Supabase is a *mirror*. Every call here is best-effort and swallows its
 * errors — a failed sync must never block the canvas, because the user can
 * still keep working offline and the local save path covers them.
 *
 * The reserved name below is the auto-persisted "current canvas" row, so it is
 * restored on load exactly like the local one. Named saves use the library.
 */
export const CURRENT_KEY = "__current__";

type Client = import("@supabase/supabase-js").SupabaseClient;

let client: Client | null = null;
let clientGen = 0;
let lastError: string | undefined;

/** Called once from the app shell after auth is known to exist. */
export function setSyncClient(c: Client | null) {
  client = c;
  clientGen += 1;
}

/** Monotonic counter incremented whenever the underlying Supabase client changes. */
export const syncClientGeneration = () => clientGen;

export const syncEnabled = () => client !== null;

/** Latest diagnostic message from a failed Supabase auth/read/write call. */
export const lastCloudError = () => lastError;

interface Row {
  name: string;
  data: Workflow;
}

/** What a cloud write actually did — the reason matters when it did not land. */
export type PushOutcome =
  | { ok: true }
  | { ok: false; reason: "signed-out" | "offline" | "unconfigured" | "server" };

/**
 * Postgres/PostgREST answers that mean "this database was never set up for
 * cloud saves" (the `workflows` table, its unique key, its columns, grants, or
 * RLS policies are missing — schema drift on an older project). Distinct on
 * purpose: the fix is "re-run supabase/schema.sql", not "try again later".
 */
function isUnconfigured(error: { code?: string; message?: string } | null): boolean {
  const c = String(error?.code ?? "");
  const m = String(error?.message ?? "");
  return (
    c === "42P01" ||
    c === "42P07" ||
    c === "42703" ||
    c === "42P10" ||
    c === "42501" ||
    c === "PGRST204" ||
    c === "PGRST205" ||
    /does not exist|schema cache|could not find|on conflict|permission denied|row-level security/i.test(m)
  );
}

function formatError(error: { code?: string; message?: string } | null | undefined): string | undefined {
  if (!error) return undefined;
  const code = String(error.code ?? "").trim();
  const message = String(error.message ?? "").trim();
  if (code && message) return `${code}: ${message}`;
  return message || code || undefined;
}

async function resolveUser(): Promise<{ ok: true; userId: string } | { ok: false; reason: "signed-out" | "offline" | "server" }> {
  if (!client) return { ok: false, reason: "signed-out" };
  try {
    // Prefer the local session cookie for client writes so rapid edits and
    // pagehide/beforeunload flushes do not stall on an extra auth HTTP roundtrip.
    // Every Supabase table write is still verified server-side by the JWT + RLS.
    if (typeof client.auth.getSession === "function") {
      try {
        const { data: sessData } = await client.auth.getSession();
        const sessionUserId = sessData?.session?.user?.id;
        if (sessionUserId) return { ok: true, userId: sessionUserId };
      } catch {
        // Fall through to getUser() so auth/network errors are classified properly.
      }
    }
    const { data, error } = await client.auth.getUser();
    if (data.user?.id) return { ok: true, userId: data.user.id };
    if (error) {
      const msg = String(error.message ?? "");
      const isMissing = /session missing|no session|not authenticated|jwt missing/i.test(msg);
      if (!isMissing) {
        lastError = formatError(error);
        console.warn("[a2e-sync] auth.getUser failed:", error);
        return { ok: false, reason: /fetch|network|abort|timeout/i.test(msg) ? "offline" : "server" };
      }
    }
    return { ok: false, reason: "signed-out" };
  } catch (e) {
    lastError = e instanceof Error ? e.message : String(e);
    console.warn("[a2e-sync] auth.getUser threw:", e);
    return { ok: false, reason: "offline" };
  }
}

/** Write (or overwrite) one workflow. Debounced by the caller. */
export async function pushWorkflow(name: string, wf: Workflow): Promise<PushOutcome> {
  if (!client) {
    lastError = undefined;
    return { ok: false, reason: "signed-out" };
  }
  const authRes = await resolveUser();
  if (!authRes.ok) return authRes;
  try {
    const { error } = await client
      .from("workflows")
      .upsert(
        { user_id: authRes.userId, name, data: wf as unknown as Record<string, unknown>, updated_at: new Date().toISOString() },
        { onConflict: "user_id,name" }
      );
    if (!error) {
      lastError = undefined;
      return { ok: true };
    }
    lastError = formatError(error);
    console.warn("[a2e-sync] pushWorkflow failed:", { name, code: error.code, message: error.message });
    return { ok: false, reason: isUnconfigured(error) ? "unconfigured" : "server" };
  } catch (e) {
    // The request itself never completed — network, not the database.
    lastError = e instanceof Error ? e.message : String(e);
    console.warn("[a2e-sync] pushWorkflow threw:", { name, error: e });
    return { ok: false, reason: "offline" };
  }
}

/** Fetch one workflow by name, or null. */
export async function pullWorkflow(name: string): Promise<Workflow | null> {
  if (!client) return null;
  try {
    const { data, error } = await client
      .from("workflows")
      .select("data")
      .eq("name", name)
      .maybeSingle();
    if (error) {
      lastError = formatError(error);
      console.warn("[a2e-sync] pullWorkflow failed:", { name, code: error.code, message: error.message });
      return null;
    }
    if (!data) return null;
    return data.data as Workflow;
  } catch (e) {
    console.warn("[a2e-sync] pullWorkflow threw:", { name, error: e });
    return null;
  }
}

/** Fetch one workflow along with its server `updated_at` timestamp (ms), when present. */
export async function pullWorkflowMeta(name: string): Promise<{ workflow: Workflow; updatedAt?: number } | null> {
  if (!client) return null;
  try {
    const { data, error } = await client
      .from("workflows")
      .select("data, updated_at")
      .eq("name", name)
      .maybeSingle();
    if (error) {
      // Older projects missing `updated_at` still return the workflow body.
      if (String(error.code ?? "") === "42703") {
        const wf = await pullWorkflow(name);
        return wf ? { workflow: wf } : null;
      }
      lastError = formatError(error);
      console.warn("[a2e-sync] pullWorkflowMeta failed:", { name, code: error.code, message: error.message });
      return null;
    }
    if (!data?.data) return null;
    const rawTs = (data as { updated_at?: string | null }).updated_at;
    const parsed = rawTs ? Date.parse(rawTs) : NaN;
    return {
      workflow: data.data as Workflow,
      updatedAt: Number.isFinite(parsed) ? parsed : undefined,
    };
  } catch (e) {
    console.warn("[a2e-sync] pullWorkflowMeta threw:", { name, error: e });
    return null;
  }
}

/**
 * All named workflows, newest first. The outcome says whether the account
 * library could be read at all — "signed-out"/"offline"/"unconfigured" name
 * why it could not, so the UI can say something true instead of showing an
 * empty list that looks like "no saved workflows".
 */
export async function pullLibrary(): Promise<{ outcome: PushOutcome; rows: Record<string, Workflow> }> {
  if (!client) {
    lastError = undefined;
    return { outcome: { ok: false, reason: "signed-out" }, rows: {} };
  }
  const authRes = await resolveUser();
  if (!authRes.ok) return { outcome: authRes, rows: {} };
  try {
    const { data, error } = await client
      .from("workflows")
      .select("name, data")
      .neq("name", CURRENT_KEY)
      .order("updated_at", { ascending: false });
    if (error) {
      lastError = formatError(error);
      console.warn("[a2e-sync] pullLibrary failed:", { code: error.code, message: error.message });
      return { outcome: { ok: false, reason: isUnconfigured(error) ? "unconfigured" : "server" }, rows: {} };
    }
    lastError = undefined;
    const rows: Record<string, Workflow> = {};
    for (const row of ((data ?? []) as Row[])) rows[row.name] = row.data;
    return { outcome: { ok: true }, rows };
  } catch (e) {
    lastError = e instanceof Error ? e.message : String(e);
    console.warn("[a2e-sync] pullLibrary threw:", e);
    return { outcome: { ok: false, reason: "offline" }, rows: {} };
  }
}

export async function deleteWorkflow(name: string): Promise<boolean> {
  if (!client) return false;
  try {
    const { error } = await client.from("workflows").delete().eq("name", name);
    if (error) {
      console.warn("[a2e-sync] deleteWorkflow failed:", { name, code: error.code, message: error.message });
      return false;
    }
    return true;
  } catch (e) {
    console.warn("[a2e-sync] deleteWorkflow threw:", { name, error: e });
    return false;
  }
}

export async function pushSettings(data: Record<string, unknown>): Promise<void> {
  if (!client) return;
  const authRes = await resolveUser();
  if (!authRes.ok) return;
  try {
    const { error } = await client
      .from("settings")
      .upsert({ user_id: authRes.userId, data, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) console.warn("[a2e-sync] pushSettings failed:", { code: error.code, message: error.message });
  } catch (e) {
    console.warn("[a2e-sync] pushSettings threw:", e);
  }
}

export async function pushCredentialVault(envelope: EncryptedKeyVault): Promise<boolean> {
  if (!client) return false;
  const authRes = await resolveUser();
  if (!authRes.ok) return false;
  try {
    const { error } = await client.from("credential_vault").upsert(
      { user_id: authRes.userId, data: envelope, updated_at: new Date().toISOString() },
      { onConflict: "user_id" },
    );
    if (error) {
      lastError = formatError(error);
      console.warn("[a2e-sync] encrypted key-vault write failed:", { code: error.code, message: error.message });
      return false;
    }
    lastError = undefined;
    return true;
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    console.warn("[a2e-sync] encrypted key-vault write threw:", error);
    return false;
  }
}

export async function pullCredentialVault(): Promise<EncryptedKeyVault | null> {
  if (!client) return null;
  try {
    const { data, error } = await client.from("credential_vault").select("data").maybeSingle();
    if (error) {
      lastError = formatError(error);
      console.warn("[a2e-sync] encrypted key-vault read failed:", { code: error.code, message: error.message });
      return null;
    }
    return data?.data as EncryptedKeyVault | null;
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    console.warn("[a2e-sync] encrypted key-vault read threw:", error);
    return null;
  }
}

export async function pullSettings<T>(): Promise<T | null> {
  if (!client) return null;
  try {
    const { data, error } = await client.from("settings").select("data").maybeSingle();
    if (error) {
      console.warn("[a2e-sync] pullSettings failed:", { code: error.code, message: error.message });
      return null;
    }
    if (!data) return null;
    return data.data as T;
  } catch (e) {
    console.warn("[a2e-sync] pullSettings threw:", e);
    return null;
  }
}
