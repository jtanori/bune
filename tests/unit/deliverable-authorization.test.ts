import { describe, expect, it } from "vitest";
import { canDownloadDeliverable } from "@/modules/deliverables/authorization";
import { issueOrderProof } from "@/modules/orders/order-proof";

const orderId = "11111111-1111-4111-8111-111111111111";
const otherOrderId = "22222222-2222-4222-8222-222222222222";
const owner = { id: "owner-a", role: "customer" };
const other = { id: "owner-b", role: "customer" };
const staff = { id: "admin", role: "admin" };
const collaborator = { id: "collab", role: "collaborator" };
const owned = { orderId, orderUserId: owner.id, deliverableUserId: owner.id };
const guest = { orderId, orderUserId: null, deliverableUserId: null };

describe("deliverable download policy", () => {
  it("allows an owner or staff, and denies another user and an unrelated collaborator", () => {
    expect(canDownloadDeliverable(owned, owner)).toBe(true);
    expect(canDownloadDeliverable(owned, staff)).toBe(true);
    expect(canDownloadDeliverable(owned, { id: "owner", role: "owner" })).toBe(true);
    expect(canDownloadDeliverable(owned, other)).toBe(false);
    expect(canDownloadDeliverable(owned, collaborator)).toBe(false);
  });

  it("supports legacy null-user deliverables only via the order owner", () => {
    const legacy = { ...owned, deliverableUserId: null };
    expect(canDownloadDeliverable(legacy, owner)).toBe(true);
    expect(canDownloadDeliverable(legacy, other)).toBe(false);
    expect(canDownloadDeliverable(legacy, null, issueOrderProof(orderId))).toBe(false);
  });

  it("denies inconsistent user/order ownership even for staff", () => {
    const mismatch = { ...owned, deliverableUserId: other.id };
    expect(canDownloadDeliverable(mismatch, owner)).toBe(false);
    expect(canDownloadDeliverable(mismatch, staff)).toBe(false);
    expect(canDownloadDeliverable({ ...guest, deliverableUserId: owner.id }, staff)).toBe(false);
  });

  it("allows a valid proof for the guest order, including after sign-in", () => {
    const proof = issueOrderProof(orderId);
    expect(canDownloadDeliverable(guest, null, proof)).toBe(true);
    // The order page accepts the proof for a signed-in caller too, so the
    // signing action must agree. It only ever authorizes the guest order.
    expect(canDownloadDeliverable(guest, other, proof)).toBe(true);
    expect(canDownloadDeliverable(owned, other, proof)).toBe(false);
    expect(canDownloadDeliverable(guest, null, issueOrderProof(otherOrderId))).toBe(false);
    expect(canDownloadDeliverable(guest, null, "invalid")).toBe(false);
    expect(canDownloadDeliverable(guest, null, null)).toBe(false);
    expect(
      canDownloadDeliverable(guest, null, issueOrderProof(orderId, Date.now() - 200 * 86400_000)),
    ).toBe(false);
  });
});
