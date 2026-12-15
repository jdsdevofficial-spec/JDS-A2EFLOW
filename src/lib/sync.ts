import type { Workflow } from "./store";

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

/** Called once from the app shell after auth is known to exist. */
export function setSyncClient(c: Client | null) {
  client = c;
}

export const syncEnabled = () => client !== null;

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
 * cloud saves" (the `workflows` table, its unique key, or its columns are
 * missing — schema drift on an older project). Distinct on purpose: the fix is
 * "re-run supabase/schema.sql", not "try again later".
 */
function isUnconfigured(error: { code?: string; message?: string } | null): boolean {
  const c = String(error?.code ?? "");
  const m = String(error?.message ?? "");
  return c === "42P01" || c === "42P07" || c === "42703" || c === "42P10" || /does not exist|schema cache|could not find|on conflict/i.test(m);
}

/** Write (or overwrite) one workflow. Debounced by the caller. */
export async function pushWorkflow(name: string, wf: Workflow): Promise<PushOutcome> {
  if (!client) return { ok: false, reason: "signed-out" };
  try {
    const { data: userData } = await client.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) return { ok: false, reason: "signed-out" };

    const { error } = await client
      .from("workflows")
      .upsert(
        { user_id: userId, name, data: wf as unknown as Record<string, unknown>, updated_at: new Date().toISOString() },
        { onConflict: "user_id,name" }
      );
    if (!error) return { ok: true };
    return { ok: false, reason: isUnconfigured(error) ? "unconfigured" : "server" };
  } catch {
    // The request itself never completed — network, not the database.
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
    if (error || !data) return null;
    return data.data as Workflow;
  } catch {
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
  if (!client) return { outcome: { ok: false, reason: "signed-out" }, rows: {} };
  try {
    const { data: userData } = await client.auth.getUser();
    if (!userData.user?.id) return { outcome: { ok: false, reason: "signed-out" }, rows: {} };
    const { data, error } = await client
      .from("workflows")
      .select("name, data")
      .neq("name", CURRENT_KEY)
      .order("updated_at", { ascending: false });
    if (error) {
      return { outcome: { ok: false, reason: isUnconfigured(error) ? "unconfigured" : "server" }, rows: {} };
    }
    const rows: Record<string, Workflow> = {};
    for (const row of ((data ?? []) as Row[])) rows[row.name] = row.data;
    return { outcome: { ok: true }, rows };
  } catch {
    return { outcome: { ok: false, reason: "offline" }, rows: {} };
  }
}

export async function deleteWorkflow(name: string): Promise<boolean> {
  if (!client) return false;
  try {
    const { error } = await client.from("workflows").delete().eq("name", name);
    return !error;
  } catch {
    return false;
  }
}

export async function pushSettings(data: Record<string, unknown>): Promise<void> {
  if (!client) return;
  try {
    const { data: userData } = await client.auth.getUser();
    const userId = userData.user?.id;
    if (!userId) return;
    await client
      .from("settings")
      .upsert({ user_id: userId, data, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  } catch {
    /* offline is fine */
  }
}

export async function pullSettings<T>(): Promise<T | null> {
  if (!client) return null;
  try {
    const { data, error } = await client.from("settings").select("data").maybeSingle();
    if (error || !data) return null;
    return data.data as T;
  } catch {
    return null;
  }
}
