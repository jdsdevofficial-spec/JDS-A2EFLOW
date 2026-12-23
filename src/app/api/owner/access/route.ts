import { NextResponse } from "next/server";
import { isOwner } from "@/lib/redeem/server";

export const dynamic = "force-dynamic";
export async function GET() {
  const { allowed } = await isOwner();
  return NextResponse.json({ allowed }, { headers: { "cache-control": "private, no-store" } });
}
