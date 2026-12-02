# ADR-015: API Contracts and Validation
- **Status:** Accepted
- **Context:** Input validation is essential to prevent injection, malformed data, and unexpected errors.
- **Decision:** Use Zod schemas at all trust boundaries (API route handlers, Server Actions, webhook payloads).
- **Consequences:** Type inference matches runtime validation; unvalidated input is rejected before business logic executes.
