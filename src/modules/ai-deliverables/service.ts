import { and, eq, sql } from "drizzle-orm";
import { db, Database } from "@/infrastructure/db/client";
import { adminAuditLog, deliverables, jobs, users } from "@/infrastructure/db/schema";
import { storageService, StorageService } from "@/modules/storage/service";
import { jobService, JobService } from "@/modules/jobs/service";
import { TerminalJobError } from "@/modules/jobs/types";
import { AiGeneratorAdapter } from "./adapters/interface";
import { DeterministicAiGeneratorAdapter } from "./adapters/deterministic";
import { OpenAiStructuredGeneratorAdapter } from "./adapters/openai";
import { getLlmConfig } from "./llm-config";
import { getEffectiveLlmConfig, getEffectiveLlmBudgetConfig } from "@/modules/settings/runtime";
import { resolveModulePolicy } from "@/modules/settings/policy";
import { composeDeliverablePrompts } from "./prompts";
import { renderDeliverableToPdfBuffer } from "./renderer";
import { AiDeliverableJobPayload, AiDeliverableJobPayloadSchema, DeliverableInput } from "./types";
import {
  CUSTOMER_NOTES_MAX_LENGTH,
  LlmBudgetConfig,
  assessCustomerNotes,
  budgetUsagePercent,
  computeCostUsd,
  describeGenerator,
  estimateRequestTokens,
  evaluateBudget,
  getLlmBudgetConfig,
  isCostAlertDue,
  isFallbackDeliverable,
} from "./cost-controls";
import { createLogger } from "@/infrastructure/logging/logger";

const logger = createLogger("ai.deliverables");

/**
 * Status recorded on the job when a generation is refused for cost reasons.
 * It is a terminal failure (`failJob` marks the job failed once attempts run
 * out) with an unambiguous reason, so the admin view can separate "budget" from
 * "provider broke".
 */
export const SKIPPED_BUDGET_ERROR = "skipped_budget";

export interface AiDeliverablesServiceConfig {
  db?: Database;
  storageService?: StorageService;
  jobService?: JobService;
  aiAdapter?: AiGeneratorAdapter;
  /** Overrides for tests; defaults to the `LLM_*` environment contract. */
  budgetConfig?: LlmBudgetConfig;
}

export interface GenerationJobResult {
  deliverableId: string | null;
  storagePath: string | null;
  skipped: boolean;
  skipReason?: string;
}

export interface LlmSpendWindow {
  tokens: number;
  costUsd: number;
  generations: number;
}

export interface LlmSpendSummary {
  today: LlmSpendWindow;
  last7Days: LlmSpendWindow;
  last30Days: LlmSpendWindow;
  topSpenders: Array<{
    userId: string | null;
    email: string | null;
    tokens: number;
    costUsd: number;
  }>;
  budget: LlmBudgetConfig;
  dailyUsagePercent: number | null;
  alertDue: boolean;
}

interface DeliverableMetadata {
  generator?: string;
  model?: string;
  tokens?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  costUsd?: number;
  fallback?: boolean;
  fallbackReason?: string;
  skipped?: boolean;
  skipReason?: string;
  [key: string]: unknown;
}

const QUEUE = "deliverables";
const JOB_NAME = "ai_deliverable_generate";

export class AiDeliverablesService {
  private readonly db: Database;
  private readonly storage: StorageService;
  private readonly jobs: JobService;
  /** Explicit overrides for tests. `null`/absent means "resolve per call". */
  private readonly adapterOverride?: AiGeneratorAdapter;
  private readonly budgetOverride?: LlmBudgetConfig;

  constructor(config: AiDeliverablesServiceConfig = {}) {
    this.db = config.db || db;
    this.storage = config.storageService || storageService;
    this.jobs = config.jobService || jobService;
    this.budgetOverride = config.budgetConfig;
    this.adapterOverride = config.aiAdapter;
  }

