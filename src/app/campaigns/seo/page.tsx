import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/supabase/env";
import { SeoBacklinkCampaign } from "@/components/SeoBacklinkCampaign";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "SEO Backlink Campaign — A2EFlow",
  description: "Share A2EFlow with a published backlink and earn credits after verification.",
};

export default async function SeoCampaignPage() {
  if (!supabaseConfigured()) redirect("/dashboard");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fcampaigns%2Fseo");
  return <SeoBacklinkCampaign />;
}
