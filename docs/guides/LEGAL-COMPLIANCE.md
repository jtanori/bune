# Legal identity, review and release readiness

ISS-125/126 · ADR-032 · one store per deployment.

**Starter copy is DRAFT — REQUIRES LEGAL REVIEW.** This workflow records an
owner's review; it does not provide legal advice or certify compliance. Have
appropriate counsel verify current requirements and the merchant's actual
practices. CFDI/SAT invoicing is not implemented. Contact/newsletter consent and
production communications remain ISS-127.

## 1. Initialize deliberately

For local development, run the commands below. **Production runs these only
inside the protected release workflow, after its verified backup** (section 6):

```bash
npm run db:migrate
npm run db:seed:legal
```

Use the direct/unpooled database URL; do not put it in chat, a report or source
control. The legal seeder inserts missing singleton settings (demo mode) and
14 bilingual base drafts. It never overwrites edits, publishes a document,
creates accounts or seeds commerce fixtures. Repeating it is safe. Local setup
and CI run this step explicitly. An owner can also initialize missing base drafts
from the empty editor. Reads/builds never seed implicitly.

Migration `0008_legal_owner_consent.sql` is expand-only: it adds a positive
settings `revision` (default 1), plus nullable order consent columns. Existing
orders retain NULL, not invented historical consent. Immutable publication
history is still protected by the triggers in migration 0007.

## 2. Owner access

Sign in as an active **owner** and open `/{locale}/admin/settings/legal`.
`/{locale}/admin/compliance` is the read-only readiness view. Both routes check
`legal:manage` before legal data access. Admin, customer, collaborator, expired,
inactive and forged sessions cannot use them; hiding navigation is not the
security control. Legal server actions resolve the same live DB session and
check `assertCan`, ignoring any supplied actor/role field.

If no owner exists, follow the existing owner-bootstrap runbook. Never use legal
settings to store bootstrap tokens or provider/database credentials.

## 3. Identity and jurisdiction

- **Identity:** edit legal/trade name, RFC/tax ID, physical address, phone,
  contact/privacy/ARCO email, website and consumer authority. These are public
  business fields. Required fields depend on the active pack; nonempty emails,
  URLs and phones are validated. URLs must be HTTP(S). Placeholder/TODO values
  cannot be saved as configured identity.
- **Jurisdiction:** base is always enabled. Enabling Mexico inserts ten missing
  drafts (five keys × two locales), preferring Spanish in the editor. Shipping
  and accessibility remain base documents. Disabling Mexico restores base
  selection without deleting Mexico edits or history.
- **Mexico:** supply RFC format, Mexican street/city/state, five-digit postal
  code, country `MX`, phone, contact/privacy/ARCO emails, PROFECO name and a valid
  authority URL. Also fill any identity tokens used by the copy, such as trade
  name and website. A statutory identity block stays outside the replaceable
  footer slot when Mexico is enabled. If settings/DB are unavailable (including
  a cold start), the layout shows an explicit unavailable-identity block with
  pending fields instead of interpreting an unknown jurisdiction as MX disabled.
  No brand fallback is presented as verified statutory identity.
- **Mode:** demo produces warnings and explicit demo-consent records. Live blocks
  unready checkout and release. Switching modes does not publish anything and
  does not transform past demo acceptance into live consent. Enabling a pack or
  switching to live may immediately reveal blocking readiness checks.

Settings writes share a monotonically increasing revision. A stale Identity or
Jurisdiction tab is rejected: reload, reconcile your changes, and save again.
There is no last-writer-wins overwrite.

## 4. Draft → preview → reviewed publication

1. Choose a document by key, pack and locale. Edit title, summary and structured
   plain-text sections. Section IDs must be unique (`a-z`, digits and hyphens).
2. Preview current form values. It safely interpolates identity tokens but
   **does not save or publish**. HTML is text, not executed markup.
3. Save a draft. This increments the version and clears review metadata. In
   live mode the public route keeps its last published immutable snapshot; a
   document with no published history uses a conspicuous draft fallback.
4. Remove the starter review section and all TODOs only after actually reviewing
   the merchant's policy. Check identity, tokens, dates and the real operational
   practices. Saving or switching to live is not approval.
5. Tick the explicit review attestation and publish the **saved** version.
   Unsaved form changes are not published. Publication rejects unresolved tokens,
   incomplete identity, draft/placeholder copy and missing review, even in demo.
   It increments the version, inserts an immutable snapshot and writes an audit
   entry in one transaction.
6. The read-only history contains publication content/review timestamps and
   immutable archive boundaries. There is no history-update/delete action.
   Draft/publish/archive/restore actions use expected versions; stale actions are
   rejected without a partial write/audit.
