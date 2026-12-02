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
