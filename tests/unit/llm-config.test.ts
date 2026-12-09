import { describe, expect, it } from "vitest";
import {
  buildLlmHeaders,
  describeLlmConfigForDiagnostics,
  getLlmChatCompletionsUrl,
  getLlmConfig,
} from "../../src/modules/ai-deliverables/llm-config";

describe("generic LLM provider configuration", () => {
  it("defaults to OpenAI-compatible settings without a key", () => {
    const config = getLlmConfig({});
    expect(config.provider).toBe("openai");
    expect(config.baseUrl).toBe("https://api.openai.com/v1");
    expect(config.model).toBe("gpt-4o-mini");
    expect(config.apiKey).toBeNull();
    expect(config.isConfigured).toBe(false);
  });

  it("configures OpenCode Zen through generic variables", () => {
    const config = getLlmConfig({
      LLM_BASE_URL: "https://opencode.ai/zen/v1/",
      LLM_API_KEY: "test-opencode-key",
      LLM_MODEL: "provider-model-id",
    });
    expect(config.provider).toBe("opencode");
    expect(config.baseUrl).toBe("https://opencode.ai/zen/v1");
    expect(config.isConfigured).toBe(true);
    expect(getLlmChatCompletionsUrl(config)).toBe("https://opencode.ai/zen/v1/chat/completions");
    expect(buildLlmHeaders(config, {}).Authorization).toBe("Bearer test-opencode-key");
  });

  it("supports legacy OPENAI variables as fallback", () => {
    const config = getLlmConfig({
      OPENAI_API_KEY: "legacy-key",
      OPENAI_BASE_URL: "https://api.openai.com/v1",
      OPENAI_MODEL: "legacy-model",
    });
    expect(config.apiKey).toBe("legacy-key");
    expect(config.model).toBe("legacy-model");
    expect(config.provider).toBe("openai");
  });

  it("prefers generic LLM variables over legacy OPENAI variables", () => {
    const config = getLlmConfig({
      LLM_API_KEY: "generic-key",
      LLM_MODEL: "generic-model",
      OPENAI_API_KEY: "legacy-key",
      OPENAI_MODEL: "legacy-model",
    });
    expect(config.apiKey).toBe("generic-key");
    expect(config.model).toBe("generic-model");
  });

  it("treats local Ollama endpoints as configured without a key", () => {
    const config = getLlmConfig({
      LLM_BASE_URL: "http://localhost:11434/v1",
      LLM_MODEL: "local-model",
    });
    expect(config.provider).toBe("ollama");
    expect(config.requiresApiKey).toBe(false);
    expect(config.isConfigured).toBe(true);
    expect(buildLlmHeaders(config, {}).Authorization).toBeUndefined();
  });

  it("does not expose the API key in diagnostics", () => {
    const config = getLlmConfig({ LLM_API_KEY: "secret-value", LLM_MODEL: "safe-model" });
    const diagnostics = describeLlmConfigForDiagnostics(config);
    expect(diagnostics.status).toBe("configured");
    expect(JSON.stringify(diagnostics)).not.toContain("secret-value");
  });

  it("rejects invalid extra-header JSON", () => {
    const config = getLlmConfig({ LLM_API_KEY: "test-key" });
    expect(() => buildLlmHeaders(config, { LLM_EXTRA_HEADERS_JSON: "{invalid-json" })).toThrow(
      "LLM_EXTRA_HEADERS_JSON must be valid JSON",
    );
  });
});
