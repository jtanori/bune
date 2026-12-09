# Generic LLM Provider Configuration

Commerce Starter talks to any OpenAI-compatible `/chat/completions` endpoint. OpenAI is one preset.

## Core variables

```bash
LLM_PROVIDER=            # openai | opencode | openrouter | groq | together | mistral | ollama | custom
LLM_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=
LLM_MODEL=gpt-4o-mini
LLM_TIMEOUT_MS=30000
LLM_TEMPERATURE=0.3
LLM_RESPONSE_FORMAT=auto # auto | json_schema | json_object | none
LLM_AUTH_SCHEME=bearer   # bearer | api-key | none
LLM_EXTRA_HEADERS_JSON=
```

Provider is inferred from the base URL when `LLM_PROVIDER` is unset. Legacy `OPENAI_*`
variables still work for one migration cycle; `LLM_*` wins.

## Presets

| Provider     | `LLM_BASE_URL`                 | Key      |
| ------------ | ------------------------------ | -------- |
| OpenAI       | https://api.openai.com/v1      | required |
| OpenCode Zen | https://opencode.ai/zen/v1     | required |
| OpenRouter   | https://openrouter.ai/api/v1   | required |
| Groq         | https://api.groq.com/openai/v1 | required |
| Together     | https://api.together.xyz/v1    | required |
| Mistral      | https://api.mistral.ai/v1      | required |
| Ollama       | http://localhost:11434/v1      | none     |
| LM Studio    | http://localhost:1234/v1       | none     |

OpenCode model discovery:

```bash
curl -s https://opencode.ai/zen/v1/models -H "Authorization: Bearer $LLM_API_KEY"
```

## Cost controls (ISS-157)

```bash
LLM_DAILY_TOKEN_BUDGET=      # tokens per UTC day; empty = uncapped (release audit warns)
LLM_MAX_TOKENS_PER_ORDER=8000
LLM_MAX_COMPLETION_TOKENS=2000   # sent as max_tokens on every request
LLM_COST_ALERT_PCT=80
```

Before a generation calls the provider, `processGenerationJob` estimates the request
(prompt tokens + max completion) and compares it with the order's attributed tokens and the
day's total. Over budget ⇒ the job fails with `skipped_budget: order_budget|daily_budget`, no
file is produced, a `skipped` row records why, and the admin retry button refuses to re-enqueue
it. One `admin_audit_log` row (`llm_cost_alert`) is written per UTC day when usage crosses
`LLM_COST_ALERT_PCT` of the daily budget.

`/[locale]/admin/llm-costs` shows today/7d/30d tokens and USD, the budget bar, the top spenders
and the effective caps. Per-model prices live in `modules/ai-deliverables/cost-controls.ts`
(`DEFAULT_MODEL_PRICING`); an unlisted model is priced at the conservative
`DEFAULT_UNKNOWN_MODEL_PRICING` so spend is never under-reported. Add a row there when you add a
model.

Customer notes are capped at 500 characters, inspected for injection markers, and wrapped in a
`<customer_notes>` data region. A note that tries to break out or override instructions is
dropped and audited (`prompt_injection_suspected`) rather than forwarded.

## Compatibility

`auto` mode tries `json_schema`, retries `json_object` on HTTP 400/422, validates with Zod,
then falls back to the deterministic generator on 429/5xx/timeout/invalid JSON/schema failure.

## Known limitations

- `json_schema` mode sends a permissive object schema, not a strict one. Zod validation of the
  response is the structural guarantee; strict provider schemas (`additionalProperties: false`,
  all fields required) are not generated. Add `zod-to-json-schema` (and an ADR for the dependency)
  only when a target provider requires it.
- Generation temperature defaults to **0.3**, matching the shipped adapter behaviour. Change it
  only alongside an output-quality evaluation.
- Budget arithmetic is a heuristic: prompt tokens are estimated at 4 characters per token, and the
  provider's reported completion tokens are what get attributed once the call succeeds.
- Fallback to the deterministic generator is unconditional (not-configured, 429, 5xx, timeout,
  invalid JSON, schema failure). Each fallback emits a structured JSON warning with provider,
  model, base URL and a secret-scrubbed reason, the deliverable records
  `metadata.generator="deterministic-fallback"`, and the customer UI labels the file
  "Generated from template". A fail-loudly flag is intentionally not implemented yet.
- The cron trigger for booking maintenance is a deployment responsibility (see
  `docs/guides/BACKGROUND-JOBS.md`); local Mailpit delivery is not a production email provider.

Fallback diagnostics retain a fixed failure category or HTTP status only, not provider response bodies or endpoint URLs.
