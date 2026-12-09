"use server";

import { cookies } from "next/headers";
import { getCurrentUser } from "@/modules/auth/service";
import { createAuthorizedDownloadUrl } from "@/modules/deliverables/download";
import { ORDER_PROOF_COOKIE } from "@/modules/orders/order-proof";

export interface DownloadUrlResult {
  success: boolean;
  downloadUrl?: string;
  error?: string;
}

export async function getDeliverableDownloadUrlAction(
  deliverableId: string,
): Promise<DownloadUrlResult> {
  try {
    const user = await getCurrentUser();
    // The order page accepts this proof for guest orders whether or not the
    // caller is signed in; the action must not silently drop it and offer a
    // button that then fails. The policy still refuses to override an
    // account-owned order.
    const proof = (await cookies()).get(ORDER_PROOF_COOKIE)?.value ?? null;
    const downloadUrl = await createAuthorizedDownloadUrl(deliverableId, user, proof);
    if (!downloadUrl) return { success: false, error: "Deliverable not found" };
    return { success: true, downloadUrl };
  } catch {
    // Do not return database, object-store, or signing error details to callers.
    return { success: false, error: "Download unavailable" };
  }
}
