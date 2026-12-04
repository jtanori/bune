# ADR-005: Authorization and Role Model

- **Status:** Accepted
- **Context:** Public registration must never grant administrative access. Administrative operations must be guarded server-side.
- **Decision:** Explicit roles (`customer`, `collaborator`, `admin`, `owner`). Role claims stored in DB and checked via server-side session guards. The actor's role is always resolved from the authenticated session joined to `users`; it is never accepted from a request body, form field, cookie payload, header, JWT claim, or client state. The only role-like value accepted from a form is the target role in user management, which is validated against an allowlist and the actor's capabilities. `owner` is the only role with `legal:manage` and `owners:manage`; only an owner may assign/revoke owner, and the last active owner cannot be demoted or deactivated.
- **Consequences:** Server components and actions execute capability/role guards (`assertCan`, `assertStaff`, `assertRole`). Client claims are never trusted. Admin UI visibility is convenience only; every server action and route handler re-checks authorization. Adding a role requires auditing hard-coded role checks.
