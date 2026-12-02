# ADR-026: Generated Deliverables Module Architecture
- **Status:** Accepted
- **Context:** Fulfilling AI-generated digital products (reports, plans) requires structured JSON contracts and async execution.
- **Decision:** Engineer-defined Zod input/output schemas, deterministic request composers, async job queue, and HTML/PDF renderers.
- **Consequences:** Prevents hallucinated or malformed AI output from reaching customers; admin UI cannot run arbitrary unverified prompts.
