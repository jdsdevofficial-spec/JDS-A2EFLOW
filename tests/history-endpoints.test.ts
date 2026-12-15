import { describe, expect, it, vi } from "vitest";
import { familyBase, HISTORY_ENDPOINTS } from "../src/lib/history";
import { MODELS } from "../src/lib/registry";

/**
 * Which URL the history scan asks for.
 *
 * Two endpoint shapes exist and only one was handled: video families put the id straight after the
 * base, image families put a `detail` segment in between. Cutting the last segment off the second
 * shape produced `/v1/userGrokImage/detail`, so the scan requested `/detail/allRecords` — a URL that
 * does not exist — and every image family failed its scan. The files were on the account; the
 * scanner was asking the wrong address, and nothing tested it.
 *
 * Grok finished images were the reported symptom, which is why the real Grok path is pinned below.
 */
describe("the history endpoint a family is fetched from", () => {
  it("drops a `detail` segment, so image families are asked at the right address", () => {
    expect(familyBase((id) => `/v1/userGrokImage/detail/${id}`)).toBe("/v1/userGrokImage");
    expect(familyBase((id) => `/v1/userNanoBanana/detail/${id}`)).toBe("/v1/userNanoBanana");
    expect(familyBase((id) => `/v1/userGptImage/detail/${id}`)).toBe("/v1/userGptImage");
  });

  it("keeps the flat shape working", () => {
    expect(familyBase((id) => `/v1/klingVideo/${id}`)).toBe("/v1/klingVideo");
    expect(familyBase((id) => `/v1/userImage2Video/${id}`)).toBe("/v1/userImage2Video");
  });

  it("never leaves a `detail` tail on any model in the registry", () => {
    const bad = MODELS
      .filter((m) => typeof m.detail === "function")
      .map((m) => ({ id: m.id, base: familyBase(m.detail) }))
      .filter((x) => x.base && /\/detail$/.test(x.base));
    expect(bad).toEqual([]);
  });

  it("asks Grok at /v1/userGrokImage, the address its start endpoint lives under", () => {
    const grok = MODELS.find((m) => m.id === "grok-image")!;
    const start = grok.endpoint.replace(/\/start$/, "");
    expect(familyBase(grok.detail)).toBe(start);
  });
});

/**
 * The history verb, per family.
 *
 * `allRecords` was assumed to be universal and is not. A2E documents a different history operation
 * for each family — `list` for the image families, `records` for Face Swap, `allRecords` for the
 * video families — and trying only the first cost every image family its history. These pin the
 * documented verb to the front of each candidate list, and prove the scanner falls through to the
 * next one when a family rejects the first.
 */
describe("the history verb a family is asked for", () => {
  it("asks image families for `list`, which is what they document", () => {
    expect(HISTORY_ENDPOINTS("/v1/userGptImage")[0]).toBe("/v1/userGptImage/list");
    expect(HISTORY_ENDPOINTS("/v1/userNanoBanana")[0]).toBe("/v1/userNanoBanana/list");
    expect(HISTORY_ENDPOINTS("/v1/userFlux2")[0]).toBe("/v1/userFlux2/list");
    expect(HISTORY_ENDPOINTS("/v1/userGrokImage")[0]).toBe("/v1/userGrokImage/list");
  });

  it("asks an unknown family the generic verb first, with the others as fallbacks", () => {
    const c = HISTORY_ENDPOINTS("/v1/userUnknownTask");
    expect(c[0]).toBe("/v1/userUnknownTask/allRecords");
    expect(c).toContain("/v1/userUnknownTask/list");
    expect(c).toContain("/v1/userUnknownTask/records");
  });

  it("asks video families for `allRecords` first and keeps the others as fallbacks", () => {
    const c = HISTORY_ENDPOINTS("/v1/klingVideo");
    expect(c[0]).toBe("/v1/klingVideo/allRecords");
    expect(c).toContain("/v1/klingVideo/list");
    expect(c).toContain("/v1/klingVideo/records");
  });

  it("does not judge a family by its name: `/v1/userImage2Video` produces clips", () => {
    // A2E Video. The name contains "Image", so a name-only rule sent it to `list` — the verb for
    // families that produce stills — reintroducing the very bug that the fall-through was added to
    // fix, in reverse. The family's own output kind has to win over what it is called.
    const a2eVideo = MODELS.find((m) => m.id === "a2e-video")!;
    const base = familyBase(a2eVideo.detail)!;
    expect(base).toBe("/v1/userImage2Video");
    expect(HISTORY_ENDPOINTS(base, "video")[0]).toBe(`${base}/allRecords`);
  });

  it("still routes every image family to `list` when it is told the kind", () => {
    for (const m of MODELS.filter((x) => x.kind === "image" && x.out.length === 1 && x.out[0] === "image")) {
      const base = familyBase(m.detail)!;
      expect(HISTORY_ENDPOINTS(base, "image")[0], m.id).toBe(`${base}/list`);
    }
  });

  it("an ambiguous tool with no settled kind falls to the generic verb, not a name guess", () => {
    // An ambiguous tool returns an image or a video, so its own kind settles nothing, and with the
    // special-cased family gone there is no documented verb left to prefer — the scan starts at the
    // generic endpoint and keeps the others as fallbacks.
    expect(HISTORY_ENDPOINTS("/v1/userAmbiguousTool", null)[0]).toBe("/v1/userAmbiguousTool/allRecords");
  });

  it("falls back on the kind the other models of the same family agree on", () => {
    // The scan passes the kind it knows; for an ambiguous tool that is null, and the neighbours at
    // the same base are what decide. A2E Video's family also contains an image model, so the answer
    // there is "no single kind" — and the `video` in the name decides it instead of the `image`.
    const c = HISTORY_ENDPOINTS("/v1/userImage2Video", null);
    expect(c[0]).toBe("/v1/userImage2Video/allRecords");
  });
});

