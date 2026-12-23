import { NextResponse } from "next/server";
import { apiKeySlots, createRedeemCode, encryptRedeemCode, hashRedeemCode, isOwner, isValidRedeemBudget, safeCodeRow, serviceDb, type RedeemGateway, type RedeemUnit } from "@/lib/redeem/server";

export const dynamic = "force-dynamic";
const jsonError = (message: string, status: number) => NextResponse.json({ error: message }, { status });

export async function GET() {
  const { allowed } = await isOwner();
  if (!allowed) return jsonError("Owner access required.", 403);
  try {
    const db = serviceDb();
    const pageSize = 500;
    const codes: any[] = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await db.from("redeem_codes")
        .select("id,code_hint,code_ciphertext,api_slot,gateway,unit,budget,note,redeemed_at,redeemed_by_email,created_at,revoked_at")
        .order("created_at", { ascending: false }).range(offset, offset + pageSize - 1);
      if (error) throw error;
      codes.push(...(data ?? []));
      if ((data ?? []).length < pageSize) break;
    }
    const codeIds = codes.map((row) => row.id);
    const grantPages = await Promise.all(Array.from({ length: Math.ceil(codeIds.length / 200) }, (_, index) =>
      db.from("redeem_grants").select("code_id,remaining,active").in("code_id", codeIds.slice(index * 200, (index + 1) * 200))));
    const grantError = grantPages.find((page) => page.error)?.error;
    if (grantError) throw grantError;
    const grants = grantPages.flatMap((page) => page.data ?? []);
    const remainingByCode = new Map(grants.map((grant: any) => [grant.code_id, Number(grant.remaining)]));
    const rows = codes.map((row: any) => safeCodeRow({ ...row, remaining: remainingByCode.get(row.id) }));
    return NextResponse.json({ codes: rows, apiSlots: apiKeySlots() });
  } catch (error: any) {
    return jsonError(error?.message?.includes("redeem_codes")
      ? "Redeem-code tables are not installed. Apply supabase/redeem-codes.sql in the Supabase SQL editor."
      : error?.message ?? "Could not load redeem codes.", 503);
  }
}

export async function POST(request: Request) {
  const { user, allowed } = await isOwner();
  if (!allowed || !user) return jsonError("Owner access required.", 403);
  let input: any;
  try { input = await request.json(); } catch { return jsonError("Invalid JSON body.", 400); }

  const apiSlot = typeof input.apiSlot === "string" ? input.apiSlot.toLowerCase() : "";
  const gateway: RedeemGateway = input.gateway;
  const unit: RedeemUnit = input.unit;
  const amount = Number(input.amount);
  const quantity = input.quantity === undefined ? 1 : Number(input.quantity);
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 120) : "";
  const slot = apiKeySlots().find((item) => item.name === apiSlot);
  if (!slot) return jsonError("Select a configured Vercel API key slot (api1, api2, ...).", 400);
  if (gateway !== "cheapdev" && gateway !== "a2e") return jsonError("Select a supported API gateway.", 400);
  if ((gateway === "cheapdev" && unit !== "usd") || (gateway === "a2e" && unit !== "credits")) {
    return jsonError("Cheap.dev codes use USD budgets; A2E.ai codes use published-credit budgets.", 400);
  }
  if (!isValidRedeemBudget(amount)) return jsonError("Budget must be a whole number from 1 to 99,999.", 400);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) return jsonError("Quantity must be a whole number from 1 to 100.", 400);

  try {
    const issued: string[] = [];
    const batchHints = new Set<string>();
    while (issued.length < quantity) {
      const code = createRedeemCode();
      const hint = code.slice(-4);
      if (batchHints.has(hint)) continue;
      batchHints.add(hint);
      issued.push(code);
    }
    const db = serviceDb();
    const { data, error } = await db.from("redeem_codes").insert(issued.map((code) => ({
      code_hash: hashRedeemCode(code),
      code_hint: code.slice(-4),
      code_ciphertext: encryptRedeemCode(code),
      api_slot: apiSlot,
      gateway,
      unit,
      budget: amount,
      note,
      issued_by: user.id,
    }))).select("id,code_hint,code_ciphertext,api_slot,gateway,unit,budget,note,created_at");
    if (error) throw error;
    const rows = (data ?? []).map((row: any) => safeCodeRow({ ...row, remaining: Number(row.budget) }));
    const rowByHint = new Map(rows.map((row: any) => [row.codeHint, row]));
    const codes = issued.map((code) => ({ code, row: rowByHint.get(code.slice(-4)) }));
    if (codes.some((item) => !item.row)) throw new Error("Could not match every issued code to its saved record.");
    return NextResponse.json({ code: issued[0], row: codes[0].row, codes, rows }, { status: 201 });
  } catch (error: any) {
    return jsonError(error?.message?.includes("redeem_codes")
      ? "Redeem-code tables are not installed. Apply supabase/redeem-codes.sql in the Supabase SQL editor."
      : error?.message ?? "Could not issue code.", 503);
  }
}

export async function PATCH(request: Request) {
  const { allowed } = await isOwner();
  if (!allowed) return jsonError("Owner access required.", 403);
  let input: any;
  try { input = await request.json(); } catch { return jsonError("Invalid JSON body.", 400); }
  if (typeof input.id !== "string") return jsonError("A code ID is required.", 400);
  try {
    const { data, error } = await serviceDb().rpc("revoke_redeem_code", { p_code_id: input.id });
    if (error) throw error;
    if (!data) return jsonError("Code not found or already revoked.", 404);
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return jsonError(error?.message ?? "Could not revoke code.", 503);
  }
}
