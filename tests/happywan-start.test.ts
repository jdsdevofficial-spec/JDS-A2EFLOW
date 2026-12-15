import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetHappyWanStartGate, submitHappyWan } from "../src/lib/happyWanStart";

beforeEach(() => {
  vi.useFakeTimers();
  _resetHappyWanStartGate();
});

afterEach(() => {
  _resetHappyWanStartGate();
  vi.useRealTimers();
});

describe("HappyWan submission gate", () => {
  it("serializes starts from independent run entry points and spaces them by 1.5 seconds", async () => {
    const started: number[] = [];
    const first = submitHappyWan(async () => { started.push(Date.now()); return "first"; });
    const second = submitHappyWan(async () => { started.push(Date.now()); return "second"; });

    await expect(first).resolves.toBe("first");
    expect(started).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_499);
    expect(started).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(second).resolves.toBe("second");
    expect(started[1] - started[0]).toBeGreaterThanOrEqual(1_500);
  });

  it("does not retry a burst-rejected POST and cools down queued HappyWan starts", async () => {
    const rejected = Object.assign(new Error("403 burst limit exceeded"), { status: 403 });
    const firstSubmit = vi.fn().mockRejectedValue(rejected);
    const secondSubmit = vi.fn().mockResolvedValue("accepted");
    const first = submitHappyWan(firstSubmit);
    const second = submitHappyWan(secondSubmit);

    await expect(first).rejects.toThrow(/was not automatically retried/i);
    expect(firstSubmit).toHaveBeenCalledTimes(1);
    expect(secondSubmit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(secondSubmit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(second).resolves.toBe("accepted");
    expect(firstSubmit).toHaveBeenCalledTimes(1);
    expect(secondSubmit).toHaveBeenCalledTimes(1);
  });

  it("honors a longer Retry-After supplied with a HappyWan burst rejection", async () => {
    const rejected = Object.assign(new Error("403 burst limit exceeded"), { status: 403, retryAfter: 45 });
    const first = submitHappyWan(async () => { throw rejected; });
    const secondSubmit = vi.fn().mockResolvedValue("accepted");
    const second = submitHappyWan(secondSubmit);
    await expect(first).rejects.toThrow(/paused for 45 seconds/i);
    await vi.advanceTimersByTimeAsync(44_999);
    expect(secondSubmit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(second).resolves.toBe("accepted");
  });

  it("does not apply the burst cooldown to unrelated errors", async () => {
    const first = submitHappyWan(async () => { throw Object.assign(new Error("bad request"), { status: 400 }); });
    const secondSubmit = vi.fn().mockResolvedValue("accepted");
    const second = submitHappyWan(secondSubmit);
    await expect(first).rejects.toThrow("bad request");
    await vi.advanceTimersByTimeAsync(1_500);
    await expect(second).resolves.toBe("accepted");
    expect(secondSubmit).toHaveBeenCalledTimes(1);
  });
});
