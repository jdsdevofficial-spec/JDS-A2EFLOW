import { createClient, type PublicSupabaseConfig } from "./supabase/client";
import { supabaseConfigured } from "./supabase/env";
import { wipeLocalWorkspace } from "./api";
import { setSyncClient, pullWorkflowMeta, pullSettings, CURRENT_KEY } from "./sync";
import {
  useStore,
  library,
  loadSaved,
  localSavedAt,
  setLocalSavedAt,
  setCloudBooting,
  applyCloudSettings,
  reportCloudIssue,
  retryCloudSync,
  persistWorkflow,
  workflowUnsaved,
  type Workflow,
} from "./store";
import type { Settings } from "./types";

let bootGen = 0;
let listenersBound = false;
let boundClient: unknown = null;

function bindRecoveryListeners(supabase: ReturnType<typeof createClient>) {
  if (typeof window !== "undefined" && !listenersBound) {
    listenersBound = true;
    window.addEventListener("online", () => retryCloudSync());
  }
  if (boundClient !== supabase && typeof supabase.auth?.onAuthStateChange === "function") {
    boundClient = supabase;
    supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        retryCloudSync();
      }
    });
  }
}

/**
 * Called once, before the canvas mounts.
 *
 * Order matters: the local copy is already on screen by the time this runs, so
 * the cloud restore must never make the page appear empty. It adopts the cloud
 * canvas when no local save existed at startup, when the account changed, or
 * when the cloud row is strictly newer than the last local content save — and
 * never overwrites edits the user made while loading.
 */
export async function bootstrapSync(
  localAtLaunch: Workflow | null = loadSaved(),
  config?: PublicSupabaseConfig | null
): Promise<void> {
  const myBoot = ++bootGen;
  const hasConfig = Boolean((config?.url && config?.key) || supabaseConfigured());
  if (!hasConfig) {
    setSyncClient(null);
    return;
  }
  const supabase = config?.url && config?.key ? createClient(config) : createClient();
  // Hold cloud pushes until bootstrap decides whether cloud or local wins, so
  // initial mount/layout cannot overwrite a newer cloud row with the starter template.
  setCloudBooting(true);
  setSyncClient(supabase);
  bindRecoveryListeners(supabase);

  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (myBoot !== bootGen) return;
    if (userError) {
      console.warn("[a2e-sync] bootstrap auth.getUser failed:", userError);
      const msg = String(userError.message ?? "");
      if (!/session missing|no session|not authenticated|jwt missing/i.test(msg)) {
        reportCloudIssue(/fetch|network|abort|timeout/i.test(msg) ? "offline" : "server", msg);
      }
    }
    if (!user) return;

    // A different account on the same browser must never inherit the previous
    // user's canvas — or push it into their own cloud row. Wipe once, at the
    // moment the account changes.
    const prevUser = localStorage.getItem("a2e-flow:user");
    const switchedUser = Boolean(prevUser && prevUser !== user.id);
    if (switchedUser) wipeLocalWorkspace();
    localStorage.setItem("a2e-flow:user", user.id);

    // Settings: cloud wins if present, without echoing a redundant write back.
    const cloudSettings = await pullSettings<Settings>();
    if (myBoot !== bootGen) return;
    if (cloudSettings && Object.keys(cloudSettings).length) {
      applyCloudSettings(cloudSettings);
    }

    // Current canvas: pull cloud when there is no non-empty local canvas, the
    // account switched, or local carries a timestamp we can compare against
    // Supabase's updated_at (so newer edits made on another browser win).
    const localAt = switchedUser ? 0 : localSavedAt();
    const hasLocal =
      !switchedUser &&
      Boolean(localAtLaunch && Array.isArray(localAtLaunch.nodes) && localAtLaunch.nodes.length > 0);
    if (!hasLocal || localAt > 0) {
      const cloud = await pullWorkflowMeta(CURRENT_KEY);
      if (myBoot !== bootGen) return;
      const cloudNewer =
        !hasLocal ||
        Boolean(cloud?.updatedAt && cloud.updatedAt > localAt + 1000);
      if (cloud?.workflow?.nodes?.length && cloudNewer && !workflowUnsaved()) {
        useStore.getState().load(cloud.workflow);
        if (cloud.updatedAt) setLocalSavedAt(cloud.updatedAt);
      } else if (switchedUser && !workflowUnsaved()) {
        useStore.getState().load({ name: "Untitled workflow", nodes: [], edges: [] }, { force: true });
      }
    }

    // Library list, merged into local storage for offline use.
    await library.hydrate();
    if (myBoot !== bootGen) return;

    setCloudBooting(false);
    // A signed-in canvas must be mirrored even if the user has not edited since
    // login. This also uploads the existing browser canvas on first account sync.
    persistWorkflow();
  } finally {
    if (myBoot === bootGen) setCloudBooting(false);
  }
}