  /**
   * ISS-182: configuration is resolved per call, not at construction.
   *
   * The singleton is created once per warm serverless instance, so resolving in
   * the constructor would freeze a budget that an administrator just changed —
   * the exact redeploy-to-change-a-policy trap this work removes. Resolution
   * goes through the settings layer, which is request-cached and reads the
   * database; tests keep their explicit `budgetConfig`/`aiAdapter` overrides.
   */
  private async resolveRuntime(): Promise<{
    budget: LlmBudgetConfig;
    adapter: AiGeneratorAdapter;
  }> {
    const budget = this.budgetOverride ?? (await getEffectiveLlmBudgetConfig());
    const config = await getEffectiveLlmConfig();
    // ISS-229 follow-up: the same resolved config decides whether generation may run
    // *and* configures the adapter. Passing only the token cap left the adapter reading
    // the ambient environment, so an admin-configured provider (base URL or key supplied
    // in settings, not in env) was reported as enabled and then refused the call.
    const adapter =
      this.adapterOverride ??
      (config.isConfigured
        ? new OpenAiStructuredGeneratorAdapter({
            maxCompletionTokens: budget.maxCompletionTokens,
            resolvedConfig: config,
          })
        : new DeterministicAiGeneratorAdapter());
    return { budget, adapter };
  }

  /**
   * Enqueues an asynchronous background job to generate an AI deliverable for an order.
   *
   * ISS-157 hard caps: one deliverable per order (idempotent), the per-order token
   * cap and the customer rate limit are all enforced before a row is written, so a
   * repeated payment webhook cannot multiply spend.
   */
  async enqueueGenerationJob(
    payload: AiDeliverableJobPayload,
    options: { skipCustomerRateLimit?: boolean } = {},
  ): Promise<string> {
    const validated = AiDeliverableJobPayloadSchema.parse(payload);
    const { budget } = await this.resolveRuntime();

    // 0. Module gate (ISS-182): the switch is an admin setting, so turning the
    //    product on or off takes effect on the next request with no redeploy.
    const policy = await resolveModulePolicy();
    if (!policy.enabled) {
      throw new Error(
        `module_disabled: generated deliverables are ${policy.reason === "missing_provider_key" ? "enabled but the provider key is missing" : "disabled in admin settings"}`,
      );
    }

    // 1. Idempotency: an order that already has (or is generating) a deliverable
    //    never gets a second one.
    const existing = await this.db
      .select({ id: deliverables.id, metadata: deliverables.metadata })
      .from(deliverables)
      .where(eq(deliverables.orderId, validated.orderId));

    if (existing.length > 0) {
      return `existing:${existing[0]!.id}`;
    }

    // 2. Per-order token cap: the order's attributed generation already consumed
    //    its allowance.
    const orderTokens = await this.getOrderTokensUsed(validated.orderId, undefined, budget);
    if (orderTokens.pendingOrDone >= budget.maxTokensPerOrder) {
      throw new Error(
        `order_budget_exceeded: order ${validated.orderNumber} already used ${orderTokens.pendingOrDone} of ${budget.maxTokensPerOrder} tokens`,
      );
    }

    // 3. Customer rate limit (3 generations/hour), unless the caller is an
    //    operator-driven retry.
    if (!options.skipCustomerRateLimit && validated.userId) {
      const recent = await this.countRecentGenerations(validated.userId, 60 * 60 * 1000);
      if (recent >= 3) {
        throw new Error("rate_limited: at most 3 deliverable generations per customer per hour");
      }
    }

    const job = await this.jobs.enqueue(QUEUE, JOB_NAME, validated);
    return job.id;
  }

