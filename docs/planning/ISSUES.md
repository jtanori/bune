# Issue Registry & Acceptance Criteria

| Issue ID | Epic | Title | Acceptance Criteria | Verification Level |
|---|---|---|---|---|
| **ADR-001..028** | EPC-01 | Architecture Decision Records | 28 ADRs documented with context, rationale, consequences | Static / Doc |
| **WF-01** | EPC-01 | Workflow Standards & Templates | Verification, Evidence, Issue standards created | Static / Doc |
| **DB-01** | EPC-02 | Drizzle Client & Config | PostgreSQL connection pool with retry & timeout logic | Integration (Real DB) |
| **DB-02** | EPC-02 | Core Schema & Migrations | Users, Products, Orders, Carts, Payments DDL defined | Integration (Real DB) |
| **DB-03** | EPC-02 | Idempotent Seed Script | Seed demo products, admin user, test categories | Integration (Real DB) |
| **AUTH-01** | EPC-03 | Better Auth Core Setup | Email/password registration, login, secure cookies | Integration |
| **AUTH-02** | EPC-03 | RBAC & Route Protection | Admin vs Customer role boundaries enforced server-side | Integration |
| **AUTH-03** | EPC-03 | Administrative MFA | TOTP/MFA challenge required for admin access | Integration |
| **CAT-01** | EPC-04 | Product & Variant Schema | Category-agnostic schema with JSON attributes | Integration |
| **PRC-01** | EPC-04 | Pricing Calculation Engine | Pure integer minor unit totals, tax, discount math | Unit |
| **INV-01** | EPC-04 | Concurrency-Safe Stock | Atomic stock decrement using row-level locking | Integration (Stress) |
| **CRT-01** | EPC-04 | Guest & User Cart Module | Cookie guest cart, DB user cart, login cart merge | Integration |
| **CHK-01** | EPC-05 | Idempotent Checkout Flow | Server-authoritative checkout with idempotency key | Integration |
| **ORD-01** | EPC-05 | Immutable Order Creation | Order line items freeze price, title, SKU at purchase | Integration |
| **PAY-01** | EPC-06 | Payment Adapter Interface | Unified adapter interface for checkout intents | Unit |
| **PAY-02** | EPC-06 | Stripe Provider Adapter | Stripe checkout session creation & webhook verification | Integration (Sandbox) |
| **PAY-03** | EPC-06 | Conekta Provider Adapter | Conekta order creation & webhook verification | Integration (Sandbox) |
| **PAY-04** | EPC-06 | Webhook Idempotency Ledger | `processed_events` table prevents replay attacks | Integration |
| **UI-01** | EPC-07 | Design System Tokens | Accessible color tokens, typography scale, focus styles | Static / Unit |
| **UI-02** | EPC-07 | Storefront Core Pages | Home, Catalog, Product Detail, Cart, Checkout UI | E2E |
| **I18N-01** | EPC-07 | Locale Routing & Catalogs | Full `en` and `es-MX` translation coverage | Unit |
| **ADM-01** | EPC-08 | Admin Dashboard & Orders | Protected admin view for managing products & orders | Integration |
| **NOTIF-01** | EPC-08 | Email Notification Adapter | Transactional email dispatch via Mailpit SMTP | Integration (Mailpit) |
| **DELIV-01** | EPC-09 | AI Deliverables JSON Contract | Input/output JSON schema validation using Zod | Unit |
| **DELIV-02** | EPC-09 | Async Deliverable Job Engine | Durable queue processing with status lifecycle | Integration |
| **E2E-01** | EPC-09 | Playwright E2E Test Suite | Full guest/user purchase & admin lifecycle tests | E2E |
| **SEC-01** | EPC-09 | Security Audit & Triage | Dependency audit resolution (`SEC-001`) & header audit | Security Gate |
| **ISS-156** | EPC-13 | Postgres Row-Level Security | RLS forced on orders/bookings/deliverables/carts/sessions + cross-tenant integration tests | Integration (Real DB) |
| **ISS-157** | EPC-13 | LLM Cost Controls & Prompt-Injection Hardening | Per-order/daily budgets, `max_tokens`, rate limit, cost attribution, delimited customer notes | Unit + Integration |
| **ISS-158** | EPC-13 | Observability: Logging, Errors, Uptime | JSON logger + `x-request-id`, error tracker, `/api/ready` component detail + alerts | Unit + Operational |
| **ISS-159** | EPC-13 | Restore & Rollback Drills | `restore.ts`, rollback drill evidence, N-1 compatibility, release-gate check | Operational Drill |
| **ISS-160** | EPC-13 | Dependency Advisory Remediation | zod 4 / drizzle 0.45 / next 16 / next-intl upgrades; `npm audit --omit=dev` clean | CI (all gates) |
| **ISS-161** | EPC-13 | Nonce CSP & Asset Origins | Remove `unsafe-inline`/`unsafe-eval`, enumerate img/connect hosts | E2E + Manual |
| **ISS-162** | EPC-13 | CDN/Caching Strategy & ISR | Timed + tag revalidation, immutable static assets, image optimization | Integration + Manual |
| **ISS-163** | EPC-13 | Data-Subject Rights (ARCO) | Export, deletion + grace, rectification inbox, retention schedule | Integration + E2E |
| **ISS-164** | EPC-13 | Incident Readiness | Severity model, runbook, status page, on-call, post-incident template | Operational Drill |
| **ISS-165** | EPC-13 | Release-Evidence Hygiene | ANSI-free, provenance-headed, credential-URL-checked evidence; CI Gate 7; `capture-evidence` helper; review rule decided | CI gate + Doc |
| **ISS-166** | EPC-13 | Issue-State Reconciliation | Dry-run/apply state sync; closes Done only, never Verification | Unit + Manual |
| **ISS-167** | EPC-12 | Contact Inbox Persistence (ISS-127 C) | Persist-first contact inbox, real errors, honeypot, Reply-To, `/admin/contact` (migration `0010`) | Integration + E2E |
| **ISS-200** | EPC-014 | Full §3.3 token foundation + generated CSS | Color plus type/spacing/shape/elevation/motion/layout/geometry/density tokens; light/dark + density rules; Tailwind mappings; validation/contrast; no composition flags | Unit + E2E |
| **ISS-201** | EPC-014 | Primitive component library (atoms) | Button/Input/Textarea/Select/Field/Label/Card/Badge/Alert/Spinner/Skeleton/EmptyState/ErrorState; variants/states/a11y; manifest | Unit |
| **ISS-202** | EPC-014 | Migrate auth, owner setup, admin forms to atoms | Zero palette classes in login/register/setup/admin product forms; correct labels/errors/focus; no regression | Unit + E2E |
| **ISS-203** | EPC-014 | Admin surface contracts | `AdminShell`/`AdminTemplate`/`AdminPageHeader`/`DataTable`/`FilterBar`/`EmptyState`; all 28 pages migrate; density switch | Integration + E2E |
| **ISS-204** | EPC-014 | Storefront templates, default screens, slot gaps | 10 default screens extracted; `PromoBar`/`CartDrawer` resolved; every declared slot used or `reserved`; surface contract tests | Unit + E2E |
| **ISS-205** | EPC-014 | Token adoption + density migration (type, space, elevation, motion, layout, component) | Consume the ISS-200 token families; migrate arbitrary values; compact density without markup changes; no visual regression | Unit + Visual |
| **ISS-206** | EPC-014 | Theming prompts + docs rewrite | Six prompts match the standard; `THEMING_SPEC`/`README`/ADR-030 match the code; component catalog | Doc + Static |
| **ISS-207** | EPC-014 | Design-system governance gates | Palette/raw-element/inline-style/manifest/slot/contrast/freshness gates in `verify`; warn→error rollout evidence | CI |
| **ISS-208** | EPC-014 | Config boundary split | `brand`/`policy`/`features`/`navigation` separated; free-shipping single source with F-C03; no behavioural change | Unit + Integration |
| **ISS-210** | EPC-014 | Component catalog + contributor guide + anti-duplication | `COMPONENT-CATALOG.md` generated from `manifest.ts`; `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`; AGENTS/WORKFLOW/issue/PR templates point at the standard; duplicate preflight in review + manifest gate | Doc + Static + CI |
| **ISS-213** ([#125](https://github.com/jtanori/com/issues/125)) | EPC-12 | No per-user session revocation; rejected cookies leave no trace | `revokeUserSessions`/`revokeAllSessions` gated on `users:manage` with audit rows; validation distinguishes missing/unknown/revoked-or-rotated; throttled `security.session_rejected` signal | Unit + Integration |
| **ISS-211** | EPC-12 | Production email gate names a delivering transport (G-S04) | One pure `resolveEmailTransport` shared by runtime + release gate; `EMAIL_PROVIDER` required in prod; Mailpit cannot be selected in prod; `SMTP_*` demoted from required | Unit + Integration |
| **ISS-212** | EPC-12 | `BETTER_AUTH_SECRET` signs sessions (G-S05) | HMAC-signed `v1.<sid>.<mac>` tokens; MAC verified before any query; rotation revokes all sessions; fails closed in prod; legacy tokens gated by `SESSION_TOKEN_LEGACY_ACCEPT` | Unit + Integration |
| **ISS-131** | EPC-12 | Production Legal-Mode Guard & Bootstrap | Production-mode requirement reusing `isProductionClassified` + audited demo acknowledgement + first-owner bootstrap path; new orders only | Integration + E2E + Workflow |
| **ISS-214** ([#129](https://github.com/jtanori/com/issues/129)) | EPC-13 | `format:check` is red on 386 files and never runs in CI | `.prettierignore` for the four generate/append-only blockers; ~343 files reformatted; prettier pinned; gate wired into `verify.sh` + CI in the PR that makes it green; generated paths byte-identical; no test weakened | Static + CI |
| **ISS-215** ([#130](https://github.com/jtanori/com/issues/130)) | EPC-13 | Body sync reports permanent drift on closed issues | Closed issues excluded from `sync-issue-plans`; drift guard unchanged for open issues; `gh`-unavailable path proven not to assume "closed"; one genuine drift line (#125) remains | Unit + Manual |

> **Audit-derived issue numbering (final, re-planned 2026-12-05).**
> `ISS-131` is taken by the legal-mode guard (PR #72), `ISS-156`…`ISS-167` are
> taken by `GLOBAL-AUDIT.md` §14/§17 + the batch plan. The page-audit blocks
> therefore start above them and never reuse a number:
>
> | Block | Range | Source |
> |---|---|---|
> | Global audit (created) | `ISS-156`…`ISS-167` | `GLOBAL-AUDIT.md` §14, §17 |
> | Dashboard remediation | **`ISS-170`…`ISS-179`** | `DASHBOARD-AUDIT.md` §14 |
> | Account remediation | **`ISS-180`…`ISS-189`** | `ACCOUNT-AUDIT.md` §10 |
> | Storefront remediation | **`ISS-190`…`ISS-199`** | `STOREFRONT-AUDIT.md` §7 |
> | Design system | **`ISS-200`…`ISS-210`** | `DESIGN-SYSTEM-AUDIT.md` §6 |
> | Unallocated | `ISS-216+` | new findings (`ISS-214`/`ISS-215` taken 2026-12-06) |
>
> **Tooling findings filed 2026-12-06 (while landing ISS-166 / PR #128):**
> `ISS-214` (format gate that never ran) and `ISS-215` (body sync blocking on
> closed issues). Both were found by fixing the tracker rather than by an audit:
> one gate and one script were describing work nobody could act on. Neither
> blocks ISS-202.
>
> **G-S findings filed 2026-12-06:** `ISS-211` [#118](https://github.com/jtanori/com/issues/118)
> (G-S04, production email gate) and `ISS-212` [#119](https://github.com/jtanori/com/issues/119)
> (G-S05, `BETTER_AUTH_SECRET` unread). Both were opened without a spec file, so
> `issues:state` and `sync-issue-plans` could not see them; both now have one, and
> both scripts report untracked open issues instead of skipping them silently.
>
> Stable references remain the in-document IDs (`C-01`, `U-C01`, `F-C01`,
> `G-###`). The `ISS-` number is only the tracker handle — quote the document
> ID in commits and PRs so a renumber never breaks a cross-reference.
> `scripts/sync-issue-state.ts` enforces one spec file per `ISS-` number.
>
> **Design-system GitHub handles (filed 2026-12-06):** `ISS-200` [#106](https://github.com/jtanori/com/issues/106),
> `ISS-201` [#107](https://github.com/jtanori/com/issues/107), `ISS-202` [#108](https://github.com/jtanori/com/issues/108),
> `ISS-203` [#109](https://github.com/jtanori/com/issues/109), `ISS-204` [#110](https://github.com/jtanori/com/issues/110),
> `ISS-205` [#111](https://github.com/jtanori/com/issues/111), `ISS-206` [#112](https://github.com/jtanori/com/issues/112),
> `ISS-207` [#113](https://github.com/jtanori/com/issues/113), `ISS-208` [#114](https://github.com/jtanori/com/issues/114),
> `ISS-210` [#115](https://github.com/jtanori/com/issues/115). `ISS-209` remains unallocated (visual regression).
