import { describe, expect, it } from "vitest";
import {
  canTransitionPrivacyRequest,
  isActivePrivacyRequestStatus,
  PRIVACY_REQUEST_TRANSITIONS,
} from "@/modules/privacy/requests";

describe("Unit: ARCO request state machine", () => {
  it("allows the inbox flow and blocks skipped decisions", () => {
    expect(canTransitionPrivacyRequest("received", "in_review")).toBe(true);
    expect(canTransitionPrivacyRequest("in_review", "awaiting_subject")).toBe(true);
    expect(canTransitionPrivacyRequest("awaiting_subject", "resolved")).toBe(true);
    expect(canTransitionPrivacyRequest("received", "resolved")).toBe(false);
    expect(canTransitionPrivacyRequest("resolved", "in_review")).toBe(false);
  });

  it("has no outgoing edges from terminal states", () => {
    for (const terminal of ["resolved", "rejected", "cancelled"] as const) {
      expect(PRIVACY_REQUEST_TRANSITIONS[terminal]).toEqual([]);
    }
  });

  it("treats only received/in_review/awaiting_subject as active", () => {
    expect(isActivePrivacyRequestStatus("received")).toBe(true);
    expect(isActivePrivacyRequestStatus("in_review")).toBe(true);
    expect(isActivePrivacyRequestStatus("awaiting_subject")).toBe(true);
    expect(isActivePrivacyRequestStatus("resolved")).toBe(false);
    expect(isActivePrivacyRequestStatus("rejected")).toBe(false);
    expect(isActivePrivacyRequestStatus("cancelled")).toBe(false);
  });
});
