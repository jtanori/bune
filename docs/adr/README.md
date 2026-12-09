# Architecture Decision Records (ADRs)

All foundational technical choices are recorded here. Status values: `Proposed`, `Accepted`, `Superseded`, `Deprecated`.

| ADR                                                                       | Title                                                                 | Status                                                                    |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| [ADR-001](./ADR-001-modular-monolith.md)                                  | Modular monolith architecture                                         | Accepted                                                                  |
| [ADR-002](./ADR-002-app-framework-runtime.md)                             | Application framework and runtime                                     | Accepted                                                                  |
| [ADR-003](./ADR-003-database-access-orm.md)                               | Database and data-access strategy                                     | Accepted                                                                  |
| [ADR-004](./ADR-004-authentication-model.md)                              | Authentication deployment model (Better Auth)                         | Accepted                                                                  |
| [ADR-005](./ADR-005-authorization-rbac.md)                                | Authorization and role model                                          | Accepted                                                                  |
| [ADR-006](./ADR-006-catalog-product-model.md)                             | Product and catalog model                                             | Accepted                                                                  |
| [ADR-007](./ADR-007-money-pricing-representation.md)                      | Money and pricing representation                                      | Accepted                                                                  |
| [ADR-008](./ADR-008-cart-guest-checkout.md)                               | Cart and guest checkout                                               | Accepted                                                                  |
| [ADR-009](./ADR-009-order-lifecycle-snapshots.md)                         | Order lifecycle and snapshots                                         | Accepted                                                                  |
| [ADR-010](./ADR-010-payment-provider-abstraction.md)                      | Payment provider abstraction                                          | Accepted                                                                  |
| [ADR-011](./ADR-011-inventory-consistency.md)                             | Inventory consistency & concurrency                                   | Accepted                                                                  |
| [ADR-012](./ADR-012-fulfillment-architecture.md)                          | Fulfillment architecture                                              | Accepted                                                                  |
| [ADR-013](./ADR-013-background-jobs-retries.md)                           | Background jobs and retries                                           | Accepted                                                                  |
| [ADR-014](./ADR-014-object-storage.md)                                    | Object storage adapter                                                | Accepted                                                                  |
| [ADR-015](./ADR-015-api-contracts-validation.md)                          | API contracts and validation                                          | Accepted                                                                  |
| [ADR-016](./ADR-016-design-tokens-theme.md)                               | Design tokens and theme architecture                                  | Accepted; ADR-034 **proposes** an amendment (vocabulary + "don't edit `globals.css`"), effective only if ADR-034 is accepted |
| [ADR-017](./ADR-017-internationalization.md)                              | Internationalization (i18n)                                           | Accepted                                                                  |
| [ADR-018](./ADR-018-content-management.md)                                | Content management for legal/info pages                               | Superseded by ADR-032 for legal documents; valid for informational pages  |
| [ADR-019](./ADR-019-testing-evidence-standards.md)                        | Testing and evidence standards                                        | Accepted                                                                  |
| [ADR-020](./ADR-020-local-dev-architecture.md)                            | Local development architecture                                        | Accepted                                                                  |
| [ADR-021](./ADR-021-cicd-deployment.md)                                   | CI/CD and deployment strategy                                         | Accepted                                                                  |
| [ADR-022](./ADR-022-observability.md)                                     | Observability and structured logging                                  | Accepted                                                                  |
| [ADR-023](./ADR-023-security-privacy.md)                                  | Security and privacy controls                                         | Accepted                                                                  |
| [ADR-024](./ADR-024-seo-structured-data.md)                               | SEO and structured data                                               | Accepted                                                                  |
| [ADR-025](./ADR-025-optional-modules.md)                                  | Optional modules & extension contracts                                | Accepted                                                                  |
| [ADR-026](./ADR-026-generated-deliverables.md)                            | Generated deliverables module architecture                            | Accepted                                                                  |
| [ADR-027](./ADR-027-agent-planning-workflow.md)                           | Agent planning & issue management                                     | Accepted                                                                  |
| [ADR-028](./ADR-028-verification-reporting-gates.md)                      | Verification reporting & completion gates                             | Accepted                                                                  |
| [ADR-029](./ADR-029-database-migration-workflow.md)                       | Database migration workflow                                           | Accepted                                                                  |
| [ADR-030](./ADR-030-continuous-documentation-sync.md)                     | Continuous documentation synchronization standard                     | Accepted                                                                  |
| [ADR-031](./ADR-031-headless-api-and-spec-contract.md)                    | Headless HTTP API and self-describing spec contract                   | Accepted                                                                  |
| [ADR-032](./ADR-032-legal-data-model-owner-governance.md)                 | Legal data model, owner governance, and compliance release gate       | Proposed                                                                  |
| [ADR-033](./ADR-033-tracker-lifecycle-and-audit-provenance.md)            | Issue lifecycle, tracker scope, audit provenance                      | Accepted — §1–2 superseded by ADR-037                                     |
| [ADR-034](./ADR-034-component-surface-token-architecture.md)              | Component, surface, and token architecture (amends ADR-016)           | Proposed — architecture implemented (ISS-200/201/203–210); migration ISS-204 and token adoption ISS-205 remain open, and formal acceptance is the design-system owner's |
| [ADR-035](./ADR-035-settings-classification-and-runtime-configuration.md) | Settings classification, runtime configuration, and secret boundaries | Accepted                                                                  |
| [ADR-036](./ADR-036-email-transport-selection.md)                         | Email transport selection is one pure function                        | Accepted                                                                  |
| [ADR-037](./ADR-037-tracker-is-an-authoring-tool.md)                      | The tracker is an authoring tool; GitHub is the system of record      | Accepted                                                                  |
| [ADR-038](./ADR-038-auth-containment-linearization.md)                   | Auth containment linearization for session revocation                 | Proposed                                                                  |
| [ADR-039](./ADR-039-admin-pagination-work-bound.md)                      | Bounded-offset admin pagination with measured browse indexes          | Accepted                                                                  |
| [ADR-040](./ADR-040-next16-security-upgrade.md) | Next.js and next-intl security upgrade | Accepted — verified by full CI on #163; production advisories resolved |
| [ADR-041](./ADR-041-nonce-based-csp.md) | Nonce-based Content Security Policy | Proposed — implemented and CI-verified 2026-12-09; owner acceptance pending |
| [ADR-042](./ADR-042-status-page-reports-facts.md) | The status page reports facts, not incidents | Accepted |

