# ADR-003: Database and Data-Access Strategy

- **Status:** Accepted
- **Context:** Need strong type safety, explicit migrations, lightweight SQL abstraction, and Neon/PostgreSQL support.
- **Decision:** Drizzle ORM with `postgres.js` driver. Schema defined in TypeScript; migrations generated via `drizzle-kit`.
- **Neon/Vercel update (2026-12-04, ISS-123):** Use Neon's pooled connection string (`-pooler`) for application traffic and the direct connection string (`DATABASE_URL_UNPOOLED`) for migrations and administrative scripts. On Vercel, cap the per-instance pool at 1-2 connections, initialize the client at module scope, and set `prepare: false` behind the transaction-mode pooler. Rely on `sslmode=require`; do not disable certificate verification. `@neondatabase/serverless` is not required while Vercel Fluid compute supports TCP.
- **Consequences:** Direct SQL control when doing row-level locking (`FOR UPDATE`); minimal runtime overhead compared to heavy ORMs. Pooled and direct URLs are separate deployment concerns; a pooled URL used for migrations is a configuration error.

- **Security update (2026-12-09, proposed):** release URL validation now requires `sslmode=verify-full&sslrootcert=system` rather than treating `require` as certificate verification. Runtime and migration usernames must differ. Configuration checks do not replace provider-specific certificate, role, grant and pooler verification.