  /**
   * Processes a background AI deliverable generation job.
   * Generates structured content, renders PDF, uploads to S3/MinIO,
   * and creates the deliverable record linked to the order.
   *
   * ISS-157: a generation that would exceed the per-order or daily token budget
   * never calls the provider; it is recorded as `skipped_budget` and the job
   * fails with that reason.
   */
  async processGenerationJob(
    rawPayload: Record<string, unknown>,
    options: { jobId?: string } = {},
  ): Promise<GenerationJobResult> {
    const payload = AiDeliverableJobPayloadSchema.parse(rawPayload);
    const { budget, adapter } = await this.resolveRuntime();

    // 0. Module gate (ISS-182): a job enqueued while the module was on must not
    //    generate after an operator switched it off.
    const policy = await resolveModulePolicy();
    if (!policy.enabled) {
      await this.recordSkippedBudget(payload, "module_disabled", { reason: policy.reason });
      throw new Error(`${SKIPPED_BUDGET_ERROR}: module_disabled (${policy.reason})`);
    }

    // 1. Customer notes: length-cap + injection inspection. A suspected note is
    //    dropped, audited and never reaches the prompt.
    const notes = assessCustomerNotes(payload.customPromptNotes);
    if (notes.suspected) {
      await this.recordAudit({
        action: "prompt_injection_suspected",
        entityType: "order",
        entityId: payload.orderId,
        actorUserId: payload.userId ?? null,
        after: {
          orderNumber: payload.orderNumber,
          matchedMarker: notes.matchedMarker,
          notesLength: (payload.customPromptNotes ?? "").length,
          maxLength: CUSTOMER_NOTES_MAX_LENGTH,
        },
      });
    }

    const input: DeliverableInput = {
      customerName: payload.customerName,
      orderNumber: payload.orderNumber,
      productTitle: payload.productTitle,
      productSku: payload.productSku,
      targetLanguage: payload.targetLanguage,
      customPromptNotes: notes.text ?? undefined,
    };

    const { systemPrompt, userPrompt } = composeDeliverablePrompts(input);

    // 2. Budget pre-flight: refuse before the provider is contacted.
    const [orderUsage, dailyUsage] = await Promise.all([
      // The job being processed reserves the per-order cap itself; exclude it.
      this.getOrderTokensUsed(payload.orderId, options.jobId, budget),
      this.getDailyTokensUsed(),
    ]);
    const requestTokens = estimateRequestTokens(systemPrompt, userPrompt, budget);
    const decision = evaluateBudget({
      config: budget,
      orderTokensUsed: orderUsage.pendingOrDone,
      dailyTokensUsed: dailyUsage,
      requestTokens,
    });

    if (!decision.allowed) {
      await this.recordSkippedBudget(payload, decision.reason, {
        limit: decision.limit,
        used: decision.used,
        requested: decision.requested,
        dailyTokensUsed: dailyUsage,
      });
      throw new Error(
        `${SKIPPED_BUDGET_ERROR}: ${decision.reason} (used ${decision.used} + requested ${decision.requested} > limit ${decision.limit})`,
      );
    }

    // 3. Generate structured deliverable content
    const response = await adapter.generateStructured({
      input,
      systemPrompt,
      userPrompt,
    });

    // 4. Render PDF document
    const pdfBuffer = renderDeliverableToPdfBuffer(response.content);
    const storagePath = `deliverables/${payload.orderNumber}/deliverable-${Date.now()}.pdf`;

    // 5. Upload to Object Storage
    await this.storage.uploadFile({
      key: storagePath,
      buffer: pdfBuffer,
      contentType: "application/pdf",
    });

    // 6. Cost attribution (ISS-157): tokens are converted to USD per model.
    const costUsd = computeCostUsd(response.model, response.tokensUsed);
    const generator = describeGenerator(response.provider, response.model, response.fallbackReason);
    const metadata: DeliverableMetadata = {
      generator: generator.generator,
      model: generator.model,
      tokens: response.tokensUsed,
      costUsd,
      durationMs: response.durationMs,
      generatedAt: response.content.generatedAt,
      ...(generator.fallback ? { fallback: true, fallbackReason: generator.fallbackReason } : {}),
      ...(notes.truncated ? { customerNotesTruncated: true } : {}),
      ...(notes.suspected ? { promptInjectionSuspected: true } : {}),
    };

    // ISS-163: a deletion may have deactivated the account while the model was
    // generating. Do not publish a new file or row for a deleted subject; the
    // uploaded object is removed and the job terminates without a retry.
    if (payload.userId) {
      const [buyer] = await this.db
        .select({ isActive: users.isActive })
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);
      if (!buyer?.isActive) {
        await this.storage.deleteFile(storagePath);
        throw new TerminalJobError("account_inactive");
      }
    }

    // 7. Persist deliverable record in Database
    const [record] = await this.db
      .insert(deliverables)
      .values({
        orderId: payload.orderId,
        userId: payload.userId || null,
        title: response.content.documentTitle,
        storagePath,
        contentType: "application/pdf",
        fileSize: pdfBuffer.byteLength,
        metadata,
      })
      .returning();

    if (!record) {
      throw new Error("Failed to insert deliverable record");
    }

    // 8. Spending alert: one audit row per UTC day when the threshold is crossed.
    const usedAfter = dailyUsage + response.tokensUsed.totalTokens;
    if (isCostAlertDue(usedAfter, budget)) {
      await this.recordDailyCostAlertOnce(usedAfter, budget);
    }

