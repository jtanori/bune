import { AiGeneratorAdapter } from "./interface";
import { AiGenerationRequest, AiGenerationResponse, DeliverableContentSchema } from "../types";
import { DeterministicAiGeneratorAdapter } from "./deterministic";

export interface OpenAiAdapterConfig {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
  timeoutMs?: number;
}

/**
 * OpenAI Structured Outputs Adapter.
 * Falls back safely to DeterministicAiGeneratorAdapter when API key is unconfigured.
 */
export class OpenAiStructuredGeneratorAdapter implements AiGeneratorAdapter {
  readonly providerName = "openai-structured-outputs";
  private readonly fallbackAdapter = new DeterministicAiGeneratorAdapter();
  private readonly apiKey?: string;
  private readonly model: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: OpenAiAdapterConfig = {}) {
    this.apiKey = config.apiKey || process.env.OPENAI_API_KEY;
    this.model = config.model || process.env.OPENAI_MODEL || "gpt-4o-mini";
    this.baseUrl = config.baseUrl || process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
    this.timeoutMs = config.timeoutMs || 30000;
  }

  async generateStructured(request: AiGenerationRequest): Promise<AiGenerationResponse> {
    if (!this.apiKey) {
      return this.fallbackAdapter.generateStructured(request);
    }

    const start = Date.now();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: request.systemPrompt },
            { role: "user", content: request.userPrompt },
          ],
          temperature: 0.3,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`OpenAI API returned HTTP ${response.status}: ${await response.text()}`);
      }

      const data = (await response.json()) as {
        choices: Array<{ message: { content: string } }>;
        usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
      };

      const rawJson = data.choices[0]?.message?.content;
      if (!rawJson) {
        throw new Error("OpenAI API returned empty completion content");
      }

      const parsed = JSON.parse(rawJson);
      const validated = DeliverableContentSchema.parse(parsed);

      return {
        content: validated,
        provider: this.providerName,
        model: this.model,
        tokensUsed: {
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0,
          totalTokens: data.usage?.total_tokens ?? 0,
        },
        durationMs: Date.now() - start,
      };
    } catch (error) {
      if (process.env.NODE_ENV !== "production") {
        console.warn("[ai-deliverables] Live OpenAI call failed, falling back to deterministic adapter:", error);
        return this.fallbackAdapter.generateStructured(request);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
