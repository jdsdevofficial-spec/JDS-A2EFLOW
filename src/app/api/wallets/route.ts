import { NextResponse } from "next/server";
import { signedInUser, serviceDb } from "@/lib/redeem/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await signedInUser();
  if (!user) return NextResponse.json({ error: "Sign in to view wallets." }, { status: 401 });

  try {
    const db = serviceDb();
    const [{ data: grant, error: grantError }, { data: campaign, error: campaignError }] = await Promise.all([
      db.from("redeem_grants").select("unit,remaining,active").eq("user_id", user.id).maybeSingle(),
      db.from("seo_campaign_credit_balances").select("balance,lifetime_earned").eq("user_id", user.id).maybeSingle(),
    ]);
    if (grantError) throw grantError;
    if (campaignError) throw campaignError;

    const seoCredits = Math.max(0, Number(campaign?.balance ?? 0));
    const redeemCredits = grant?.active && grant.unit === "credits" ? Math.max(0, Number(grant.remaining ?? 0)) : 0;
    const redeemUsd = grant?.active && grant.unit === "usd" ? Math.max(0, Number(grant.remaining ?? 0)) : null;

    return NextResponse.json({
      a2eflow: {
        credits: seoCredits + redeemCredits,
        seoCredits,
        redeemCredits,
        redeemUsd,
        lifetimeSeoEarned: Math.max(0, Number(campaign?.lifetime_earned ?? 0)),
      },
    }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load A2EFlow wallet." }, { status: 503 });
  }
}
