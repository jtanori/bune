# Commerce Starter

Reusable, production-ready, single-store e-commerce foundation with a
standardized, evidence-driven agent engineering workflow.

- **Architecture:** modular monolith - see `docs/architecture/ARCHITECTURE.md`
- **Stack:** Next.js 15 (App Router), TypeScript (strict), PostgreSQL (Docker
  locally, Neon in production), Drizzle ORM, Better Auth, Stripe / Conekta
  payment adapters, next-intl (en, es-MX)
- **Deployment:** one store per deployment, Vercel-compatible
- **Completion standard:** a feature is Done only with captured evidence -
  see `docs/agent-workflow/VERIFICATION-STANDARD.md`

## Quickstart

Prerequisites: Node >= 20, npm, Docker with the compose plugin.

```bash
./scripts/setup.sh    # idempotent, non-destructive; see below
npm run dev           # http://localhost:3000
