# Commerce Starter

Reusable, production-ready, single-store e-commerce foundation with a
standardized, evidence-driven agent engineering workflow.

- Architecture: modular monolith (see `docs/architecture/ARCHITECTURE.md`)
- Stack: Next.js 15 (App Router) · TypeScript · PostgreSQL + Drizzle · Better Auth · Stripe/Conekta
- Deployment: one store per deployment, Vercel-compatible

## Quickstart

Prerequisites: Node >= 20, npm, Docker with the compose plugin.

```bash
./scripts/setup.sh   # idempotent, non-destructive
npm run dev          # http://localhost:3000
