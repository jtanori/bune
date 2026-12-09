import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { safeJobFailure, TerminalJobError } from "@/modules/jobs/types";

const mocks = vi.hoisted(() => ({
  processWebhook: vi.fn(),
  sweep: vi.fn(),
  reminders: vi.fn(),
  drain: vi.fn(),
}));
vi.mock("@/modules/payments/service", () => ({
  paymentService: { processWebhook: mocks.processWebhook },
}));
vi.mock("@/modules/booking/jobs", () => ({
  processExpiredPendingBookings: mocks.sweep,
  processUpcomingBookingReminders: mocks.reminders,
}));
vi.mock("@/modules/jobs/worker", () => ({
  defaultWorker: { drainQueue: mocks.drain, drainAllQueues: mocks.drain },
}));
vi.mock("@/modules/jobs/register-handlers", () => ({}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.resetModules();
});

describe("unexpected error boundaries", () => {
  it.each(["stripe", "conekta"] as const)(
    "does not disclose %s webhook failures and distinguishes validation",
    async (provider) => {
      const { WebhookValidationError } = await import("@/modules/payments/types");
      const { POST } =
        provider === "stripe"
          ? await import("@/app/api/webhooks/stripe/route")
          : await import("@/app/api/webhooks/conekta/route");
      const request = () =>
        new NextRequest(`https://example.test/api/webhooks/${provider}`, {
          method: "POST",
          headers: { "stripe-signature": "x", "x-conekta-signature": "x" },
          body: "{}",
        });
      mocks.processWebhook.mockRejectedValueOnce(
        new Error("database not found person@example.com"),
      );
      const response = await POST(request());
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "Webhook processing failed" });
      mocks.processWebhook.mockRejectedValueOnce(new WebhookValidationError());
      const invalid = await POST(request());
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({ error: "Invalid webhook" });
    },
  );
  it("does not disclose a worker exception", async () => {
    vi.stubEnv("CRON_SECRET", "test-secret");
    try {
      const { GET } = await import("@/app/api/jobs/process/route");
      mocks.sweep.mockRejectedValue(new Error("SQL person@example.com"));
      const response = await GET(
        new NextRequest("https://example.test/api/jobs/process", {
          headers: { authorization: "Bearer test-secret" },
        }),
      );
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ status: "error", error: "Worker failed" });
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("persists only fixed job failure codes, not exception contents", () => {
    expect(safeJobFailure(new Error("SQL person@example.com"))).toBe("Job failed");
    expect(safeJobFailure({ message: "person@example.com" })).toBe("Job failed");
    expect(safeJobFailure(new TerminalJobError("sensitive detail", "skipped_budget"))).toBe(
      "skipped_budget: generation refused",
    );
  });
});
