import { isStaff } from "@/modules/auth/permissions";
import { hasValidStoredProof } from "@/modules/orders/order-proof";

export interface DownloadActor {
  id: string;
  role: string;
}

export interface DownloadOwnership {
  orderId: string;
  orderUserId: string | null;
  deliverableUserId: string | null;
}

/**
 * Authorize against the associated order, not possession of a deliverable ID.
 * Inconsistent ownership is denied even for staff; an operator must repair it.
 * A valid guest proof authorizes an order with no account owner, including when
 * the caller is signed in, so the order page and the signing action agree. It
 * never overrides an account-owned order, even for a signed-in non-owner.
 */
export function canDownloadDeliverable(
  ownership: DownloadOwnership,
  actor: DownloadActor | null,
  proofCookie?: string | null,
): boolean {
  const { orderId, orderUserId, deliverableUserId } = ownership;
  if (deliverableUserId !== null && deliverableUserId !== orderUserId) return false;
  if (actor && isStaff(actor.role)) return true;
  if (orderUserId === null && hasValidStoredProof(proofCookie, orderId)) return true;
  if (actor) return orderUserId !== null && orderUserId === actor.id;
  return false;
}