7. Archive deliberately to withdraw a document. This increments its version,
   records a withdrawal boundary in immutable history, and may block live
   readiness/new checkout. The public route shows a marked fallback.
8. In the archived document's editor, select **Restore to draft**. This audited,
   version-checked transition increments the version and clears review metadata.
   Edit the recovered draft as needed, then explicitly review/publish. Restoration
   alone never revives a pre-archive publication. No SQL repair or history deletion
   is needed. Archives created before this revision acquire their immutable
   boundary in the same restoration transaction.

Live public rendering also checks publication proof: a `published` row with
missing/mismatched reviewed history is **not** displayed as authoritative copy.
It shows a valid immutable snapshot or marked starter draft, with a conspicuous
publication-integrity warning outside theme overrides. New checkout/release block
until the owner saves a draft, reviews and republishes the correct content.

Successful writes invalidate `legal` and both owner pages. The public cache is
locale-keyed with a 60-second TTL. Readiness and checkout do **not** use that
cache. Identity audits retain before/after business fields; document audits store
hashes/IDs/version/status/review metadata, never document titles/bodies or customer
information. Publication content belongs only in the immutable version table.

### Mexico draft review checklist

The pack covers integral/simplified privacy (including sensitive categories,
consent purposes, limits, ARCO, changes and Secretaría Anticorrupción y Buen
Gobierno), consumer disclosures under LFPC 76 Bis, total charges and transaction
proof, commercial-message refusal, conditional recurring-charge language,
five-business-day retracto where applicable, returns/refunds, complaint hours,
PROFECO, booking changes and nonessential-cookie choices.

These are **review topics, not a legal determination**. Subscriptions/recurring
billing are not implemented. Do not advertise them because a template mentions
what would need review if added later.

Booking language must match the implementation: customer cancellations require
pending/confirmed status and at least 24 hours' notice; collaborator no-show
marking uses a 10-minute grace period. The current reschedule path permits a
confirmed session's time change but does **not** enforce the configured cutoff
or recheck availability. The draft calls this out for operational review rather
than promising nonexistent automation. Refunds require the payment provider's
manual process; changing an order/booking status does not return money.

## 5. Checkout consent contract

Both web checkout and `POST /api/v1/checkout` require explicit terms **and** privacy
acceptance. Checkboxes are unchecked and required with locale-specific links.
Policy links are outside checkbox labels and referenced with `aria-describedby`;
reading a policy by mouse or keyboard must not toggle consent.
Server validation remains mandatory if native validation is removed or a custom
screen replaces the component. Acceptance is not marketing consent.

API request additions (intentional pre-launch contract change):

```json
{ "acceptTerms": true, "acceptPrivacy": true }
```

Send these alongside the normal checkout fields. Missing, false or string-valued
acceptance returns `422 consent_required`; malformed non-consent fields keep the
existing 400 response. Unknown/unavailable legal data or incomplete live
readiness returns `503 legal_unavailable` for a **new order**. No order/reservation is created by a
rejected checkout. The web form returns a localized consent error.

For each new order the server performs an uncached, consistent legal read, derives IDs such as
`mx/privacy/es-MX@3`, and passes its timestamp and versions through
`createCheckoutSession` → `orderService.checkout`. Client version/timestamp fields
are ignored. Product and booking variants use the same checkout path.

Orders persist `privacy_version`, `terms_version`, `consent_accepted_at` with
inventory, prices and addresses. Replaying an existing order does not rewrite
acceptance. Both required literal acceptances and the order-input schema are
still validated on a replay, but an existing settled order returns
`already_settled` even if legal readiness later fails. Existing pending orders
reuse their original snapshot/session; a cancelled retry or changed cart that
needs a new order must pass current readiness. Internal/legacy order creation can
still leave NULLs; every public
checkout entry point requires consent. Known demo orders prefix versions with
`demo:` (for example `demo:base/terms/en@1`) and are not proof of reviewed live
acceptance. Do not remove this prefix or backfill legacy NULLs.

Future ISS-127 consumers must use dynamic `getCurrentLegalVersions(bundle)` /
`getLegalVersions(locale)` and their own server acceptance checks, never hardcoded
version constants. The cached helper alone is not authorization to accept consent.

## 6. Readiness and release

```bash
npx tsx scripts/check-legal-compliance.ts --report reports/legal-compliance.md
bash scripts/release-audit.sh
```

Configure an explicit direct URL (`DATABASE_URL_UNPOOLED` preferred; the existing
ISS-123 direct URL fallbacks are supported). Pooled endpoints and absent URLs
block. The checker uses a read-only connection and checks both `en` and `es-MX`
with exactly the same `evaluateCompliance()` results as the owner dashboard.
The `--report` parent directory is created if needed. Reports contain check IDs
and field/token identifiers, not identity values,
policy bodies, customer data or database credentials.

