# ISS-223 — `seo.*` settings group and template variables

**Severity:** M · **Release:** R2 · **Epic:** EPIC-015
**Register row:** [`ISS-223`](../SEO-ISSUE-REGISTER.md) · **Audit:** `F-SEO-ADM02`, `F-SEO18`
**Plan status:** reviewed

---

## 1. Goal

Site-wide SEO defaults (title template, description template, default OG image,
organization identity, sitemap toggle) are operator-editable, resolved at
request time, and every change is audit-logged.

## 2. Current state

- `src/modules/settings/registry.ts` holds **55 keys**; `grep -c 'seo\.'` → **0**.
- Three homes exist (`secret`, `config-var`, `admin-setting`) with a documented
  classification rule (`ADR-035`, `docs/operations/SETTINGS-MATRIX.md`).
- Every admin setting needs two entries in `src/modules/settings/copy.ts`
  (`SETTING_COPY_KEYS`), because the i18n scanner rejects dynamic keys —
  `tests/unit/settings-registry.test.ts` fails if the map drifts.
- `scripts/check-settings-audit.ts` is a **gate**: an unclassified env read, a
  registry var missing from either `.env` template, or missing copy keys fails it.
- Settings changes write `adminAuditLog` rows (`src/modules/settings/service.ts:198`).
- `siteUrl()` (`src/modules/seo/site-url.ts`) is the single origin source;
  `buildPageMetadata` (`src/modules/seo/metadata.ts`) has **no** title template
  (`F-SEO07` lists this as a companion, handled in `ISS-222`).

## 3. Constraints

- **`ADR-035`** — anything an operator might change on a Tuesday is an
  `admin-setting`; env supplies the _default_, the DB wins, every change audited.
  These are policy, not credentials and not deployment identity.
- **`ADR-034`** — registry stores **copy keys**, never English prose; keys must
  be flat and dot-free (`llmModelLabel`, not `seo.title.label`).
- **Money and pricing stay server-authoritative.** A `{price}` variable reads
  the same value the buy box renders — see `ISS-233`.
- **No recursive templates.** A template referencing its own output must fail
  validation, not loop.
- **`ISS-221` first** — the resolver's `template` seam is what consumes these.

## 4. Design

**Decision 1 — which settings.** Kept deliberately small; each is a decision an
operator might legitimately change:

| Key                       | Type           | Default             | Rationale                                                                      |
| ------------------------- | -------------- | ------------------- | ------------------------------------------------------------------------------ |
| `seo.titleTemplate`       | string         | `{name} \| {brand}` | The `F-SEO07` template, now operator-owned                                     |
| `seo.descriptionTemplate` | string \| null | `null`              | No template = use the entity description; forcing one is worse than absent     |
| `seo.defaultOgImageUrl`   | string \| null | `null`              | Consumed by `ISS-225`                                                          |
| `seo.organizationName`    | string         | `{brand}`           | Consumed by `ISS-222`                                                          |
| `seo.organizationLogoUrl` | string \| null | `null`              | Consumed by `ISS-222` (which does **not** generate it — `ISS-225` owns images) |
| `seo.sitemapEnabled`      | boolean        | `true`              | Safety valve for a maintenance window                                          |

Rejected: `seo.defaultDescription` as free text — it would be emitted on every
page that has no description, which is duplicate boilerplate Google discards.
A template or nothing is the honest choice.

**Decision 2 — variables.** A closed allowlist, validated at save:

| Variable         | Source                           | Available on          |
| ---------------- | -------------------------------- | --------------------- |
| `{name}`         | product/category/page title      | all                   |
| `{brand}`        | `brandConfig.name`               | all                   |
| `{category}`     | product's category name          | product               |
| `{price}`        | formatted variant price          | product               |
| `{savePct}`      | derived from compare-at vs price | product, when on sale |
| `{sku}`          | first active variant             | product               |
| `{availability}` | in stock / out of stock          | product               |
| `{year}`         | current year                     | all                   |

Unknown variables, or a variable not available for the entity, **fail at save
time** — never silently at render time. `{year}` is allowed because "sale
2026" copy is real; it is resolved per request, so it never goes stale.

**Decision 3 — resolution is a pure function.**

```ts
// src/modules/seo/template.ts
export function renderTemplate(
  template: string,
  ctx: Record<SeoVariable, string | null>,
): { value: string; missing: SeoVariable[] };
```

`missing` is reported, not thrown, at render time; the admin validator uses
`missing` to block a save. Two call sites, one rule.

**Decision 4 — settings plumbing is mandatory, not optional.** Adding six keys
means: six registry entries, six copy-key pairs, six `messages` entries in each
locale, six `.env.example` lines with defaults. The settings gate will reject a
partial job, which is the point.

## 5. Steps

