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
      }),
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

  /**
   * CodeRabbit #239 (major): the job path built this adapter from the ambient
   * environment while policy and readiness used the admin-resolved config, so a
   * provider configured in admin was "enabled" and still refused the call. The service
   * now passes the resolved config in; this pins that a resolved-config adapter
   * actually contacts the endpoint instead of falling back.
   */
  it("uses the admin-resolved config rather than the ambient environment", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: JSON.stringify(VALID_CONTENT) } }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    // Nothing in the environment names a usable provider.
    const resolvedConfig = {
      provider: "ollama",
      baseUrl: "http://host.docker.internal:11434/v1",
      apiKey: null,
      model: "local-model",
      timeoutMs: 30_000,
      temperature: 0.3,
      responseFormat: "auto" as const,
      authScheme: "bearer" as const,
      requiresApiKey: false,
      isConfigured: true,
    };

    const adapter = new OpenAiStructuredGeneratorAdapter({
      resolvedConfig,
      maxCompletionTokens: 512,
    });
    expect(adapter.providerName).toBe("ollama-compatible");

    const result = await adapter.generateStructured(REQUEST);
    // The whole point: it reached the endpoint instead of quietly templating.
    expect(result.fallbackReason).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toContain("host.docker.internal:11434");
  });

  /**
   * CodeRabbit #239: the constructor must not throw on malformed extra-header JSON.
   * It used to call the throwing `buildLlmHeaders`, escaping before `generateStructured`
   * could fall back - which consumes a job attempt and leaves the order without a file.
   * The strict parse belongs in `callProvider`, inside the recovery boundary.
   */
  it("does not follow redirects, so the prompt cannot leave the configured host", async () => {
    // The local exemption is decided from the initial URL; a redirect would re-issue the
    // POST, body and headers included, to whatever destination the provider names.
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: JSON.stringify(VALID_CONTENT) } }],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const adapter = new OpenAiStructuredGeneratorAdapter({
      apiKey: "proxy-secret",
      baseUrl: "http://localhost:11434/v1",
      model: "local",
    });
    await adapter.generateStructured(REQUEST);

    const [, init] = fetchMock.mock.calls[0]!;
    expect((init as RequestInit).redirect).toBe("error");
  });

  it("constructs without throwing when the extra headers are malformed", () => {
    const previous = process.env.LLM_EXTRA_HEADERS_JSON;
    process.env.LLM_EXTRA_HEADERS_JSON = "{not-json";
    try {
      expect(
        () =>
          new OpenAiStructuredGeneratorAdapter({
            resolvedConfig: {
              provider: "ollama",
              baseUrl: "http://localhost:11434/v1",
              apiKey: null,
              model: "local",
              timeoutMs: 1_000,
              temperature: 0,
              responseFormat: "auto" as const,
              authScheme: "none" as const,
              requiresApiKey: false,
              isConfigured: true,
            },
          }),
      ).not.toThrow();
    } finally {
      if (previous === undefined) delete process.env.LLM_EXTRA_HEADERS_JSON;
      else process.env.LLM_EXTRA_HEADERS_JSON = previous;
    }
  });

  it("returns deterministic output flagged with a redacted fallback reason on provider failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "Bearer sk-secret-token rejected" }, 500)),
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

  /**
   * ISS-229: the constructor used to reuse the *pre-override* `requiresApiKey`, so
   * an adapter constructed with a remote base URL and no key inherited a local
   * "needs no key" answer and would have called a public endpoint anonymously.
   * The override must not be able to manufacture a credential state the base
   * config did not have.
   */
  it("does not let a base-URL override authorise a keyless remote call", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    // Unit files share one process (`isolate: false`), so both the variable this
    // test sets and the one it deletes are restored, in a `finally`.
    const previous = {
      LLM_BASE_URL: process.env.LLM_BASE_URL,
      LLM_API_KEY: process.env.LLM_API_KEY,
    };
    // Pretend the ambient config is a keyless local endpoint.
    process.env.LLM_BASE_URL = "http://localhost:11434/v1";
    delete process.env.LLM_API_KEY;
    try {
      const adapter = new OpenAiStructuredGeneratorAdapter({
        // …then override the endpoint to a public host, still with no key.
        baseUrl: "https://api.openai.com/v1",
        apiKey: "",
      });
      const result = await adapter.generateStructured(REQUEST);
      expect(result.fallbackReason).toBe("provider not configured");
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      for (const [key, value] of Object.entries(previous)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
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
  it("refuses to send a key to a remote cleartext endpoint", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // Reject if anything is called: a spy that falls through to the real fetch would
    // turn a regression into a live DNS lookup instead of a clear failure.
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("fetch must not be called for a refused provider"));

    const adapter = new OpenAiStructuredGeneratorAdapter({
      apiKey: "sk-secret",
      baseUrl: "http://llm.example.com/v1",
      model: "gpt-4o-mini",
    });
    const result = await adapter.generateStructured(REQUEST);

    // The whole point of the guard: no request is issued, so the key cannot leak.
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.fallbackReason).toBe("provider refused: cleartext_credential");
    fetchSpy.mockRestore();
  });

  it("still calls a remote https endpoint, so the guard is scheme-specific", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ choices: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const adapter = new OpenAiStructuredGeneratorAdapter({
      apiKey: "sk-secret",
      baseUrl: "https://llm.example.com/v1",
      model: "gpt-4o-mini",
    });
    await adapter.generateStructured(REQUEST);

    expect(fetchSpy).toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