| State                                                                                                                            | Result                                                         |
| -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Known demo with drafts/incomplete identity                                                                                       | WARN; exit 0; not live-ready                                   |
| Live with missing/invalid identity, placeholders, unresolved tokens, unregistered pack or unpublished/unreviewed active document | BLOCK; exit 1                                                  |
| Live publication without matching immutable reviewed snapshot                                                                    | BLOCK; exit 1                                                  |
| Live with a new draft and a valid last published snapshot                                                                        | Evaluate that active published snapshot, not the private draft |
| No settings, unreadable tables/DB, or unknown mode                                                                               | BLOCK; exit 1; never infer demo                                |

`release-audit.sh` appends a Legal compliance section and fails on a legal BLOCK,
in addition to all ISS-118 checks. Its migration-only skip flag does **not** skip
legal checks. Production preflight reads real legal readiness instead of merely
checking for a seed script. A second gate runs after expand migrations and the
insert-only legal seed, before deployment; its report is uploaded with release
artifacts. Preflight dry-run explicitly skips the DB check and is not clearance.

### Migration-aware bootstrap (pre-backup only)

Preflight may defer the entirely absent legal schema in two proven cases:

1. **Fresh, empty database.** No legal tables, no
   `drizzle.__drizzle_migrations` journal, a migration plan with zero applied
   migrations, and zero relations in the `public` schema. This is a genuinely
   new target, not an existing unmanaged schema.
2. **Verified applied prefix.** A reachable direct DB has a readable applied
   journal whose timestamps and SQL hashes match an exact committed prefix, the
   count agrees with the plan, and expand migration `0007_legal_documents` is
   still pending.

In both cases the report records `legal-bootstrap-readiness: warn/skip`,
explicitly **not** demo or launch clearance. This permits the unchanged workflow
order:

`preflight → backup → expand 0007/0008 → insert-only seed → applied-count → strict legal gate → deploy`.

The recorded `0000–0006` production starting point is documentary context for the
starter's existing environment, not a universal requirement for every copy.

The ordinary CLI, standalone release audit and post-migration gate **never** have
this exception. Missing settings after migration, a partial/already-migrated
broken schema, an outage, a non-empty database without a journal, a hash/count
mismatch, or live-unready data still BLOCK. An absent journal is not proof when
any public relation exists. Stop and investigate rather than manually provisioning
outside the workflow or misclassifying an outage as demo. The narrow exception is
not permission to initialize an unmanaged database.

All six legal routes in both locales are unconditional post-deploy smoke checks;
`LEGAL_ROUTES_ENABLED` is no longer consulted. Its former production value could
not be read (HTTP 403); it was never verified false or changed here.

No release variable, production database or secret is configured by this
implementation. Do not enable `RELEASE_GATE_ENABLED` until the production
environment, secrets and first-release checklist are ready and the owner approves.

### Open product/legal decision: production demo acceptance

The specified known-demo behavior remains unchanged **even under a production
runtime**: demo checks warn/exit 0 and new demo orders record `demo:` versions.
The initial seed defaults to demo; this is not evidence of owner legal review or
permission for commercial go-live. The owner/product/legal decision whether a
production deployment may accept these unreviewed demo orders is **still open**.
Do not claim that deployment environment alone enforces live readiness. For
commercial launch, obtain explicit review of both locales and use live mode;
any stronger production-only prohibition requires an approved policy change.

After technical re-review, the owner authorized merging PR #72 with current demo
behavior unchanged and asked to discuss the guard in a follow-up session.
ISS-131 (spec retired with the spec tree per ADR-037; the guard shipped in
#57 and its reasoning now lives in ADR-032)
recorded the detailed risk, production-context and restricted owner-bootstrap
options, proposed acceptance/test plan and non-blocking residuals. Merge
acceptance is not deployment authorization or approval of draft consent for real
sales. The guard remains Backlog, not implemented.

## 7. Verification

See [ISS-126 evidence](../../reports/ISS-126-VERIFICATION.md), including real-session
RBAC, PostgreSQL concurrency/audit/history, both checkout paths, CLI fixture exit
codes, an audit that changes from pass to fail on mode alone, and browser
publication/denial/consent journeys. PR #72 review regressions additionally
exercise real `0006 → 0007/0008` migration, restore/CAS, tampered public rows,
settled replay after legal becomes unready, outage disclosure/log coalescing and
keyboard-safe consent links. The owner browser spec creates a local test-owned
migrated database and separate app/cache, asserts shared legal data/history/audit
unchanged, and drops only its own fixture database; it does not "restore" shared
rows by incrementing their versions. It requires local PostgreSQL `CREATEDB` (the
Compose development role has it). Legal/business review of actual merchant copy
and production deployment remain separate operational responsibilities.
