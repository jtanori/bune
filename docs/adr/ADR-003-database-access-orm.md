# ADR-003: Database and Data-Access Strategy
- **Status:** Accepted
- **Context:** Need strong type safety, explicit migrations, lightweight SQL abstraction, and Neon/PostgreSQL support.
- **Decision:** Drizzle ORM with `postgres.js` driver. Schema defined in TypeScript; migrations generated via `drizzle-kit`.
- **Consequences:** Direct SQL control when doing row-level locking (`FOR UPDATE`); minimal runtime overhead compared to heavy ORMs.
