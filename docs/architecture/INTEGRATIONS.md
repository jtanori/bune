# Integrations Registry & State Machine

## Integration States
Every external integration must report one of three explicit states:
1. `ok`: Configured, authenticated, and operational.
2. `not_configured`: Required environment variables are empty or missing.
3. `fail`: Configured credentials failed authentication or network error.

---

## Service Registry

| Provider | Purpose | Local Adapter | Production Target | Environment Variables |
|---|---|---|---|---|
| **PostgreSQL** | Primary Database | Docker (`localhost:5433`) | Neon PostgreSQL | `DATABASE_URL` |
| **Mailpit / SMTP** | Transactional Email | Docker (`localhost:1026`) | Resend / SendGrid | `EMAIL_PROVIDER`, `SMTP_HOST`, `SMTP_PORT` |
| **MinIO / S3** | Object Storage | Docker (`localhost:9002`) | AWS S3 / Cloudflare R2 | `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` |
| **Stripe** | Payment Processor | Mock / Sandbox | Stripe Production | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |
| **Conekta** | Payment Processor | Mock / Sandbox | Conekta Production | `CONEKTA_PRIVATE_KEY`, `CONEKTA_WEBHOOK_SECRET` |
| **OpenAI / Anthropic** | AI Deliverables | Deterministic Test Provider | Real LLM Provider | `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` |
