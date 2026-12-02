# ISS-108: Generalize LLM configuration to OpenAI-compatible providers

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P2 (Medium)
- **Labels**: `ai`, `configuration`, `extensibility`
- **Subsystem**: `src/modules/ai-deliverables/`, `.env.example`, `scripts/doctor.sh`, `README.md`

## Problem

The AI deliverables module assumes OpenAI-specific environment variables and model defaults,
preventing other OpenAI-compatible vendors and local runtimes without code changes.

## Scope

1. Central `src/modules/ai-deliverables/llm-config.ts`.
2. Primary variables: `LLM_PROVIDER`, `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`,
   `LLM_TIMEOUT_MS`, `LLM_TEMPERATURE`, `LLM_RESPONSE_FORMAT`, `LLM_AUTH_SCHEME`,
   `LLM_EXTRA_HEADERS_JSON`.
3. Legacy fallback (only inside `llm-config.ts`): `LLM_API_KEY`↔`OPENAI_API_KEY`,
   `LLM_BASE_URL`↔`OPENAI_BASE_URL`, `LLM_MODEL`↔`OPENAI_MODEL`.
4. Adapter uses `getLlmConfig()`, `buildLlmHeaders()`, `getLlmChatCompletionsUrl()`.
5. Deterministic fallback on not-configured, 429, 5xx, timeout, invalid JSON, schema failure.
6. Structured-output fallback: `json_schema` → retry `json_object` on 400/422 → Zod validate → fallback.

## Provider presets

OpenAI `https://api.openai.com/v1` · OpenCode Zen `https://opencode.ai/zen/v1` ·
OpenRouter `https://openrouter.ai/api/v1` · Groq `https://api.groq.com/openai/v1` ·
Together `https://api.together.xyz/v1` · Mistral `https://api.mistral.ai/v1` ·
Ollama `http://localhost:11434/v1` · LM Studio `http://localhost:1234/v1`.

OpenCode model ids must be read from `GET /models`; do not assume an OpenAI model name.

## Acceptance Criteria

- [ ] No file under `src/` reads `OPENAI_*` except `llm-config.ts`.
- [ ] `.env.example` documents generic `LLM_*` variables and presets.
- [ ] Existing OpenAI users keep working via legacy fallback.
- [ ] OpenCode Zen configurable via `.env.local` only.
- [ ] Local Ollama configurable without an API key.
- [ ] Diagnostics report provider/model/baseUrl/status without the API key.
- [ ] Unit tests cover defaults, fallback, precedence, inference, local endpoints, headers.

## Verification

```bash
npm run typecheck
npx vitest run tests/unit/llm-config.test.ts
grep -R "OPENAI_API_KEY\|OPENAI_BASE_URL\|OPENAI_MODEL" -n src
```
The final grep should only match `llm-config.ts`.
