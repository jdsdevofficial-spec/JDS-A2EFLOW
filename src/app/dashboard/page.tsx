import { supabasePublishableKey, supabaseUrl } from "@/lib/supabase/env";
import { CanvasApp } from "./CanvasApp";

// Read public Supabase env vars at request time so unprefixed SUPABASE_* vars
// configured on the host are forwarded to the browser canvas for cloud sync.
export const dynamic = "force-dynamic";

/** The middleware verifies sign-in before this server route can ship the canvas. */
export default function DashboardPage() {
  const url = supabaseUrl();
  const key = supabasePublishableKey();
  return <CanvasApp supabaseConfig={url && key ? { url, key } : null} />;
}
