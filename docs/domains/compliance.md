# Compliance / Legal Documents (ISS-125)

## Scope and authority

The database is the legal identity/content source of truth (ADR-032). Typed code
packs provide **draft** seed/fallback content, not reviewed legal advice. This
slice implements public reads and an insert-only CLI seed. Owner editing,
publishing/auditing actions, the Mexico pack, checkout consent persistence, and
the release-checker integration belong to ISS-126; communications to ISS-127.
No public write endpoint is added.

## Persistence

`src/infrastructure/db/schema.ts` defines three tables, introduced by the additive
`drizzle/0007_legal_documents.sql` migration:

| Table                     | Invariants                                                                                                                                                                                                                                                                                          |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `legal_settings`          | Primary key plus `CHECK (id = 1)` enforce a true singleton. Mode is `demo`/`live`; jurisdiction packs are a JSON array. Identity, contact, authority and update-attribution columns follow ADR-032.                                                                                                 |
| `legal_documents`         | Unique `(document_key, pack, locale)`; positive integer version; `draft`/`published`/`archived` state; structured section/required-field arrays; review and update attribution.                                                                                                                     |
| `legal_document_versions` | Unique `(document_id, version)`; append-only snapshots. Database triggers reject UPDATE, DELETE and TRUNCATE, including direct SQL. The document FK is RESTRICT, never CASCADE. Actor UUIDs are retained audit identifiers without mutable user FKs, so removing an account cannot rewrite history. |

Tables, constraints and the migration snapshot are generated with Drizzle Kit.
The migration additionally installs the history triggers because Drizzle's schema
DSL does not represent them. The migration checker distinguishes a standalone
`CREATE TRIGGER ... BEFORE TRUNCATE` guard from a real TRUNCATE command; negative
fixtures prove actual/trailing/function-body truncation remains blocked.

Snapshots are created by the future owner publish/review workflow, not by the
seed. There is no update/delete history API. PostgreSQL administrators who can
disable triggers remain a trusted operational boundary, not an application role.

## Registry and customization

`src/modules/compliance/` contains:

- `types.ts`: legal keys, locales, public DTOs and Zod content validation.
- `packs/base/`: seven documents in **both** `en` and `es-MX`: privacy (integral),
  privacy-simplified, terms, cookies, shipping, refunds, accessibility.
- `registry.ts`: `base` is mandatory; later explicitly enabled registered packs
  override individual keys, retaining base for keys a pack does not provide.
- `src/config/legal-overrides.ts`: typed **document → pack → locale** copy and
  requirement overrides. These affect seeds/defaults, never overwrite existing
  DB rows and cannot self-publish a document.
- `identity.ts`: resolve public strings and detect missing/demo identity values.
  Brand fallback is allowed in demo mode only; live identity never silently
  fills missing settings from `storeConfig.brand`.
- `interpolate.ts`: resolves identity tokens including `legalName`, `address`,
  `phone`, `contactEmail`, `privacyEmail`, `taxId`, `arcoEmail` and authority.
  Unknown, malformed, missing or placeholder tokens become localized visible
  `[information pending]` markers, with identifiers returned for readiness.
- `readiness.ts`: pure `evaluateCompliance(bundle)` shared by future admin/CLI
  consumers; detects missing identity, placeholders, unresolved tokens,
  unregistered packs, fallback content and unpublished/unreviewed documents.

Every shipped template starts with **DRAFT — REQUIRES LEGAL REVIEW**, including
Spanish-localized review guidance. Templates deliberately contain TODOs; they
must not pass live readiness until the merchant has supplied and reviewed real
policies. They make no claim of legal compliance or certification.

## Read and render path

1. `readLegalBundle(locale)` performs a real, repeatable-read database transaction
   for settings, locale/pack rows and the most recent published snapshots.
2. Demo mode can show draft or published rows, always with a prominent banner.
   Live mode selects a published row, or the latest published snapshot while a
   newer draft is edited. Archived rows and drafts without published history do
   not become live documents; the renderer uses visibly marked code defaults.
3. `src/config/legal.ts` is guarded by `import "server-only"`. `getLegalBundle`
   uses Next's `legal` cache tag, locale keys, a 60-second TTL and React request
   memoization. ISS-126 owner saves must call `revalidateTag("legal")`.
4. The locale layout passes the serializable `LegalIdentity` to the client
   footer and its optional theme-slot prop. No database/config server import or
   public environment variable is needed in the client component.
5. `LegalDocumentPage` loads the bundle and localized UI labels;
   `LegalDocumentView` interpolates it and renders plain React text through
   `LegalPageLayout`. Stored HTML is escaped, never evaluated. Dates come from
   the selected row/snapshot (or the template revision for a fallback), not the
   request date. Version IDs include pack/key/locale and the version number.

Routes: `/[locale]/{privacy,terms,cookies,shipping,refunds,accessibility}`.
The simplified notice is registry data for future collection-point consent UI,
not a seventh public route. Footer links include refunds and accessibility.
Cookie preferences retain a small client button; the cookie document itself is
server-rendered.

Privacy/Terms screen overrides remain supported. They receive safe rendered
content in `children`, not HTML strings. The draft banner is **outside** the
replaceable screen so a theme cannot accidentally remove it. Custom footers
receive the server-resolved identity; the Mexico statutory block is ISS-126.

### Empty database / outage behavior

Empty or unavailable tables fall back to code drafts, preserving build/public
page availability. A failed database read logs only a generic diagnostic, never
a connection URL, identity value or document body. Fallback cache lifetime is
bounded to 60 seconds. `databaseAvailable` remains observable: if settings cannot
be read, readiness fails closed because live/demo mode cannot be established.
Known demo mode with readable empty tables reports warnings rather than blocking.

### Version contract for future consent consumers

Use `getLegalVersions(locale)` on the server, or
`getCurrentLegalVersions(bundle)` on the already-loaded active bundle. This is
the dynamic `CURRENT_LEGAL_VERSIONS` contract from the issue, deliberately not an
import-time constant that can become stale after an owner publishes. IDs look
like `base/privacy/es-MX@2`. A draft/fallback ID is not evidence of acceptance;
ISS-126 must validate readiness/publication before persisting consent.

## Safe seeding and verification

```bash
npm run db:migrate
npm run db:seed:legal
npm run db:seed:legal
npx vitest run tests/unit/compliance-*.test.*
npx vitest run tests/integration/legal-documents.test.ts
npx playwright test tests/e2e/legal-pages.spec.ts
bash scripts/verify.sh
```

The CLI uses the **direct migration URL** and one transaction. It inserts a demo
settings row and 14 base drafts only when absent; conflicts do nothing. It never
creates users or commerce fixtures, modifies owner edits, resets live mode,
publishes content, or rewrites snapshots. Both existing demo seeders retain their
production guards. Run the legal seeder deliberately after migrating; no build or
public page implicitly seeds a database.

Tests use real PostgreSQL, including constraint/trigger rejection, seed
after owner edits, database overrides, previous-publication selection, empty
tables and an unreachable database. Test transactions roll back immutable
snapshots rather than disabling their protection. Unit SSR tests cover escaping,
token handling and banners outside screen overrides. Browser tests cover all six
routes in both locales and the cookie-preferences interaction.

Evidence: [ISS-125 verification record](../../reports/ISS-125-VERIFICATION.md).
