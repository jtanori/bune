# ADR-005: Authorization and Role Model
- **Status:** Accepted
- **Context:** Public registration must never grant administrative access. Administrative operations must be guarded server-side.
- **Decision:** Explicit roles (`customer`, `admin`). Role claims stored in DB and checked via server-side session guards.
- **Consequences:** Server components and actions execute `assertRole("admin")`. Client claims are never trusted.
