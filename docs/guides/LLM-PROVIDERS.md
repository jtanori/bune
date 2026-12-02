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

| Provider | `LLM_BASE_URL` | Key |
|---|---|---|
| OpenAI | https://api.openai.com/v1 | required |
| OpenCode Zen | https://opencode.ai/zen/v1 | required |
| OpenRouter | https://openrouter.ai/api/v1 | required |
| Groq | https://api.groq.com/openai/v1 | required |
| Together | https://api.together.xyz/v1 | required |
| Mistral | https://api.mistral.ai/v1 | required |
| Ollama | http://localhost:11434/v1 | none |
| LM Studio | http://localhost:1234/v1 | none |

OpenCode model discovery:

```bash
curl -s https://opencode.ai/zen/v1/models -H "Authorization: Bearer $LLM_API_KEY"
```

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
- Fallback to the deterministic generator is unconditional (not-configured, 429, 5xx, timeout,
  invalid JSON, schema failure). Each fallback emits a structured JSON warning with provider,
  model, base URL and reason so quality drops are visible in logs; a fail-loudly flag is
  intentionally not implemented yet.
- The cron trigger for booking maintenance is a deployment responsibility (see
  `docs/guides/BACKGROUND-JOBS.md`); local Mailpit delivery is not a production email provider.
