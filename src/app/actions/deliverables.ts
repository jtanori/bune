"use server";

import { db } from "@/infrastructure/db/client";
import { deliverables, orders } from "@/infrastructure/db/schema";
import { eq, and } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { isStaff } from "@/modules/auth/permissions";
import { StorageService } from "@/modules/storage/service";

export interface DownloadUrlResult {
  success: boolean;
  downloadUrl?: string;
  error?: string;
}

export async function getDeliverableDownloadUrlAction(
  deliverableId: string
): Promise<DownloadUrlResult> {
  try {
    const user = await getCurrentUser();

    // Query deliverable
    const [deliverable] = await db
      .select()
      .from(deliverables)
      .where(eq(deliverables.id, deliverableId))
      .limit(1);

    if (!deliverable) {
      return { success: false, error: "Deliverable not found" };
    }

    // Verify ownership: must match userId or order owner
    if (user) {
      if (deliverable.userId && deliverable.userId !== user.id && !isStaff(user.role)) {
        return { success: false, error: "Unauthorized access to deliverable" };
      }
    } else {
      // For guest access, verify order existence
      const [order] = await db
        .select()
        .from(orders)
        .where(eq(orders.id, deliverable.orderId))
        .limit(1);

      if (!order) {
        return { success: false, error: "Order not found" };
      }
    }

    const storage = new StorageService();
    const downloadUrl = await storage.getSignedDownloadUrl(deliverable.storagePath, 3600);

    return {
      success: true,
      downloadUrl,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to generate download URL";
    return { success: false, error: message };
  }
}
