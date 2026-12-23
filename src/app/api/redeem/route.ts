import { NextResponse } from "next/server";
import { hashRedeemCode, signedInUser, serviceDb } from "@/lib/redeem/server";

export const dynamic = "force-dynamic";
const fail = (message: string, status: number) => NextResponse.json({ error: message }, { status });

export async function GET() {
  const user = await signedInUser();
  if (!user) return fail("Sign in to check redeemed access.", 401);
  try {
    const { data, error } = await serviceDb().from("redeem_grants")
      .select("api_slot,gateway,unit,budget,remaining,active,updated_at")
      .eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    if (!data || !data.active) return NextResponse.json({ grant: null });
    return NextResponse.json({ grant: {
      apiSlot: data.api_slot, gateway: data.gateway, unit: data.unit,
      budget: Number(data.budget), remaining: Number(data.remaining), active: data.active,
    } });
  } catch (error: any) {
    return fail(error?.message ?? "Could not check redeem access.", 503);
  }
}

export async function POST(request: Request) {
  const user = await signedInUser();
  if (!user) return fail("Sign in before redeeming a code.", 401);
  let input: any;
  try { input = await request.json(); } catch { return fail("Invalid JSON body.", 400); }
  const rawCode = typeof input.code === "string" ? input.code.trim() : "";
  const normalized = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^FLOW[A-Z0-9]{16}$/.test(normalized)) return fail("Enter a complete FLOW redeem code.", 400);
  try {
    const { data, error } = await serviceDb().rpc("redeem_access_code", {
      p_code_hash: hashRedeemCode(rawCode),
      p_user_id: user.id,
      p_user_email: user.email ?? "",
    });
    if (error) throw error;
    if (!data?.ok) return fail(data?.error ?? "That code could not be redeemed.", 409);
    return NextResponse.json({ grant: data.grant });
  } catch (error: any) {
    return fail(error?.message ?? "Could not redeem code.", 503);
  }
}