## Design-system documents

ADR-034 is the decision; it does not restate the rules. Use these in order:

| Document | Role |
|---|---|
| [`docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`](../guides/DESIGN-SYSTEM-CONTRIBUTING.md) | Start here for any UI change: layer model, no-duplicate preflight, recipes |
| [`docs/specs/DESIGN-SYSTEM_SPEC.md`](../specs/DESIGN-SYSTEM_SPEC.md) | Normative token/component/surface standard (§3 tokens, §4 components, §5 surfaces) |
| [`docs/specs/COMPONENT-CATALOG.md`](../specs/COMPONENT-CATALOG.md) | Generated inventory of record (`npm run catalog:build` from `src/components/ui/manifest.ts`) — never hand-edited |
| [`docs/specs/THEMING_SPEC.md`](../specs/THEMING_SPEC.md) | Layer model, runtime/preset/pack workflow, and the **shipped** screen/slot status |
| [`docs/planning/DESIGN-SYSTEM-AUDIT.md`](../planning/DESIGN-SYSTEM-AUDIT.md) | DS-* findings, evidence, roadmap, and dated implementation addenda |
| [`docs/prompts/`](../prompts/) | Six runnable agent prompts (theme extraction/import, screens step 1/2, component build, audit) |

Status vocabulary used by the design-system documents: `Done` (with evidence), `Implemented
(unverified)`, `Failed`, `Blocked`, and `Open work`. "Documented" is not a status; a spec describes
the contract, and the shipped state is recorded in `THEMING_SPEC.md` §1.1 and the audit addenda.
