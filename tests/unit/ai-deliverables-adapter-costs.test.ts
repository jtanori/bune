import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenAiStructuredGeneratorAdapter } from "../../src/modules/ai-deliverables/adapters/openai";
import { DeliverableContentSchema } from "../../src/modules/ai-deliverables/types";

const VALID_CONTENT = {
  schemaVersion: "1.0.0",
  documentTitle: "Guide",
  subtitle: "Sub",
  generatedFor: "Jane",
  orderNumber: "ORD-1",
  generatedAt: new Date().toISOString(),
  executiveSummary: "A sufficiently long executive summary for the schema.",
  sections: [
    {
      heading: "1. Setup",
      content: "Do the setup.",
      keyTakeaways: ["One"],
    },
  ],
  conclusion: "A sufficiently long conclusion for the schema.",
  metadata: {},
};

const REQUEST = {
  input: {
    customerName: "Jane",
    orderNumber: "ORD-1",
    productTitle: "Guide",
    productSku: "SKU-1",
    targetLanguage: "en" as const,
  },
  systemPrompt: "system",
  userPrompt: "user",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Unit: LLM adapter cost controls (ISS-157)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends max_tokens on every provider call", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: JSON.stringify(VALID_CONTENT) } }],
        usage: { prompt_tokens: 100, completion_tokens: 200, total_tokens: 300 },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const adapter = new OpenAiStructuredGeneratorAdapter({
      apiKey: "test-key",
      model: "gpt-4o-mini",
      maxCompletionTokens: 1234,
    });

    const result = await adapter.generateStructured(REQUEST);
    expect(result.fallbackReason).toBeUndefined();
    expect(DeliverableContentSchema.safeParse(result.content).success).toBe(true);

    const [, init] = fetchMock.mock.calls[0]!;
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.max_tokens).toBe(1234);
    expect(body.model).toBe("gpt-4o-mini");
  });

  it("returns deterministic output flagged with a redacted fallback reason on provider failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ error: "Bearer sk-secret-token rejected" }, 500)
      )
    );
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const adapter = new OpenAiStructuredGeneratorAdapter({
      apiKey: "test-key",
      model: "gpt-4o-mini",
    });

    const result = await adapter.generateStructured(REQUEST);
    expect(result.provider).toBe("deterministic-test-adapter");
    expect(result.fallbackReason).toBeTruthy();
    expect(result.fallbackReason).not.toContain("sk-secret-token");
    expect(result.fallbackReason).toContain("HTTP 500");
  });

  it("flags the not-configured path as a fallback too", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const adapter = new OpenAiStructuredGeneratorAdapter({
      apiKey: "",
      baseUrl: "https://api.openai.com/v1",
      model: "gpt-4o-mini",
    });
    // The base config's local detection does not apply to api.openai.com, so an
    // empty key means "not configured".
    const result = await adapter.generateStructured(REQUEST);
    expect(result.fallbackReason).toBe("provider not configured");
  });
});
