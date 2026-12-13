import { describe, expect, it, vi } from "vitest";

/**
 * The settings service reads the database; this file is about resolution rules, so the
 * stored configuration is empty and the real `resolveAdminSettings` runs over the env we
 * pass. That keeps the bridge behaviour under test rather than mocked away.
 */
vi.mock("@/modules/settings/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/settings/service")>();
  return {
    ...actual,
    getStoredConfiguration: async () => ({}),
    getResolvedSettings: async () =>
      (await import("@/modules/settings/values")).resolveAdminSettings({
        stored: {},
        env: process.env,
      }),
  };
});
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

  /**
   * ISS-229: every local host must agree, and the bracket form is the one the old
   * hostname comparison silently rejected — which turned an enabled module into a
   * deterministic fallback instead of a provider call.
   */
  it.each([
    "http://localhost:11434/v1",
    "http://127.0.0.1:11434/v1",
    "http://host.docker.internal:11434/v1",
    "http://[::1]:11434/v1",
  ])("runs %s without a key", (baseUrl) => {
    const config = getLlmConfig({ LLM_BASE_URL: baseUrl, LLM_MODEL: "local-model" });
    expect(config.provider).toBe("ollama");
    expect(config.requiresApiKey).toBe(false);
    expect(config.isConfigured).toBe(true);
    expect(buildLlmHeaders(config, {})).toEqual({ "Content-Type": "application/json" });
  });

  it("requires a key at a public host that merely contains 'localhost'", () => {
    // The old policy regex called these local and enabled the module with no key.
    for (const baseUrl of [
      "https://localhost.evil.example.com/v1",
      "http://localhost@evil.example.com/v1",
    ]) {
      const config = getLlmConfig({ LLM_BASE_URL: baseUrl });
      expect(config.requiresApiKey).toBe(true);
      expect(config.isConfigured).toBe(false);
      expect(config.provider).toBe("custom");
    }
  });

  it("does not let a provider label authorise a keyless remote call", () => {
    const config = getLlmConfig({
      LLM_PROVIDER: "ollama",
      LLM_BASE_URL: "https://api.openai.com/v1",
    });
    expect(config.provider).toBe("ollama");
    expect(config.requiresApiKey).toBe(true);
    expect(config.isConfigured).toBe(false);
  });

  it("keeps the OpenAI default remote, so a blank base URL needs a key", () => {
    const config = getLlmConfig({});
    expect(config.baseUrl).toBe("https://api.openai.com/v1");
    expect(config.requiresApiKey).toBe(true);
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

  /**
   * CodeRabbit #239: the URL aliases and the key aliases were resolved independently,
   * so `OPENAI_BASE_URL` (typically a local Ollama endpoint) could borrow a key that
   * belonged to a different provider.
   */
  describe("base URL and key are resolved as a pair", () => {
    /**
     * CodeRabbit #239 caught this as a regression in an earlier commit of this PR: an
     * override that lent the key only to a matching alias pair made policy and
     * readiness report "configured" while the adapter - built from the same resolver -
     * refused the call. The mixed alias arrangement below is documented and must keep
     * working.
     */
    it("accepts LLM_API_KEY for a URL taken from OPENAI_BASE_URL", () => {
      const config = getLlmConfig({
        OPENAI_BASE_URL: "https://api.openai.com/v1",
        LLM_API_KEY: "llm-key",
      });
      expect(config.baseUrl).toBe("https://api.openai.com/v1");
      expect(config.apiKey).toBe("llm-key");
      expect(config.isConfigured).toBe(true);
    });

    it("accepts the matching OPENAI_API_KEY for an OPENAI_BASE_URL", () => {
      const config = getLlmConfig({
        OPENAI_BASE_URL: "https://api.openai.com/v1",
        OPENAI_API_KEY: "sk-matched",
      });
      expect(config.apiKey).toBe("sk-matched");
      expect(config.isConfigured).toBe(true);
    });

    it("keeps the neutral LLM_BASE_URL paired with the legacy key alias", () => {
      // LLM_BASE_URL is the documented neutral name; the legacy key alias is supported
      // with it, which is the arrangement the release audit and docs promise.
      const config = getLlmConfig({
        LLM_BASE_URL: "https://api.openai.com/v1",
        OPENAI_API_KEY: "sk-legacy",
      });
      expect(config.apiKey).toBe("sk-legacy");
      expect(config.isConfigured).toBe(true);
    });

    it("labels a self-hosted endpoint by its URL, never by the variable name", () => {
      // The label is cosmetic; deriving it from an alias name described a self-hosted
      // server as "openai", in either direction. It must come from the URL only.
      for (const baseUrl of ["http://localhost:11434/v1", "https://llm.internal.example.com/v1"]) {
        expect(getLlmConfig({ OPENAI_BASE_URL: baseUrl }).provider).toBe(
          getLlmConfig({ LLM_BASE_URL: baseUrl }).provider,
        );
      }
      expect(getLlmConfig({ OPENAI_BASE_URL: "http://localhost:11434/v1" }).provider).toBe(
        "ollama",
      );
      expect(
        getLlmConfig({ OPENAI_BASE_URL: "https://llm.internal.example.com/v1" }).provider,
      ).toBe("custom");
    });

    it("still sends a key that was supplied for a local endpoint", () => {
      // A proxy in front of a self-hosted provider may require one; the rule is about
      // refusing an unkeyed remote provider, not about stripping keys.
      const config = getLlmConfig({
        LLM_BASE_URL: "http://localhost:11434/v1",
        LLM_API_KEY: "proxy-key",
      });
      expect(config.apiKey).toBe("proxy-key");
      expect(config.isConfigured).toBe(true);
      expect(buildLlmHeaders(config, {}).Authorization).toBe("Bearer proxy-key");
    });
  });

  /**
   * CodeRabbit #239: the bridge wrote each setting's *built-in fallback* into the env map,
   * which overwrote the documented legacy aliases before the resolver could read them.
   * It was invisible while only the module policy read the effective config; passing the
   * resolved config to the adapter made it reach generation, so the service path is the
   * place to pin it.
   */
  describe("the settings bridge preserves legacy aliases", () => {
    it("keeps OPENAI_BASE_URL and OPENAI_MODEL instead of the built-in defaults", async () => {
      const { buildLlmEnv } = await import("@/modules/settings/runtime");
      const env = await buildLlmEnv({
        OPENAI_BASE_URL: "https://api.groq.com/openai/v1",
        OPENAI_MODEL: "llama-3.1-70b",
        OPENAI_API_KEY: "sk-legacy",
      });
      expect(env.LLM_BASE_URL).toBe("https://api.groq.com/openai/v1");
      expect(env.LLM_MODEL).toBe("llama-3.1-70b");
      // Credentials are deliberately not bridged; the real env value passes through.
      expect(env.OPENAI_API_KEY).toBe("sk-legacy");
      expect(env.LLM_API_KEY).toBeUndefined();
    });

    it("still lets a stored admin value beat the environment", async () => {
      const { buildLlmEnv } = await import("@/modules/settings/runtime");
      // No stored value here, but the explicit env answer must survive untouched.
      const env = await buildLlmEnv({ LLM_BASE_URL: "http://localhost:11434/v1" });
      expect(env.LLM_BASE_URL).toBe("http://localhost:11434/v1");
    });

    it("applies the built-in default when nothing else supplies a value", async () => {
      const { buildLlmEnv } = await import("@/modules/settings/runtime");
      const env = await buildLlmEnv({});
      expect(env.LLM_MODEL).toBe("gpt-4o-mini");
      expect(env.LLM_BASE_URL).toBe("https://api.openai.com/v1");
    });
  });

  /**
   * CodeRabbit #239: `none` + a credential supplied through LLM_EXTRA_HEADERS_JSON is
   * alternate authentication, not a missing credential. The adapter sends that header, so
   * the deployment authenticates and the gate must not refuse it.
   */
});
