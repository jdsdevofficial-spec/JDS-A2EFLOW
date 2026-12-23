import { beforeEach, describe, expect, it } from "vitest";
import { webcrypto } from "node:crypto";
import { clearKeyProfiles, credentialForProfile, deleteKeyProfile, exportKeyProfilesJson, importKeyProfilesJson, listKeyProfiles, listSelectableKeyProfiles, notifyKeyProfilesChanged, replaceKeyProfiles, saveKeyProfile } from "../src/lib/keyProfiles";
import { decryptKeyVault, encryptKeyVault } from "../src/lib/keyVaultCrypto";

const local = new Map<string, string>();
const session = new Map<string, string>();
const storage = (map: Map<string, string>) => ({
  getItem: (key: string) => map.get(key) ?? null,
  setItem: (key: string, value: string) => { map.set(key, String(value)); },
  removeItem: (key: string) => { map.delete(key); },
  clear: () => map.clear(),
});

beforeEach(() => {
  local.clear(); session.clear();
  Object.assign(globalThis.window as any, { localStorage: storage(local), sessionStorage: storage(session) });
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
  clearKeyProfiles();
});

describe("named API key profiles", () => {
  it("stores multiple labeled credentials and returns only the selected profile's key", () => {
    const cheap = saveKeyProfile({ name: "Production", baseUrl: "https://cheap.dev", apiKey: "sk_prod", usdPerCredit: 0.012 });
    const a2e = saveKeyProfile({ name: "A2E backup", baseUrl: "https://api.a2e.ai", apiKey: "sk_a2e", storage: "session" });
    expect(listKeyProfiles()).toHaveLength(2);
    expect(credentialForProfile(cheap.id)).toEqual({ apiKey: "sk_prod", baseUrl: "https://cheap.dev" });
    expect(listKeyProfiles().find((profile) => profile.id === cheap.id)?.usdPerCredit).toBe(0.012);
    expect(credentialForProfile(a2e.id)).toEqual({ apiKey: "sk_a2e", baseUrl: "https://api.a2e.ai" });
    expect(credentialForProfile("missing")).toBeNull();
    expect(JSON.parse(local.get("a2e-flow:key-profiles-v1")!).map((item: any) => item.apiKey)).toEqual(["sk_prod"]);
    expect(JSON.parse(session.get("a2e-flow:key-profiles-session-v1")!).map((item: any) => item.apiKey)).toEqual(["sk_a2e"]);
  });

  it("offers origin-scoped Cheap.dev and A2E tokens saved in API settings as selectable profiles", () => {
    local.set("a2e-flow:api-keys-v1", JSON.stringify({ "https://cheap.dev": "cheap_saved_key" }));
    session.set("a2e-flow:api-keys-session-v1", JSON.stringify({ "https://api.a2e.ai": "a2e_session_key" }));
    notifyKeyProfilesChanged();

    const choices = listSelectableKeyProfiles();
    expect(choices.map(({ name, baseUrl, storage }) => ({ name, baseUrl, storage }))).toEqual([
      { name: "Saved Cheap.dev token", baseUrl: "https://cheap.dev", storage: "device" },
      { name: "Saved A2E.ai token", baseUrl: "https://api.a2e.ai", storage: "session" },
    ]);
    expect(credentialForProfile("saved-api-origin:https://cheap.dev")).toEqual({ apiKey: "cheap_saved_key", baseUrl: "https://cheap.dev" });
    expect(credentialForProfile("saved-api-origin:https://api.a2e.ai")).toEqual({ apiKey: "a2e_session_key", baseUrl: "https://api.a2e.ai" });
  });

  it("refreshes selectable saved tokens after the API settings credential changes", () => {
    local.set("a2e-flow:api-keys-v1", JSON.stringify({ "https://cheap.dev": "old_key" }));
    notifyKeyProfilesChanged();
    expect(credentialForProfile("saved-api-origin:https://cheap.dev")?.apiKey).toBe("old_key");

    local.set("a2e-flow:api-keys-v1", JSON.stringify({ "https://cheap.dev": "new_key" }));
    notifyKeyProfilesChanged();
    expect(credentialForProfile("saved-api-origin:https://cheap.dev")?.apiKey).toBe("new_key");
  });

  it("exports persistent profiles as plaintext JSON and omits session-only profiles", () => {
    saveKeyProfile({ id: "device-profile", name: "Device", baseUrl: "https://api.a2e.ai", apiKey: "sk_device", usdPerCredit: 0.02 });
    saveKeyProfile({ id: "session-profile", name: "Temporary", baseUrl: "https://cheap.dev", apiKey: "sk_temporary", storage: "session" });
    const backup = exportKeyProfilesJson();
    expect(backup).toContain("sk_device");
    expect(backup).not.toContain("sk_temporary");
    expect(JSON.parse(backup).profiles[0]).toMatchObject({ id: "device-profile", usdPerCredit: 0.02 });
  });

  it("imports profiles into device storage, updating matching IDs while preserving other and session profiles", () => {
    saveKeyProfile({ id: "existing", name: "Old", baseUrl: "https://api.a2e.ai", apiKey: "sk_old" });
    saveKeyProfile({ id: "temporary", name: "Temporary", baseUrl: "https://cheap.dev", apiKey: "sk_temp", storage: "session" });
    const payload = JSON.stringify({ format: "a2e-flow-api-key-profiles", version: 1, profiles: [
      { id: "existing", name: "Updated", baseUrl: "https://api.a2e.ai", apiKey: "sk_updated" },
      { id: "added", name: "Added", baseUrl: "https://cheap.dev", apiKey: "sk_added" },
    ] });
    expect(importKeyProfilesJson(payload)).toBe(2);
    expect(listKeyProfiles().find((profile) => profile.id === "existing")).toMatchObject({ name: "Updated", apiKey: "sk_updated", storage: "device" });
    expect(listKeyProfiles().find((profile) => profile.id === "added")).toMatchObject({ storage: "device" });
    expect(listKeyProfiles().find((profile) => profile.id === "temporary")).toMatchObject({ storage: "session" });
  });

  it("rejects unsupported JSON backup formats", () => {
    expect(() => importKeyProfilesJson("{\"profiles\": []}")).toThrow(/not a supported/i);
    expect(() => importKeyProfilesJson("not json")).toThrow(/valid JSON/i);
  });

  it("rejects a non-positive or non-finite credit conversion rate", () => {
    expect(() => saveKeyProfile({ name: "Bad rate", baseUrl: "https://api.a2e.ai", apiKey: "sk_a2e", usdPerCredit: 0 })).toThrow(/positive finite/i);
    expect(() => saveKeyProfile({ name: "Bad rate", baseUrl: "https://api.a2e.ai", apiKey: "sk_a2e", usdPerCredit: Number.POSITIVE_INFINITY })).toThrow(/positive finite/i);
  });

  it("updates or removes a profile without changing the others", () => {
    const first = saveKeyProfile({ name: "Old", baseUrl: "https://cheap.dev", apiKey: "sk_old" });
    saveKeyProfile({ id: first.id, name: "Updated", baseUrl: "https://cheap.dev", apiKey: "sk_new" });
    saveKeyProfile({ name: "Other", baseUrl: "https://api.a2e.ai", apiKey: "sk_other" });
    expect(listKeyProfiles().find((profile) => profile.id === first.id)?.apiKey).toBe("sk_new");
    expect(deleteKeyProfile(first.id)).toBe(true);
    expect(listKeyProfiles().map((profile) => profile.name)).toEqual(["Other"]);
  });

  it("restores encrypted profiles to persistent device storage", () => {
    replaceKeyProfiles([{ id: "restored", name: "Restored", baseUrl: "https://cheap.dev", apiKey: "sk_restore" }]);
    expect(listKeyProfiles()[0]).toMatchObject({ id: "restored", storage: "device" });
  });
});

describe("encrypted account backup", () => {
  it("encrypts profile keys and restores them only with the vault passphrase", async () => {
    const profiles = [saveKeyProfile({ name: "Primary", baseUrl: "https://cheap.dev", apiKey: "sk_secret_value", usdPerCredit: 0.01 })];
    const envelope = await encryptKeyVault(profiles, "correct horse battery staple");
    expect(JSON.stringify(envelope)).not.toContain("sk_secret_value");
    await expect(decryptKeyVault(envelope, "incorrect passphrase")).rejects.toThrow(/could not unlock/i);
    const restored = await decryptKeyVault(envelope, "correct horse battery staple");
    expect(restored).toEqual([{ id: profiles[0].id, name: "Primary", baseUrl: "https://cheap.dev", apiKey: "sk_secret_value", usdPerCredit: 0.01 }]);
  });

  it("requires a strong enough passphrase before writing a backup", async () => {
    await expect(encryptKeyVault([], "short")).rejects.toThrow(/at least 12/i);
  });
});
