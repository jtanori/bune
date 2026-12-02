# ADR-001: Modular Monolith Architecture
- **Status:** Accepted
- **Context:** Single-store deployments require simplicity and high developer velocity without the operational overhead of microservices.
- **Decision:** Build as a modular monolith where domains are logically segregated in `src/modules/` with strict interface boundaries.
- **Consequences:** All domains run in a single process. Cross-domain queries must use public module interfaces rather than raw table access.
