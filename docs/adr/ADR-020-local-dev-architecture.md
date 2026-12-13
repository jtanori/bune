# ADR-020: Local Development Architecture
- **Status:** Accepted
- **Context:** Developers need one-command setup without port collisions or destructive defaults.
- **Decision:** Docker Compose for local PostgreSQL 16 on host port **5434**, database `commerce_bune`, volume `bune-pgdata` (isolated from the upstream `commerce`/5433 stack), Mailpit (1026/8026), and MinIO (9002/9003) + idempotent `setup.sh`.
- **Consequences:** Repeatable local environment with automated health checks via `scripts/doctor.sh`; the fork’s database can be reset or migrated without touching the upstream local database.
