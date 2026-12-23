import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UPLOAD_MAX_BYTES, auth, uploadFile } from "../src/lib/api";
import { mediaUploadCredential } from "../src/lib/media";

/**
 * The image-set upload path: POST /v1/r2/upload-presigned-url, then PUT to R2.
 *
 * The gateway range-checks a declared byte count ("Uploads must be between 1 byte
 * and 30 MiB" / INVALID_RUNTIME_UPLOAD_SIZE). The presign body must therefore
 * carry `fileSize` — omitting it made the server see 0 bytes and refuse every
 * file, even valid ones, while URL pastes and history drags (no upload) worked.
 */
const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("media-node upload credentials", () => {
  afterEach(() => { auth.apiKey = ""; auth.baseUrl = "https://cheap.dev"; });

  it("always uses the workspace default token, even if legacy node data contains a profile ID", () => {
    auth.apiKey = "sk_global";
    auth.baseUrl = "https://cheap.dev";
    expect(mediaUploadCredential({ apiKeyProfileId: "profile-a2e" })).toEqual({
      apiKey: "sk_global",
      baseUrl: "https://cheap.dev",
    });
  });

  it("uses the workspace default credential when no legacy profile ID exists", () => {
    auth.apiKey = "sk_global";
    auth.baseUrl = "https://cheap.dev";
    expect(mediaUploadCredential({})).toEqual({ apiKey: "sk_global", baseUrl: "https://cheap.dev" });
  });

  it("returns null only when no workspace default token is configured", () => {
    auth.apiKey = "";
    expect(mediaUploadCredential({ apiKeyProfileId: "deleted-profile" })).toBeNull();
  });
});

describe("cheap.dev presigned upload", () => {
  beforeEach(() => {
    auth.apiKey = "sk_test_local";
    auth.baseUrl = "https://cheap.dev";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("declares the real fileSize and requests a schema-valid 600-second upload URL", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ uploadUrl: "https://r2.test/put-here", cdnUrl: "https://cdn.test/flow/x.png" }))
      .mockResolvedValueOnce(new Response("", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const file = new File([new Uint8Array([137, 80, 78, 71])], "shot.png", { type: "image/png" });
    const cdn = await uploadFile(file);
    expect(cdn).toBe("https://cdn.test/flow/x.png");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [presignUrl, presignInit] = fetchMock.mock.calls[0];
    expect(presignUrl).toBe("https://cheap.dev/api/v1/r2/upload-presigned-url");
    expect(presignInit.headers.Authorization).toBe("Bearer sk_test_local");
    const body = JSON.parse(presignInit.body);
    expect(body.fileSize).toBe(4);
    expect(body.contentType).toBe("image/png");
    expect(body.key).toMatch(/^flow\//);
    expect(body.expiresIn).toBe(600);

    const [putUrl, putInit] = fetchMock.mock.calls[1];
    expect(putUrl).toBe("https://r2.test/put-here");
    expect(putInit.method).toBe("PUT");
    expect(putInit.headers["Content-Type"]).toBe("image/png");
  });

  it("rejects empty and >30 MiB files before any network call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(uploadFile(new File([], "empty.png", { type: "image/png" }))).rejects.toThrow(/empty/i);

    const tooBig = new File([new Uint8Array(UPLOAD_MAX_BYTES + 1)], "huge.png", { type: "image/png" });
    await expect(uploadFile(tooBig)).rejects.toThrow(/30 MiB or smaller/);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces the gateway's INVALID_RUNTIME_UPLOAD_SIZE message verbatim", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(
      jsonResponse({ code: "INVALID_RUNTIME_UPLOAD_SIZE", msg: "Uploads must be between 1 byte and 30 MiB" }, 400),
    );
    vi.stubGlobal("fetch", fetchMock);

    const file = new File([new Uint8Array(8)], "x.png", { type: "image/png" });
    await expect(uploadFile(file)).rejects.toThrow(
      /Uploads must be between 1 byte and 30 MiB \(code INVALID_RUNTIME_UPLOAD_SIZE\)/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