| #   | Step                                                                                                       | Files                                                       | Done when                                                  |
| --- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------- |
| 1   | Six `AdminSettingDefinition` entries (`tier: "business"`, `home: "admin-setting"`, zod schema, `fallback`) | `src/modules/settings/registry.ts`                          | `adminSettingsByTier("business")` includes them            |
| 2   | Six label/help key pairs, flat and dot-free                                                                | `src/modules/settings/copy.ts` + `messages/{en,es-MX}.json` | Scanner green                                              |
| 3   | Env defaults documented                                                                                    | `.env.example`, `.env.production.example`                   | `check-settings-audit` green                               |
| 4   | `renderTemplate` + `SeoVariable` allowlist, pure                                                           | `src/modules/seo/template.ts` (new)                         | Unit tests: all variables, unknown, unavailable-for-entity |
| 5   | Settings page renders the group                                                                            | `admin/settings/configuration/page.tsx`                     | Group appears under Business tier                          |
| 6   | Validate on save: unknown variable, recursive self-reference, oversize                                     | `src/app/actions/settings.ts` + `registry` schemas          | Four rejection tests                                       |
| 7   | Wire `titleTemplate` into the resolver seam from `ISS-221`                                                 | `src/modules/seo/resolve.ts`                                | Manual → template → built-in observed in the UI            |

## 6. Step evaluation against §1

- Steps 1–3 are the _capability_: without all three the settings gate fails,
  and a half-registered setting is worse than none (it is undeclared drift).
- Step 4 makes the template safe. A naive `String.replace` loop over `{name}`
  would resolve `{name}` inside operator-typed text and allow injection of
  unresolved braces; the allowlist prevents both.
- Step 6 is the guardrail that turns "we support variables" into "we cannot
  store a broken one".
- Step 7 is the only step that changes page output — and it depends on
  `ISS-221`'s seam existing, which is why the release ordering is R2.

## 7. Edge cases

| Case                                            | Handling                                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Template with no variables (`"Acme Store"`)     | Valid; every page gets the same title — the duplicate-title detector (`ISS-221`/report) flags it |
| Template referencing `{price}` on the home page | Rejected at save: unavailable for that entity (validated per entity type)                        |
| Empty template string                           | Normalizes to the built-in default, never an empty title                                         |
| Template longer than 120 chars after render     | Renders (it is a hint) but the admin warns; never truncated silently                             |
| Operator sets `{name}                           | {brand}` twice                                                                                   | Duplicate detection warns, does not block |
| Setting change while a request is in flight     | Next request sees the new value; `revalidatePath` is not needed because the route is dynamic     |
| `seo.sitemapEnabled=false`                      | `/sitemap.xml` returns an empty valid urlset (not a 404), so crawlers de-index cleanly           |
| `{year}` computed in UTC vs operator timezone   | UTC, consistent with the rest of the codebase; documented                                        |

## 8. Test plan

| Level | File                                             | Asserts                                                |
| ----- | ------------------------------------------------ | ------------------------------------------------------ |
| Unit  | `tests/unit/seo-template.test.ts` (new)          | Every variable; unknown; entity-unavailable; recursion |
| Unit  | `tests/unit/settings-registry.test.ts` (extend)  | Six new keys classified; copy map complete             |
| Unit  | `tests/unit/i18n.test.ts`                        | New copy in both locales; scanner green                |
| Gate  | `npx tsx scripts/check-settings-audit.ts`        | Exits 0                                                |
| E2E   | `tests/e2e/admin-configuration.spec.ts` (extend) | Group renders, saves, audit row visible                |

## 9. Rollback

Settings are additive; reverting the resolver restores built-in defaults. Stored
values remain but are unread — no destructive migration.

## 10. Acceptance criteria

- `AC-01` Six `seo.*` keys exist as `admin-setting`/`business` with env defaults,
  Zod schemas and fallbacks.
- `AC-02` Each change writes one `adminAuditLog` row with `action:
settings.updated`.
- `AC-03` Unknown variables and entity-unavailable variables are rejected at
  save.
- `AC-04` Self-referential templates are rejected.
- `AC-05` Render-time resolution reads the database value, then the env default,
  then the fallback — in that order, with provenance shown in the UI.
- `AC-06` `npx tsx scripts/check-settings-audit.ts` exits 0.
- `AC-07` `npx vitest run tests/unit/i18n.test.ts tests/unit/settings-registry.test.ts` passes.
- `AC-08` `seo.sitemapEnabled=false` yields a valid, empty sitemap — not a 404.

## 11. Review outcome

The adversarial pass changed two things:

1. **`seo.defaultDescription` was cut.** The first draft had a free-text default
   description applied to any page lacking one. That is duplicate boilerplate on
   every such page — the exact pattern Google rewrites. It became
   `seo.descriptionTemplate` with a `null` default, which fails honestly instead
   of manufacturing sameness.
2. **The "add six settings" cost was under-scoped.** Registry + copy map +
   both message catalogs + both env templates is six files per key-set, and the
   settings gate fails on a partial job. The steps now name all of them, because
   discovering this mid-implementation is how a "small" issue becomes a red gate.
