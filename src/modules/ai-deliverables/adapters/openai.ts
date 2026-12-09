import { AiGeneratorAdapter } from "./interface";
import { AiGenerationRequest, AiGenerationResponse, DeliverableContentSchema } from "../types";
import { DeterministicAiGeneratorAdapter } from "./deterministic";
import {
  buildLlmHeaders,
  getLlmChatCompletionsUrl,
  getLlmConfig,
  LlmConfig,
} from "../llm-config";
import { sanitizeProviderError } from "../cost-controls";
import { createLogger } from "@/infrastructure/logging/logger";

const logger = createLogger("ai.openai");

export interface OpenAiAdapterConfig {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
  /** ISS-157: hard `max_tokens` sent on every provider call. */
  maxCompletionTokens?: number;
}

class LlmHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryWithJsonObject: boolean
  ) {
    super(message);
    this.name = "LlmHttpError";
  }
}

/**
 * OpenAI-compatible structured outputs adapter. OpenAI is one preset; the endpoint,
 * auth scheme, model and structured-output mode all come from the generic LLM config.
 *
 * ISS-157: every call sends `max_tokens`; a fallback to the deterministic adapter is
 * always surfaced through `fallbackReason` so the caller can label the deliverable
 * instead of silently presenting template output as generated.
 */
export class OpenAiStructuredGeneratorAdapter implements AiGeneratorAdapter {
  readonly providerName: string;
  private readonly fallbackAdapter = new DeterministicAiGeneratorAdapter();
  private readonly config: LlmConfig;
  private readonly maxCompletionTokens: number;

  constructor(overrides: OpenAiAdapterConfig = {}) {
    const base = getLlmConfig();
    const apiKey = overrides.apiKey ?? base.apiKey;
    const baseUrl = (overrides.baseUrl ?? base.baseUrl).replace(/\/+$/, "");

    this.config = {
      ...base,
      apiKey,
      baseUrl,
      model: overrides.model ?? base.model,
      timeoutMs: overrides.timeoutMs ?? base.timeoutMs,
      isConfigured: Boolean(apiKey) || !base.requiresApiKey,
    };
    this.providerName = `${this.config.provider}-compatible`;
    this.maxCompletionTokens = overrides.maxCompletionTokens ?? 2000;
  }

  private resolveFormats(): Array<"json_schema" | "json_object" | null> {
    switch (this.config.responseFormat) {
      case "none":
        return [null];
      case "json_object":
        return ["json_object"];
      case "json_schema":
        return ["json_schema"];
      default:
        return ["json_schema", "json_object"];
    }
  }

  private buildResponseFormat(mode: "json_schema" | "json_object"): Record<string, unknown> {
    if (mode === "json_object") return { type: "json_object" };
    return {
      type: "json_schema",
      json_schema: {
        name: "deliverable_content",
        strict: false,
        schema: { type: "object", additionalProperties: true },
      },
    };
  }

  private async callProvider(
    request: AiGenerationRequest,
    mode: "json_schema" | "json_object" | null
  ): Promise<AiGenerationResponse> {
    const start = Date.now();
    const body: Record<string, unknown> = {
      model: this.config.model,
      temperature: this.config.temperature,
      max_tokens: this.maxCompletionTokens,
      messages: [
        { role: "system", content: request.systemPrompt },
        { role: "user", content: request.userPrompt },
      ],
    };
    if (mode) body.response_format = this.buildResponseFormat(mode);

    const response = await fetch(getLlmChatCompletionsUrl(this.config), {
      method: "POST",
      headers: buildLlmHeaders(this.config),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.config.timeoutMs),
    });

    if (!response.ok) {
      const text = await response.text();
      const retry =
        mode === "json_schema" && (response.status === 400 || response.status === 422);
      throw new LlmHttpError(
        `LLM endpoint returned HTTP ${response.status}: ${text}`,
        response.status,
        retry
      );
    }

    const data = (await response.json()) as {
      choices: Array<{ message: { content: string } }>;
      usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
    };

    const rawJson = data.choices[0]?.message?.content;
    if (!rawJson) throw new Error("LLM endpoint returned empty completion content");

    const validated = DeliverableContentSchema.parse(JSON.parse(rawJson));

    return {
      content: validated,
      provider: this.providerName,
      model: this.config.model,
      tokensUsed: {
        promptTokens: data.usage?.prompt_tokens ?? 0,
        completionTokens: data.usage?.completion_tokens ?? 0,
        totalTokens: data.usage?.total_tokens ?? 0,
      },
      durationMs: Date.now() - start,
    };
  }

  async generateStructured(request: AiGenerationRequest): Promise<AiGenerationResponse> {
    if (!this.config.isConfigured) {
      return this.fallback(request, "provider not configured");
    }

    const modes = this.resolveFormats();
    let lastError: unknown;

    for (let index = 0; index < modes.length; index += 1) {
      const mode = modes[index] ?? null;
      try {
        return await this.callProvider(request, mode);
      } catch (error) {
        lastError = error;
        const canRetry =
          error instanceof LlmHttpError && error.retryWithJsonObject && index < modes.length - 1;
        if (!canRetry) break;
      }
    }

    const reason =
      lastError instanceof Error ? lastError.message : String(lastError ?? "unknown error");
    return this.fallback(request, reason);
  }

  /**
   * Returns deterministic output tagged with `fallbackReason`. Never throws: a
   * provider outage must not fail the customer's paid order, but it must be
   * visible in metadata, logs and the customer UI (ISS-157).
   */
  private async fallback(
    request: AiGenerationRequest,
    reason: string
  ): Promise<AiGenerationResponse> {
    const safeReason = sanitizeProviderError(reason);
    logger.warn("LLM fallback to deterministic adapter", {
      provider: this.config.provider,
      model: this.config.model,
      baseUrl: this.config.baseUrl,
      reason: safeReason,
    });

    const result = await this.fallbackAdapter.generateStructured(request);
    return { ...result, fallbackReason: safeReason };
  }
}
