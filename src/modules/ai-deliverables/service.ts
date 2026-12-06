import { db, Database } from "@/infrastructure/db/client";
import { deliverables } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { storageService, StorageService } from "@/modules/storage/service";
import { jobService, JobService } from "@/modules/jobs/service";
import { AiGeneratorAdapter } from "./adapters/interface";
import { DeterministicAiGeneratorAdapter } from "./adapters/deterministic";
import { OpenAiStructuredGeneratorAdapter } from "./adapters/openai";
import { getLlmConfig } from "./llm-config";
import { composeDeliverablePrompts } from "./prompts";
import { renderDeliverableToPdfBuffer } from "./renderer";
import {
  AiDeliverableJobPayload,
  AiDeliverableJobPayloadSchema,
  DeliverableInput,
} from "./types";

export interface AiDeliverablesServiceConfig {
  db?: Database;
  storageService?: StorageService;
  jobService?: JobService;
  aiAdapter?: AiGeneratorAdapter;
}

export class AiDeliverablesService {
  private readonly db: Database;
  private readonly storage: StorageService;
  private readonly jobs: JobService;
  private readonly adapter: AiGeneratorAdapter;

  constructor(config: AiDeliverablesServiceConfig = {}) {
    this.db = config.db || db;
    this.storage = config.storageService || storageService;
    this.jobs = config.jobService || jobService;
    this.adapter =
      config.aiAdapter ||
      (getLlmConfig().isConfigured
        ? new OpenAiStructuredGeneratorAdapter()
        : new DeterministicAiGeneratorAdapter());
  }

  /**
   * Enqueues an asynchronous background job to generate an AI deliverable for an order.
   */
  async enqueueGenerationJob(payload: AiDeliverableJobPayload): Promise<string> {
    const validated = AiDeliverableJobPayloadSchema.parse(payload);
    const job = await this.jobs.enqueue("deliverables", "ai_deliverable_generate", validated);
    return job.id;
  }

  /**
   * Processes a background AI deliverable generation job.
   * Generates structured content, renders PDF, uploads to S3/MinIO,
   * and creates the deliverable record linked to the order.
   */
  async processGenerationJob(rawPayload: Record<string, unknown>): Promise<{ deliverableId: string; storagePath: string }> {
    const payload = AiDeliverableJobPayloadSchema.parse(rawPayload);

    // 1. Compose structured prompt
    const input: DeliverableInput = {
      customerName: payload.customerName,
      orderNumber: payload.orderNumber,
      productTitle: payload.productTitle,
      productSku: payload.productSku,
      targetLanguage: payload.targetLanguage,
      customPromptNotes: payload.customPromptNotes,
    };

    const { systemPrompt, userPrompt } = composeDeliverablePrompts(input);

    // 2. Generate structured deliverable content
    const response = await this.adapter.generateStructured({
      input,
      systemPrompt,
      userPrompt,
    });

    // 3. Render PDF document
    const pdfBuffer = renderDeliverableToPdfBuffer(response.content);
    const storagePath = `deliverables/${payload.orderNumber}/deliverable-${Date.now()}.pdf`;

    // 4. Upload to Object Storage
    await this.storage.uploadFile({
      key: storagePath,
      buffer: pdfBuffer,
      contentType: "application/pdf",
    });

    // 5. Persist deliverable record in Database
    const [record] = await this.db
      .insert(deliverables)
      .values({
        orderId: payload.orderId,
        userId: payload.userId || null,
        title: response.content.documentTitle,
        storagePath,
        contentType: "application/pdf",
        fileSize: pdfBuffer.byteLength,
        metadata: {
          generator: response.provider,
          model: response.model,
          tokens: response.tokensUsed,
          durationMs: response.durationMs,
          generatedAt: response.content.generatedAt,
        },
      })
      .returning();

    if (!record) {
      throw new Error("Failed to insert deliverable record");
    }

    return {
      deliverableId: record.id,
      storagePath: record.storagePath,
    };
  }

  /**
   * Retrieves all deliverables for an order with presigned download links.
   */
  async getOrderDeliverablesWithUrls(orderId: string): Promise<
    Array<{
      id: string;
      title: string;
      contentType: string;
      fileSize: number;
      downloadUrl: string;
      createdAt: Date;
    }>
  > {
    const records = await this.db
      .select()
      .from(deliverables)
      .where(eq(deliverables.orderId, orderId));

    return Promise.all(
      records.map(async (item) => {
        let downloadUrl = "";
        if (item.storagePath) {
          downloadUrl = await this.storage.getSignedDownloadUrl(item.storagePath, 3600);
        }
        return {
          id: item.id,
          title: item.title,
          contentType: item.contentType,
          fileSize: item.fileSize,
          downloadUrl,
          createdAt: item.createdAt,
        };
      })
    );
  }
}

export const aiDeliverablesService = new AiDeliverablesService();
