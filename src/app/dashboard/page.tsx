import type { Metadata } from "next";
import { MODELS } from "@/lib/registry";
import { supabaseConfigured } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { DashboardExperience } from "@/components/DashboardExperience";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "A2E Studio — Your AI creative workspace",
  description: "Explore image, video and audio models, then connect your creative process in one visual workflow studio.",
};

export default async function DashboardPage() {
  let email: string | null = null;
  if (supabaseConfigured()) {
    try {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      email = data.user?.email ?? null;
    } catch {
      // Account details are optional; middleware handles access.
    }
  }

  const firstName = email?.split("@")[0]?.split(/[._-]/)[0];
  const featured = MODELS
    .filter((model) => ["happy-wan", "kling-3.0", "seedance-2.0"].includes(model.id))
    .slice(0, 3)
    .map(({ id, name, group, kind, desc }) => ({ id, name, group, kind: String(kind), desc }));

  return <DashboardExperience firstName={firstName} email={email} modelCount={MODELS.length} featured={featured} />;
}
