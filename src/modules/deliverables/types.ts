import { z } from "zod";

export const CreateDeliverableSchema = z.object({
  orderId: z.string().uuid(),
  userId: z.string().uuid().optional(),
  title: z.string().min(1).max(255),
  contentType: z.string().min(1).default("application/pdf"),
  metadata: z.record(z.string(), z.unknown()).default({}),
});

export type CreateDeliverableInput = z.infer<typeof CreateDeliverableSchema>;

export interface DeliverableRecord {
  id: string;
  orderId: string;
  userId: string | null;
  title: string;
  storagePath: string;
  contentType: string;
  fileSize: number;
  metadata: Record<string, unknown>;
  createdAt: Date;
}
