# ADR-020: Local Development Architecture
- **Status:** Accepted
- **Context:** Developers need one-command setup without port collisions or destructive defaults.
- **Decision:** Docker Compose for local PostgreSQL (5433), Mailpit (1026/8026), and MinIO (9002/9003) + idempotent `setup.sh`.
- **Consequences:** Repeatable local environment with automated health checks via `scripts/doctor.sh`.
