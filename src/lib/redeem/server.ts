import "server-only";
import { createClient as createSupabaseClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { randomBytes, createHash, createCipheriv, createDecipheriv } from "node:crypto";
import { createClient as createSessionClient } from "../supabase/server";
import { supabaseSecretKey, supabaseUrl } from "../supabase/env";

export type RedeemGateway = "cheapdev" | "a2e";
export type RedeemUnit = "usd" | "credits";

export const gatewayBaseUrl = (gateway: RedeemGateway) => gateway === "a2e" ? "https://api.a2e.ai" : "https://cheap.dev";

export function apiKeySlots() {
  const names = [...new Set(Object.keys(process.env)
    .filter((name) => /^api\d+$/i.test(name) && !!process.env[name]?.trim())
    .map((name) => name.toLowerCase()))];
  return names
    .sort((a, b) => Number(a.match(/\d+/)?.[0] ?? 0) - Number(b.match(/\d+/)?.[0] ?? 0))
    .map((name) => ({ name, configured: true }));
}

export function pooledApiKey(slot: string): string | null {
  if (!/^api\d+$/i.test(slot)) return null;
  const actualName = Object.keys(process.env).find((name) => name.toLowerCase() === slot.toLowerCase());
  return actualName ? process.env[actualName]?.trim() || null : null;
}

export function ownerEmailAllowed(email?: string | null) {
  const configured = (process.env.OWNER_DASHBOARD_EMAILS ?? "")
    .split(/[\s,;]+/)
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return !!email && configured.includes(email.trim().toLowerCase());
}

export async function signedInUser(): Promise<User | null> {
  try {
    const client = await createSessionClient();
    const { data } = await client.auth.getUser();
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function isOwner() {
  const user = await signedInUser();
  return { user, allowed: ownerEmailAllowed(user?.email) };
}

export function serviceDb(): SupabaseClient {
  const url = supabaseUrl();
  const key = supabaseSecretKey();
  if (!url || !key) throw new Error("Server database access is not configured. Set SUPABASE_URL and SUPABASE_SECRET_KEY (or the legacy service-role key). ");
  return createSupabaseClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export function createRedeemCode() {
  const bytes = randomBytes(16);
  const chars = Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
  return `FLOW-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}-${chars.slice(12, 16)}`;
}

export function normalizeRedeemCode(code: unknown) {
  if (typeof code !== "string") return "";
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function redeemCodeEncryptionKey() {
  const secret = supabaseSecretKey();
  if (!secret) throw new Error("Supabase server secret is required to encrypt redeem codes.");
  return createHash("sha256").update(`a2eflow-redeem-code-encryption:${secret}`).digest();
}

export function encryptRedeemCode(code: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", redeemCodeEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export function decryptRedeemCode(value: string) {
  try {
    const packed = Buffer.from(value, "base64");
    if (packed.length < 29) return "";
    const iv = packed.subarray(0, 12);
    const tag = packed.subarray(12, 28);
    const encrypted = packed.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", redeemCodeEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

export function hashRedeemCode(code: string) {
  return createHash("sha256").update(normalizeRedeemCode(code)).digest("hex");
}

export function isValidRedeemBudget(amount: number) {
  return Number.isSafeInteger(amount) && amount >= 1 && amount <= 99_999;
}

export function safeCodeRow(row: any) {
  return {
    id: row.id,
    codeHint: row.code_hint ?? "",
    fullCode: row.code_ciphertext ? decryptRedeemCode(row.code_ciphertext) : "",
    apiSlot: row.api_slot,
    gateway: row.gateway,
    unit: row.unit,
    budget: Number(row.budget),
    remaining: row.remaining == null ? null : Number(row.remaining),
    note: row.note ?? "",
    status: row.revoked_at ? "revoked" : row.redeemed_at ? "redeemed" : "unused",
    redeemedAt: row.redeemed_at,
    createdAt: row.created_at,
    redeemedBy: row.redeemed_by_email ?? null,
  };
}
