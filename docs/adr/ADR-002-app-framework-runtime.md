# ADR-002: Application Framework and Runtime
- **Status:** Accepted
- **Context:** Need server-side rendering, API routes, streaming, and full Vercel/Node deployment compatibility.
- **Decision:** Next.js 15 (App Router), React 19, TypeScript strict mode, running on Node.js >= 20.
- **Consequences:** Leverage Server Components for zero-bundle rendering and Server Actions/Route Handlers for mutations.
