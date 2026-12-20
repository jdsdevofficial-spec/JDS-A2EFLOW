import type { ApiKeyProfile } from "./keyProfiles";

export interface EncryptedKeyVault {
  version: 1;
  kdf: "PBKDF2-SHA-256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

const ITERATIONS = 310_000;
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
const asArrayBuffer = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;

async function deriveKey(passphrase: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: asArrayBuffer(salt), iterations: ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptKeyVault(profiles: ApiKeyProfile[], passphrase: string): Promise<EncryptedKeyVault> {
  if (passphrase.length < 12) throw new Error("Use a vault passphrase with at least 12 characters.");
  if (typeof crypto === "undefined" || !crypto.subtle) throw new Error("This browser does not support encrypted key-vault sync.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const payload = profiles.map(({ id, name, baseUrl, apiKey, usdPerCredit }) => ({ id, name, baseUrl, apiKey, usdPerCredit }));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv: asArrayBuffer(iv) }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return { version: 1, kdf: "PBKDF2-SHA-256", iterations: ITERATIONS, salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(encrypted)) };
}

export async function decryptKeyVault(envelope: EncryptedKeyVault, passphrase: string): Promise<Omit<ApiKeyProfile, "storage">[]> {
  if (envelope.version !== 1 || envelope.kdf !== "PBKDF2-SHA-256" || envelope.iterations !== ITERATIONS) throw new Error("Unsupported encrypted key-vault format.");
  try {
    const key = await deriveKey(passphrase, fromBase64(envelope.salt));
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: asArrayBuffer(fromBase64(envelope.iv)) }, key, asArrayBuffer(fromBase64(envelope.ciphertext)));
    const value = JSON.parse(new TextDecoder().decode(plain));
    if (!Array.isArray(value) || !value.every((item) => item && typeof item.id === "string" && typeof item.name === "string" && typeof item.baseUrl === "string" && typeof item.apiKey === "string")) throw new Error("The decrypted vault data is malformed.");
    return value;
  } catch {
    throw new Error("Could not unlock the encrypted key vault. Check the passphrase; the key data was not changed.");
  }
}
