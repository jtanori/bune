# ISS-108: Generalize LLM configuration to OpenAI-compatible providers

- **Status**: Done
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

- [x] No file under `src/` reads `OPENAI_*` except `llm-config.ts`.
- [x] `.env.example` documents generic `LLM_*` variables and presets.
- [x] Existing OpenAI users keep working via legacy fallback.
- [x] OpenCode Zen configurable via `.env.local` only.
- [x] Local Ollama configurable without an API key.
- [x] Diagnostics report provider/model/baseUrl/status without the API key.
- [x] Unit tests cover defaults, fallback, precedence, inference, local endpoints, headers.

## Verification

```bash
npm run typecheck
npx vitest run tests/unit/llm-config.test.ts
grep -R "OPENAI_API_KEY\|OPENAI_BASE_URL\|OPENAI_MODEL" -n src
```
The final grep should only match `llm-config.ts`.

## Audit & Evidence — 2026-12-03 (tracker reconciliation)

Status corrected Open → Done; the file was stale (EPIC-010 checklist already marked this `[x]`).

Environment: Arena sandbox (Linux, Node v22.22.3). No Docker — Static + Unit levels only.

Commands executed:
- `npm run typecheck` → PASS (exit 0)
- `npm run test:unit` → PASS (21 files, 76 tests; includes llm-config.test.ts, 7 tests)
- `grep -rl "OPENAI_API_KEY\|OPENAI_BASE_URL\|OPENAI_MODEL" src/` → single match:
  `src/modules/ai-deliverables/llm-config.ts`

Results (criterion → evidence):
- AC1: PASS — grep above returns only `llm-config.ts` (legacy fallback isolated as required).
- AC2: PASS — `.env.example` documents `LLM_*` (9 references) plus vendor presets
  (OpenCode Zen, OpenRouter, Groq, Ollama — lines 47-48).
- AC3: PASS — test "supports legacy OPENAI variables as fallback".
- AC4: PASS — test "configures OpenCode Zen through generic variables"; config reads
  `process.env` only, no OpenCode-specific code path or committed value.
- AC5: PASS — test "treats local Ollama endpoints as configured without a key".
- AC6: PASS — `describeLlmConfigForDiagnostics` (llm-config.ts:147-159) returns exactly
  provider/model/baseUrl/status; test "does not expose the API key in diagnostics".
- AC7: PASS — the 7 tests cover defaults, legacy fallback, precedence, local endpoints,
  diagnostics redaction, and `buildLlmHeaders` (Bearer scheme, keyless scheme, invalid
  `LLM_EXTRA_HEADERS_JSON` rejection).

Limitations:
- Live provider network behavior (429/5xx/timeout fallback, `json_schema`→`json_object`
  retry) was not exercised against real vendors (no credentials, by design); deterministic
  fallback behavior lives in the ai-deliverables unit suite, which is green.
