import { afterEach, describe, expect, it, vi } from "vitest";
import { BudgetSkipError, aiDeliverableHandler } from "../../src/modules/ai-deliverables/handler";
import { isTerminalJobError } from "../../src/modules/jobs/types";

const JOB = { id: "job-1", attempts: 1, maxAttempts: 3 };

function mockService(processGenerationJob: (...args: unknown[]) => Promise<unknown>) {
  return vi.doMock("../../src/modules/ai-deliverables/service", () => ({
    aiDeliverablesService: { processGenerationJob },
  }));
}

describe("Unit: deliverables worker handler (ISS-157)", () => {
  afterEach(() => {
    vi.doUnmock("../../src/modules/ai-deliverables/service");
    vi.resetModules();
  });

  it("forwards the job id so the in-flight job is excluded from the order budget", async () => {
    vi.resetModules();
    const processGenerationJob = vi.fn().mockResolvedValue({
      deliverableId: "d-1",
      storagePath: "deliverables/ORD-1/file.pdf",
      skipped: false,
    });
    mockService(processGenerationJob);

    const { aiDeliverableHandler: handler } =
      await import("../../src/modules/ai-deliverables/handler");
    const result = await handler({ orderId: "o-1" }, JOB);

    expect(processGenerationJob).toHaveBeenCalledWith({ orderId: "o-1" }, { jobId: "job-1" });
    expect(result).toEqual({
      deliverableId: "d-1",
      storagePath: "deliverables/ORD-1/file.pdf",
      skipped: false,
    });
  });

  it("turns a skipped_budget refusal into a terminal error the worker will not retry", async () => {
    vi.resetModules();
    mockService(
      vi
        .fn()
        .mockRejectedValue(
          new Error("skipped_budget: daily_budget (used 1 + requested 2 > limit 2)"),
        ),
    );

    const { aiDeliverableHandler: handler, BudgetSkipError: SkipError } =
      await import("../../src/modules/ai-deliverables/handler");

    const error = await handler({ orderId: "o-1" }, JOB).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(SkipError);
    // The generic jobs marker must recognise it without importing the feature module.
    expect(isTerminalJobError(error)).toBe(true);
    expect((error as Error).message).toContain("skipped_budget");
  });

  it("leaves ordinary provider failures retryable", async () => {
    vi.resetModules();
    mockService(vi.fn().mockRejectedValue(new Error("S3 upload timed out")));

    const { aiDeliverableHandler: handler, BudgetSkipError: SkipError } =
      await import("../../src/modules/ai-deliverables/handler");

    const error = await handler({ orderId: "o-1" }, JOB).catch((err: unknown) => err);
    expect(error).not.toBeInstanceOf(SkipError);
    expect(isTerminalJobError(error)).toBe(false);
  });

  it("exports the static binding used by the worker", () => {
    expect(typeof aiDeliverableHandler).toBe("function");
  });
});
