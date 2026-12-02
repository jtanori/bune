# ADR-013: Background Jobs and Retries
- **Status:** Accepted
- **Context:** Asynchronous tasks (email delivery, AI generation) require retries and idempotency on serverless/Node.
- **Decision:** Database-backed transactional job queue with exponential backoff and max retry thresholds.
- **Consequences:** Durable execution without requiring external Redis/RabbitMQ infrastructure for the MVP.
