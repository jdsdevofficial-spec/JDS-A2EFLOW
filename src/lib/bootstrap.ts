import { createClient } from "./supabase/client";
import { supabaseConfigured } from "./supabase/env";
import { wipeLocalWorkspace } from "./api";
import { setSyncClient, pullWorkflow, pullSettings, CURRENT_KEY } from "./sync";
import { useStore, library, loadSaved, persistWorkflow, workflowUnsaved, type Workflow } from "./store";
import type { Settings } from "./types";

/**
 * Called once, before the canvas mounts.
 *
 * Order matters: the local copy is already on screen by the time this runs, so
 * the cloud restore must never make the page appear empty. It only replaces
 * the starter canvas when no local save existed at app startup and the user
 * has not started editing in this session.
 */
export async function bootstrapSync(localAtLaunch: Workflow | null = loadSaved()): Promise<void> {
  if (!supabaseConfigured()) {
    setSyncClient(null);
    return;
  }
  const supabase = createClient();
  setSyncClient(supabase);

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  // A different account on the same browser must never inherit the previous
  // user's canvas — or push it into their own cloud row. Wipe once, at the
  // moment the account changes.
  const prevUser = localStorage.getItem("a2e-flow:user");
  if (prevUser && prevUser !== user.id) wipeLocalWorkspace();
  localStorage.setItem("a2e-flow:user", user.id);

  // Settings: cloud wins if present, since they are global preferences.
  const cloudSettings = await pullSettings<Settings>();
  if (cloudSettings && Object.keys(cloudSettings).length) {
    useStore.getState().set({ settings: cloudSettings });
  }

  // Current canvas: only adopt the cloud copy if there was no saved local canvas
  // when this app started, and the user has not edited the starter canvas while
  // authentication/network requests were in flight.
  const hasLocal = !!(localAtLaunch && Array.isArray(localAtLaunch.nodes));
  if (!hasLocal) {
    const cloud = await pullWorkflow(CURRENT_KEY);
    if (cloud?.nodes?.length && !workflowUnsaved()) useStore.getState().load(cloud);
  }

  // Library list, merged into local storage for offline use.
  await library.hydrate();

  // A signed-in canvas must be mirrored even if the user has not edited since
  // login. This also uploads the existing browser canvas on first account sync.
  persistWorkflow();
}
