import { eq } from "drizzle-orm";
import { db } from "../../infrastructure/db/client";
import { deliverables } from "../../infrastructure/db/schema";
import { storageService } from "../storage/service";
import { CreateDeliverableInput, CreateDeliverableSchema, DeliverableRecord } from "./types";

export class DeliverableService {
  /**
   * Uploads asset buffer to storage and immutably records deliverable metadata.
   */
  async createDeliverable(
    rawInput: CreateDeliverableInput,
    fileBuffer: Buffer
  ): Promise<DeliverableRecord> {
    const input = CreateDeliverableSchema.parse(rawInput);

    const safeTitle = input.title
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "-")
      .replace(/-+/g, "-");
    const storageKey = `orders/${input.orderId}/deliverables/${Date.now()}-${safeTitle}.pdf`;

    await storageService.uploadFile({
      key: storageKey,
      buffer: fileBuffer,
      contentType: input.contentType,
    });

    const [record] = await db
      .insert(deliverables)
      .values({
        orderId: input.orderId,
        userId: input.userId,
        title: input.title,
        storagePath: storageKey,
        contentType: input.contentType,
        fileSize: fileBuffer.length,
        metadata: input.metadata,
      })
      .returning();

    if (!record) {
      throw new Error("Failed to create deliverable record in database");
    }

    return record as DeliverableRecord;
  }

  async getDeliverable(id: string): Promise<DeliverableRecord | null> {
    const [record] = await db.select().from(deliverables).where(eq(deliverables.id, id)).limit(1);
    return (record as DeliverableRecord) ?? null;
  }

  async listDeliverablesByOrder(orderId: string): Promise<DeliverableRecord[]> {
    const rows = await db.select().from(deliverables).where(eq(deliverables.orderId, orderId));
    return rows as DeliverableRecord[];
  }

  async listDeliverablesByUser(userId: string): Promise<DeliverableRecord[]> {
    const rows = await db.select().from(deliverables).where(eq(deliverables.userId, userId));
    return rows as DeliverableRecord[];
  }

  /**
   * Generates a secure, time-limited presigned URL for downloading the deliverable.
   */
  async getDownloadUrl(deliverableId: string, expiresInSeconds = 3600): Promise<string> {
    const record = await this.getDeliverable(deliverableId);
    if (!record) {
      throw new Error(`Deliverable '${deliverableId}' not found`);
    }

    return storageService.getSignedDownloadUrl(record.storagePath, expiresInSeconds);
  }
}

export const deliverableService = new DeliverableService();