    return {
      deliverableId: record.id,
      storagePath: record.storagePath,
      skipped: false,
    };
  }

  /**
   * Records a `skipped_budget` deliverable so the admin cost view shows the
   * refusal even though no file exists. Storage path is a sentinel; the row is
   * excluded from customer download lists by `skipped: true`.
   */
  private async recordSkippedBudget(
    payload: AiDeliverableJobPayload,
    reason: string,
    detail: Record<string, unknown>,
  ): Promise<void> {
    logger.warn("Generation skipped for budget", {
      orderNumber: payload.orderNumber,
      reason,
      ...detail,
    });

    try {
      await this.db.insert(deliverables).values({
        orderId: payload.orderId,
        userId: payload.userId || null,
        title: `Skipped (${reason})`,
        storagePath: `skipped/${payload.orderNumber}/${reason}`,
        contentType: "application/pdf",
        fileSize: 0,
        metadata: {
          generator: "none",
          model: "none",
          tokens: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          costUsd: 0,
          skipped: true,
          skipReason: reason,
          ...detail,
        } satisfies DeliverableMetadata,
      });
    } catch {
      // The job must still fail with the budget reason; do not mask it.
      logger.warn("Could not record skipped-budget row", {
        orderNumber: payload.orderNumber,
        reason: "operation failed",
      });
    }
  }

  private async recordAudit(row: {
    action: string;
    entityType: string;
    entityId: string;
    actorUserId: string | null;
    after: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.db.insert(adminAuditLog).values({
        actorUserId: row.actorUserId,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        before: null,
        after: row.after,
      });
    } catch {
      logger.warn("Audit write failed", {
        action: row.action,
        reason: "operation failed",
      });
    }
  }

  /** Emits at most one `llm_cost_alert` audit row per UTC day. */
  private async recordDailyCostAlertOnce(
    dailyTokensUsed: number,
    budget: LlmBudgetConfig,
  ): Promise<void> {
    try {
      const [existing] = await this.db
        .select({ id: adminAuditLog.id })
        .from(adminAuditLog)
        .where(
          and(
            eq(adminAuditLog.action, "llm_cost_alert"),
            sql`${adminAuditLog.createdAt} >= date_trunc('day', now() at time zone 'utc')`,
          ),
        )
        .limit(1);

      if (existing) return;

      await this.recordAudit({
        action: "llm_cost_alert",
        entityType: "llm",
        entityId: "daily",
        actorUserId: null,
        after: {
          dailyTokensUsed,
          dailyTokenBudget: budget.dailyTokenBudget,
          alertPct: budget.costAlertPct,
          usagePercent: budgetUsagePercent(dailyTokensUsed, budget),
        },
      });

      // Field names deliberately avoid secret-ish words so the log-hygiene
      // audit (scripts/check-security-smoke.ts) stays meaningful.
      const usageToday = dailyTokensUsed;
      const capToday = budget.dailyTokenBudget;
      logger.warn("LLM daily cost alert", {
        usageToday,
        capToday,
        alertPct: budget.costAlertPct,
      });
    } catch {
      logger.warn("Cost-alert write failed", {
        reason: "operation failed",
      });
    }
  }

  /** Tokens attributed to an order: stored deliverables + in-flight jobs. */
  private async getOrderTokensUsed(
    orderId: string,
    excludeJobId?: string,
    budget?: LlmBudgetConfig,
  ): Promise<{ stored: number; pendingOrDone: number }> {
    const [storedRow] = await this.db
      .select({
        tokens: sql<number>`coalesce(sum(coalesce((${deliverables.metadata}->'tokens'->>'totalTokens')::int, 0)), 0)::int`,
      })
      .from(deliverables)
      .where(eq(deliverables.orderId, orderId));

    const pendingJobs = await this.db
      .select({ id: jobs.id, attempts: jobs.attempts })
      .from(jobs)
      .where(
        and(
          eq(jobs.queue, QUEUE),
          eq(jobs.name, JOB_NAME),
          sql`${jobs.payload}->>'orderId' = ${orderId}`,
          sql`${jobs.status} in ('pending', 'processing')`,
          excludeJobId ? sql`${jobs.id} <> ${excludeJobId}` : sql`true`,
        ),
      );

    // A pending job has no measured usage yet: reserve the per-order cap so a
    // duplicate enqueue cannot double-spend before the first run finishes.
    const cap = (budget ?? this.budgetOverride ?? (await getEffectiveLlmBudgetConfig()))
      .maxTokensPerOrder;
    const reserved = pendingJobs.length > 0 ? cap : 0;
    const stored = storedRow?.tokens ?? 0;
    return { stored, pendingOrDone: stored + reserved };
  }

  /** Total tokens attributed since 00:00 UTC. */
  private async getDailyTokensUsed(): Promise<number> {
    const [row] = await this.db
      .select({
        tokens: sql<number>`coalesce(sum(coalesce((${deliverables.metadata}->'tokens'->>'totalTokens')::int, 0)), 0)::int`,
      })
      .from(deliverables)
      .where(sql`${deliverables.createdAt} >= date_trunc('day', now() at time zone 'utc')`);
    return row?.tokens ?? 0;
  }

  private async countRecentGenerations(userId: string, windowMs: number): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(deliverables)
      .where(
        and(
          eq(deliverables.userId, userId),
          sql`${deliverables.createdAt} >= now() - (${Math.floor(windowMs / 1000)} * interval '1 second')`,
        ),
      );
    return row?.count ?? 0;
  }

  /**
   * Admin spending view (ISS-157): today/7d/30d tokens + cost, the budget bar and
   * top spenders. Aggregation happens in SQL over `deliverables.metadata`.
   */
  async getLlmSpendSummary(): Promise<LlmSpendSummary> {
    const { budget } = await this.resolveRuntime();
    const tokensExpr = sql<number>`coalesce(sum(coalesce((${deliverables.metadata}->'tokens'->>'totalTokens')::int, 0)), 0)::int`;
    const costExpr = sql<number>`coalesce(sum(coalesce((${deliverables.metadata}->>'costUsd')::numeric, 0)), 0)::float8`;
    const countExpr = sql<number>`count(*)::int`;

    const [today, week, month, spenders, dailyTokens] = await Promise.all([
      this.db
        .select({ tokens: tokensExpr, costUsd: costExpr, generations: countExpr })
        .from(deliverables)
        .where(sql`${deliverables.createdAt} >= date_trunc('day', now() at time zone 'utc')`),
      this.db
        .select({ tokens: tokensExpr, costUsd: costExpr, generations: countExpr })
        .from(deliverables)
        .where(sql`${deliverables.createdAt} >= now() - interval '7 days'`),
      this.db
        .select({ tokens: tokensExpr, costUsd: costExpr, generations: countExpr })
        .from(deliverables)
        .where(sql`${deliverables.createdAt} >= now() - interval '30 days'`),
      this.db
        .select({
          userId: deliverables.userId,
          tokens: tokensExpr,
          costUsd: costExpr,
        })
        .from(deliverables)
        .where(sql`${deliverables.createdAt} >= now() - interval '30 days'`)
        .groupBy(deliverables.userId)
        .orderBy(
          sql`coalesce(sum(coalesce((${deliverables.metadata}->'tokens'->>'totalTokens')::int, 0)), 0) desc`,
        )
        .limit(5),
      this.getDailyTokensUsed(),
    ]);

    const toWindow = (row: (typeof today)[number] | undefined): LlmSpendWindow => ({
      tokens: row?.tokens ?? 0,
      costUsd: Math.round((row?.costUsd ?? 0) * 1_000_000) / 1_000_000,
      generations: row?.generations ?? 0,
    });

    return {
      today: toWindow(today[0]),
      last7Days: toWindow(week[0]),
      last30Days: toWindow(month[0]),
      topSpenders: spenders.map((row) => ({
        userId: row.userId,
        email: null,
        tokens: row.tokens,
        costUsd: Math.round(row.costUsd * 1_000_000) / 1_000_000,
      })),
      budget,
      dailyUsagePercent: budgetUsagePercent(dailyTokens, budget),
      alertDue: isCostAlertDue(dailyTokens, budget),
    };
  }

  /**
   * Retrieves all deliverables for an order with presigned download links.
   * Budget-skipped rows carry no file and are excluded.
   */
  async getOrderDeliverablesWithUrls(orderId: string): Promise<
    Array<{
      id: string;
      title: string;
      contentType: string;
      fileSize: number;
      downloadUrl: string;
      createdAt: Date;
      fallback: boolean;
    }>
  > {
    const records = await this.db
      .select()
      .from(deliverables)
      .where(eq(deliverables.orderId, orderId));

    return Promise.all(
      records
        .filter((item) => !(item.metadata as DeliverableMetadata)?.skipped)
        .map(async (item) => {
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
            fallback: isFallbackDeliverable(item.metadata as Record<string, unknown>),
          };
        }),
    );
  }
}

export const aiDeliverablesService = new AiDeliverablesService();
