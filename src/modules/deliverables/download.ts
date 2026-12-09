import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/infrastructure/db/client";
import { deliverables, orders } from "@/infrastructure/db/schema";
import { isSkippedDeliverable } from "@/modules/ai-deliverables/cost-controls";
import { storageService } from "@/modules/storage/service";
import { canDownloadDeliverable, type DownloadActor } from "./authorization";

export const DOWNLOAD_TTL_SECONDS = 3600;

/** Resolve and authorize one snapshot, then sign its path without re-querying. */
export async function createAuthorizedDownloadUrl(
  deliverableId: string,
  actor: DownloadActor | null,
  proofCookie?: string | null,
): Promise<string | null> {
  if (!z.string().uuid().safeParse(deliverableId).success) return null;

  const [record] = await db
    .select({
      orderId: orders.id,
      orderUserId: orders.userId,
      deliverableUserId: deliverables.userId,
      storagePath: deliverables.storagePath,
      metadata: deliverables.metadata,
    })
    .from(deliverables)
    .innerJoin(orders, eq(deliverables.orderId, orders.id))
    .where(eq(deliverables.id, deliverableId))
    .limit(1);

  if (!record || isSkippedDeliverable(record.metadata)) return null;
  if (!canDownloadDeliverable(record, actor, proofCookie)) return null;
  return storageService.getSignedDownloadUrl(record.storagePath, DOWNLOAD_TTL_SECONDS);
}
