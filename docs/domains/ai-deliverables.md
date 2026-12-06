# Domain: AI Deliverables & Object Storage

Sources: `modules/ai-deliverables/*`, `modules/storage/*`, `modules/jobs/*`, `docs/guides/LLM-PROVIDERS.md`.

## Generation pipeline

1. `enqueueGenerationJob` validates the payload (Zod) and enqueues on the `deliverables` queue.
2. The worker (`defaultWorker`) drains the queue and calls `processGenerationJob`: prompt composer ->
   provider adapter (or deterministic adapter) -> HTML/PDF renderer -> MinIO upload -> `deliverables` row.
3. Download URLs are presigned (`@aws-sdk/s3-request-presigner`, default 3600s).

## LLM configuration (ISS-108)

OpenAI is one preset. `llm-config.ts` reads `LLM_PROVIDER/BASE_URL/API_KEY/MODEL/TIMEOUT_MS/TEMPERATURE/
RESPONSE_FORMAT/AUTH_SCHEME/EXTRA_HEADERS_JSON`, infers the provider from the URL, and is the **only** module
that reads legacy `OPENAI_*` variables. Local endpoints (Ollama/LM Studio) are configured without a key.

Adapter chain: `json_schema -> json_object` retry on HTTP 400/422 -> Zod validation -> deterministic fallback
on not-configured/429/5xx/timeout/invalid JSON/schema failure. Every fallback logs structured
`{provider, model, baseUrl, reason}` (no API key).

## Limitations

- `json_schema` is a permissive hint, not a strict provider schema; Zod is the real guarantee.
- Lifecycle is manual: `/api/jobs/process` must be scheduled (see `BACKGROUND-JOBS.md`).

## Tests

`tests/unit/ai-deliverables.test.ts` (3), `tests/unit/llm-config.test.ts` (7),
`tests/integration/deliverables.test.ts` (1), `tests/integration/ai-deliverables.test.ts` (1),
`tests/integration/storage.test.ts` (1), `tests/integration/worker-route.test.ts` (1).
