import { describe, expect, it } from "vitest";
import { RETENTION_POLICY, retentionMode } from "@/modules/privacy/retention";

describe("Unit: retention policy", () => {
  it("defaults to dry-run and requires an explicit enforce value", () => {
    expect(retentionMode({})).toBe("dry_run");
    expect(retentionMode({ RETENTION_MODE: "dry-run" })).toBe("dry_run");
    expect(retentionMode({ RETENTION_MODE: "enforce" })).toBe("enforce");
  });

  it("pins the documented periods", () => {
    expect(RETENTION_POLICY.sessions).toBe(30);
    expect(RETENTION_POLICY.jobs).toBe(90);
    expect(RETENTION_POLICY.audit).toBe(730);
    expect(RETENTION_POLICY.orders).toBe(1825);
    expect(RETENTION_POLICY.bookings).toBe(730);
    expect(RETENTION_POLICY.deliverables).toBe(730);
    expect(RETENTION_POLICY.contactMessages).toBe(730);
    expect(RETENTION_POLICY.privacyRequests).toBe(1825);
  });
});
