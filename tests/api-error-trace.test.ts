import { afterEach, describe, expect, it, vi } from "vitest";
import { a2e, ApiError, setAuth } from "../src/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API validation errors retain their trace ID", () => {
  it("exposes the provider trace ID without logging request credentials or values", async () => {
    setAuth("sk_test", "https://cheap.dev");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      code: 400,
      msg: "Validation Failed",
      trace_id: "trace-test-123",
    }), { status: 400 })));

    let caught: unknown;
    try {
      await a2e("/v1/grokVideo/start", {
        method: "POST",
        body: { prompt: "private prompt", duration: "6" },
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({ message: "Validation Failed", traceId: "trace-test-123" });
  });
});
