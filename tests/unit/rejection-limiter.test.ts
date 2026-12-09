import { afterEach, describe, expect, it, vi } from "vitest";
import { createRejectionLimiter } from "@/modules/auth/rejection-limiter";

afterEach(() => vi.useRealTimers());

describe("session rejection local backpressure", () => {
  it("bounds concurrent work and independently throttles each reason", async () => {
    vi.useFakeTimers();
    const limit = createRejectionLimiter();
    let release!: (value: boolean) => void;
    const work = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          release = resolve;
        }),
    );
    const first = limit("unknown", work);
    await Promise.resolve();
    await Promise.all(Array.from({ length: 100 }, () => limit("unknown", work)));
    expect(work).toHaveBeenCalledTimes(1);
    const other = vi.fn().mockResolvedValue(true);
    await limit("revoked_or_rotated", other);
    expect(other).toHaveBeenCalledTimes(1);
    release(true);
    await first;
    await limit("unknown", work);
    expect(work).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_001);
    const next = vi.fn().mockResolvedValue(true);
    await limit("unknown", next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it("returns promptly on slow work without launching more until it finishes", async () => {
    vi.useFakeTimers();
    const limit = createRejectionLimiter();
    let release!: (value: boolean) => void;
    const work = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          release = resolve;
        }),
    );
    const first = limit("unknown", work);
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(250);
    await first;
    await limit("unknown", work);
    expect(work).toHaveBeenCalledTimes(1);
    release(false);
    await vi.advanceTimersByTimeAsync(5_001);
    const retry = vi.fn().mockResolvedValue(true);
    await limit("unknown", retry);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("backs off after failure and then permits retry", async () => {
    vi.useFakeTimers();
    const limit = createRejectionLimiter();
    const fail = vi.fn().mockRejectedValue(new Error("offline"));
    await limit("unknown", fail);
    await limit("unknown", fail);
    expect(fail).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5_001);
    const retry = vi.fn().mockResolvedValue(true);
    await limit("unknown", retry);
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
