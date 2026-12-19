import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";
import { CanvasApp } from "../dashboard/CanvasApp";

export const dynamic = "force-dynamic";

/** Signed-in workflow canvas. */
export default function WorkflowCanvasPage() {
  const url = supabaseUrl();
  const key = supabasePublishableKey();
  return <CanvasApp supabaseConfig={url && key ? { url, key } : null} />;
}
