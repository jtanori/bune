import { z } from "zod";

/** Hard cap for customer-supplied prompt notes (ISS-157). */
export const CUSTOMER_NOTES_MAX_LENGTH = 500;

/**
 * Zod schema for structured deliverable input parameters.
 */
export const DeliverableInputSchema = z.object({
  customerName: z.string().min(1, "Customer name is required"),
  orderNumber: z.string().min(1, "Order number is required"),
  productTitle: z.string().min(1, "Product title is required"),
  productSku: z.string().min(1, "Product SKU is required"),
  targetLanguage: z.enum(["en", "es-MX"]).default("en"),
  customPromptNotes: z.string().max(CUSTOMER_NOTES_MAX_LENGTH).optional(),
});

export type DeliverableInput = z.infer<typeof DeliverableInputSchema>;

/**
 * Zod schema for a single structured content section.
 */
export const DeliverableSectionSchema = z.object({
  heading: z.string().min(1),
  content: z.string().min(1),
  keyTakeaways: z.array(z.string()).min(1),
  actionSteps: z.array(z.string()).optional(),
});

export type DeliverableSection = z.infer<typeof DeliverableSectionSchema>;

/**
 * Zod schema for the final structured AI deliverable output.
 */
export const DeliverableContentSchema = z.object({
  schemaVersion: z.literal("1.0.0"),
  documentTitle: z.string().min(1),
  subtitle: z.string().min(1),
  generatedFor: z.string().min(1),
  orderNumber: z.string().min(1),
  generatedAt: z.string().datetime(),
  executiveSummary: z.string().min(10),
  sections: z.array(DeliverableSectionSchema).min(1),
  conclusion: z.string().min(10),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});

export type DeliverableContent = z.infer<typeof DeliverableContentSchema>;

/**
 * AI Generation Job Payload for Background Queue.
 */
export const AiDeliverableJobPayloadSchema = z.object({
  orderId: z.string().uuid(),
  orderNumber: z.string(),
  customerName: z.string(),
  productTitle: z.string(),
  productSku: z.string(),
  targetLanguage: z.enum(["en", "es-MX"]).default("en"),
  customPromptNotes: z.string().max(CUSTOMER_NOTES_MAX_LENGTH).optional(),
  userId: z.string().uuid().optional(),
});

export type AiDeliverableJobPayload = z.infer<typeof AiDeliverableJobPayloadSchema>;

export interface AiGenerationRequest {
  input: DeliverableInput;
  systemPrompt: string;
  userPrompt: string;
}

export interface AiGenerationResponse {
  content: DeliverableContent;
  provider: string;
  model: string;
  tokensUsed: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
  durationMs: number;
  /**
   * ISS-157: set when the deterministic adapter produced this response because
   * the provider was unavailable. The deliverable row records it in
   * `metadata.generator` and the customer UI labels the file.
   */
  fallbackReason?: string;
}
