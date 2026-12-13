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

| Provider                | `LLM_BASE_URL`                       | Key      |
| ----------------------- | ------------------------------------ | -------- |
| OpenAI                  | https://api.openai.com/v1            | required |
| OpenCode Zen            | https://opencode.ai/zen/v1           | required |
| OpenRouter              | https://openrouter.ai/api/v1         | required |
| Groq                    | https://api.groq.com/openai/v1       | required |
| Together                | https://api.together.xyz/v1          | required |
| Mistral                 | https://api.mistral.ai/v1            | required |
| Ollama                  | http://localhost:11434/v1            | none     |
| LM Studio               | http://localhost:1234/v1             | none     |
| Ollama (Docker Desktop) | http://host.docker.internal:11434/v1 | none     |

### Running without a key (ISS-229)

A provider may run without `LLM_API_KEY` only when the **parsed host** of
`LLM_BASE_URL` is one of `localhost`, `127.0.0.1`, `::1` (also written `[::1]`) or
`host.docker.internal`. The rule lives in one place,
`src/modules/ai-deliverables/local-endpoint.ts`, and the module policy, the adapter,
the readiness probe and the release audit all call it. They do not all read the same
_configuration_, though: policy and generation use the admin-resolved config, while
`/api/ready` reads the environment only (ADR-044 - a health gate must not acquire the
settings pool) and the release audit reads the promoted environment. With a provider
configured only in admin, `/api/ready` reports `not_configured` while generation works;
ask `/admin/llm-costs` what the runtime is using.

Redirects are not followed (`redirect: "error"`). The keyless exemption is decided from
the URL you configured, and a followed redirect would re-send the prompt body and your
credential to whatever destination the provider names - which would make the exemption a
way out of the endpoint you chose. A provider answering 307/308 is a configuration
problem, and the call falls back to template output with `provider request or response
failed`.

### Cleartext endpoints are refused when a key is attached

A **remote** `http://` endpoint is refused while `LLM_API_KEY` (or the legacy
`OPENAI_API_KEY`) is set: the request is not made, and the deliverable falls back with
`provider refused: cleartext_credential`. Otherwise the key would travel in the
`Authorization` header in cleartext, because `llm.baseUrl` is validated only as a URL and
`.url()` accepts `http://`.

The rule is deliberately narrow:

| Configuration                                                                 | Result                                                                                              |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `https://` remote + key                                                       | allowed                                                                                             |
| `http://` remote + key                                                        | **refused** — nothing is sent                                                                       |
| `http://localhost:…` (or another `LOCAL_PROVIDER_HOSTS` entry), key or no key | allowed                                                                                             |
| `http://` remote **without** a key                                            | not refused by this rule; there is no credential to expose, and the provider is unconfigured anyway |

Local HTTP is unaffected because the traffic never leaves the machine, which is why the
Ollama, LM Studio and Docker-Desktop rows above keep working over `http://`. Prefer
`https://` for anything remote: the refusal is a safety net, not a deployment strategy.

`LLM_AUTH_SCHEME` and `LLM_EXTRA_HEADERS_JSON` do not affect whether a provider counts as
configured. That decision is `Boolean(apiKey) || isLocal` and nothing else, which is what
the adapter has always applied; `authScheme` only controls which header the request
carries. So `none` with a key still counts as configured even though the key is not sent,
and a self-hosted endpoint that authenticates through an extra `Authorization` header
needs no special case. Narrowing the rule to account for either variable was attempted,
broke configurations that work today, and was reverted.

What that means in practice:

- It is an **exact host match** after normalisation (lower-cased, brackets and one
  trailing dot removed). `https://localhost.evil.example.com/v1`,
  `http://localhost@evil.example.com/v1` and `https://api.example.com/localhost/v1`
  are **remote** and require a key. The old substring check called the first two
  local and then called a public host anonymously.
- `LLM_PROVIDER=ollama` does **not** grant a keyless call on a remote URL. Only the
  host does; the label is free text.
- Not local, deliberately: `127.0.0.2` and the rest of `127.0.0.0/8`, `0.0.0.0`,
  `[::ffff:127.0.0.1]`, `gateway.docker.internal`, `host.containers.internal`.
- `host.docker.internal` resolves under Docker Desktop (and Colima). On a plain
  Linux Docker host it does not exist unless the container was started with
  `--add-host=host.docker.internal=host-gateway`; a wrong name is a DNS failure, and
  a DNS failure is a **deterministic fallback**, not a crash.

A keyless provider is a supported local and self-hosted arrangement, and promotion is
narrower than "it is local":

- `localhost`, `127.0.0.1`, `0.0.0.0` and `[::1]` are **rejected** by
  `npm run env:push:vercel` (`env:push:github` / `env:push:all`; there is no bare
  `env:push` script) — the promotion guard in `scripts/deploy/push-env.ts` refuses them.
- `host.docker.internal` is **not** rejected. The guard's pattern does not cover it, so a
  keyless URL for that host survives validation and is written on `--apply`, subject to
  the release audit's `llm-local-provider` warning. Inside a container it resolves to the
  Docker host, which on a managed platform is not your provider.

So do not assume the push refuses every local endpoint: promote a keyless provider
deliberately, check the `llm-local-provider` warning in the release report, and prefer
setting it in the platform dashboard where the value is visible to a reviewer.

Which variable makes the warning appear: the standalone release audit
(`npm run audit:release` and CI) reads **`LLM_BASE_URL`** from the environment it runs in.
`PROD_LLM_BASE_URL` is the preflight mapping (`scripts/deploy/preflight.ts`) — it feeds
the pre-deploy check, not this audit — so a warning you expected and did not get usually
means the value was never in the audit's own environment.

OpenCode model discovery:

```bash
curl -s https://opencode.ai/zen/v1/models -H "Authorization: Bearer $LLM_API_KEY"
```

### Precedence (ADR-035)

`llm.*` settings resolve **stored admin value > environment variable > built-in
default**. The environment variable seeds the admin configuration; it does not
override it. `LLM_API_KEY` is the exception: a secret stays in the environment and
is never stored.

`LLM_API_KEY` and the legacy `OPENAI_API_KEY` are both honoured by the resolver, so
the policy and the adapter agree about which deployments are configured.

## Cost controls (ISS-157)

```bash
LLM_DAILY_TOKEN_BUDGET=      # tokens per UTC day; empty = uncapped (release audit warns)
                             # a STORED 0 stays uncapped even when this is set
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
- **The cost alert is not emailed.** `LLM_ALERT_EMAIL` (admin: _Cost alert email_) is
  stored and promoted, but nothing reads it: the once-per-day alert is one
  `admin_audit_log` row (`llm_cost_alert`) plus a `console.warn` line. No email is sent,
  whatever the field holds. The setting's label and help text say so; see
  `docs/operations/SETTINGS-MATRIX.md` §6.4b. Do not treat the field as alerting until
  the wiring lands.

Fallback diagnostics retain a fixed failure category or HTTP status only, not provider response bodies or endpoint URLs.
