# ISS-130 — Starter distribution and downstream upgrade path

Scope: [#60](https://github.com/jtanori/com/issues/60),
[local specification](../docs/planning/issues/ISS-130-starter-distribution-and-downstream-upgrades.md).

- **PR:** [#76](https://github.com/jtanori/com/pull/76) (open; not merged)
- **Branch:** `feat/iss-130-starter-distribution`
- **Base:** `main` at `befd513`
- **Implementation commit:** `4c8a56b`
- **Status:** Implemented (unverified in CI); local preflight evidence recorded below. This report
  is a docs/evidence commit on the same PR. ISS-130 stays in **Verification** until CI is green.

No runtime surface, database, migration, dev server, shared state, or external service was changed.
`package.json`, `docs/operations/`, and `scripts/doctor.sh` were not touched.

## Changed files

| Area             | Files                                                                         |
| ---------------- | ----------------------------------------------------------------------------- |
| Version anchor   | `STARTER_VERSION`                                                             |
| Upgrade guide    | `docs/guides/STARTER-UPGRADES.md`                                             |
| Preflight script | `scripts/upgrade-check.sh` (read-only, executable)                            |
| Future plan      | `docs/planning/future/STARTER-DISTRIBUTION.md`                                |
| Entry points     | `README.md`, `docs/guides/INTEGRATION_GUIDE.md`                               |
| Tracker          | `docs/planning/epics/EPIC-010-post-baseline-hardening.md`, ISS-130 issue file |
| Evidence         | `reports/ISS-130-VERIFICATION.md`                                             |

## Version anchor

```text
$ cat STARTER_VERSION
0.1.1

$ od -An -tx1 STARTER_VERSION
 30 2e 31 2e 31 0a

$ git rev-parse --short 'v0.1.1^{commit}'
a976dcb
```

`STARTER_VERSION` is `0.1.1` (semver, one trailing newline) and matches the latest stable tag
`v0.1.1` at `a976dcb`. `package.json` was deliberately left unchanged, including its independent
`version` field.

## Syntax check

```text
$ bash -n scripts/upgrade-check.sh && echo "bash -n: PASS"
bash -n: PASS
```

## Clean-tree dry-run

The canonical worktree has only `origin`, not an `upstream` remote. To exercise the success path
without editing the shared `.git/config`, the upstream URL was injected into that single process
with `GIT_CONFIG_*` variables. No remote or config file is left behind.

```text
$ GIT_CONFIG_COUNT=1 \
    GIT_CONFIG_KEY_0=remote.upstream.url \
    GIT_CONFIG_VALUE_0=https://github.com/jtanori/com.git \
    bash scripts/upgrade-check.sh --dry-run
```

```text
== Commerce Starter upgrade preflight ==
Repository:             /Users/dev/.local/share/opencode/worktree/660917/iss-130-starter-upgrades
Upstream remote:        upstream (configured)
Current STARTER_VERSION: 0.1.1
Base tag for comparison: v0.1.1
Mode:                   dry-run (read-only; using git ls-remote)

== Newer stable tags ==
None. This copy is at the latest known stable v* tag (v0.1.1).

== Local core changes since v0.1.1 ==
92 file(s). These are the paths a newer tag may also touch:
  .github/workflows/ci.yml
  .github/workflows/release.yml
  drizzle/0007_legal_documents.sql
  drizzle/0008_legal_owner_consent.sql
  drizzle/meta/0007_snapshot.json
  drizzle/meta/0008_snapshot.json
  drizzle/meta/_journal.json
  package.json
  scripts/check-legal-compliance.ts
  scripts/check-migration-safety.ts
  scripts/deploy/env-manifest.ts
  scripts/deploy/legal-preflight.ts
  scripts/deploy/preflight.ts
  scripts/deploy/push-env.ts
  scripts/deploy/smoke.ts
  scripts/doctor.sh
  scripts/release-audit.sh
  scripts/release-audit/types.ts
  scripts/setup.sh
  scripts/upgrade-check.sh
  src/app/[locale]/accessibility/page.tsx
  src/app/[locale]/admin/compliance/page.tsx
  src/app/[locale]/admin/layout.tsx
  src/app/[locale]/admin/settings/legal/page.tsx
  src/app/[locale]/checkout/page.tsx
  src/app/[locale]/cookies/page.tsx
  src/app/[locale]/layout.tsx
  src/app/[locale]/privacy/page.tsx
  src/app/[locale]/refunds/page.tsx
  src/app/[locale]/shipping/page.tsx
  src/app/[locale]/terms/page.tsx
  src/app/actions/commerce.ts
  src/app/actions/legal.ts
  src/app/api/v1/_lib/http.ts
  src/app/api/v1/checkout/route.ts
  src/components/compliance/document-editor.tsx
  src/components/compliance/legal-action-form.tsx
  src/components/compliance/readiness-panel.tsx
  src/components/compliance/statutory-identity.tsx
  src/components/consent/cookie-preferences-button.tsx
  src/components/consent/legal-consent.tsx
  src/components/layout/footer.tsx
  src/components/sections/legal-document-page.tsx
  src/components/sections/legal-document-view.tsx
  src/components/sections/legal-page-layout.tsx
  src/infrastructure/db/schema.ts
  src/infrastructure/db/seed-legal.ts
  src/modules/api/agent-spec.ts
  src/modules/api/openapi.ts
  src/modules/checkout/service.ts
  src/modules/compliance/bundle.ts
  src/modules/compliance/consent.ts
  src/modules/compliance/editor.ts
  src/modules/compliance/identity.ts
  src/modules/compliance/interpolate.ts
  src/modules/compliance/packs/base/index.ts
  src/modules/compliance/packs/mx/index.ts
  src/modules/compliance/readiness.ts
  src/modules/compliance/registry.ts
  src/modules/compliance/report.ts
  src/modules/compliance/repository.ts
  src/modules/compliance/seed.ts
  src/modules/compliance/types.ts
  src/modules/compliance/validation.ts
  src/modules/compliance/versions.ts
  src/modules/orders/service.ts
  src/modules/orders/types.ts
  tests/e2e/checkout-consent.spec.ts
  tests/e2e/checkout-journey.spec.ts
  tests/e2e/checkout-payment-states.spec.ts
  tests/e2e/legal-outage.spec.ts
  tests/e2e/legal-owner.spec.ts
  tests/e2e/legal-pages.spec.ts
  tests/helpers/disposable-database.ts
  tests/helpers/legal-app.ts
  tests/helpers/legal-database.ts
  tests/helpers/legal-fixtures.ts
  tests/integration/checkout-consent.test.ts
  tests/integration/headless-api.test.ts
  tests/integration/legal-admin.test.ts
  tests/integration/legal-bootstrap.test.ts
  tests/integration/legal-documents.test.ts
  tests/integration/legal-release.test.ts
  tests/unit/compliance-readiness.test.ts
  tests/unit/compliance-registry.test.ts
  tests/unit/compliance-rendering.test.tsx
  tests/unit/compliance-source-static.test.ts
  tests/unit/legal-compliance.test.tsx
  tests/unit/legal-review.test.tsx
  tests/unit/migration-safety.test.ts
  tests/unit/openapi-spec.test.ts
  tests/unit/push-env.test.ts

== New upstream migrations ==
None (no newer tags).

== Summary ==
No upgrade available. Current version: 0.1.1 (v0.1.1).
No working-tree, database, or env changes were made.
```

Exit code: `0`. `git status --porcelain` was empty after the run.

The 92 "local core changes" are the canonical repository's own 19 commits since `v0.1.1`; this
repository is the upstream starter, not a downstream copy. In a downstream copy the same section
lists that copy's committed core edits.

## Dirty-tree refusal

A tracked file (`.nvmrc`) was modified, the script was run, and the file was restored with
`git checkout -- .nvmrc`. The tree was clean afterwards.

```text
$ printf '# dirty-test\n' >> .nvmrc
$ bash scripts/upgrade-check.sh --dry-run
ERROR: the working tree is dirty; refusing to run the upgrade preflight.
Commit or stash these paths, then re-run:
 M .nvmrc
No files were changed by this script.
```

Exit code: `2`. The script refused before reading tags or touching anything.

## Fixture: newer tag, conflict, and new migration

A throwaway local fixture (outside the repository) was used to prove the reporting path that the
canonical repository cannot show while it is at the latest tag:

- Upstream tag `v0.1.0` with `drizzle/0000_base.sql`, `src/modules/core.ts`, `src/app/page.ts`.
- Upstream tag `v0.2.0` adding `drizzle/0001_extra.sql`, changing `_journal.json`, and editing
  `src/modules/core.ts` and `src/app/page.ts`.
- Downstream checkout at `v0.1.0` with a committed local edit to `src/modules/core.ts` and a
  customization at the supported seam `src/config/store.config.ts`.
- The downstream has a real `upstream` remote pointing at the fixture upstream.

```text
$ bash scripts/upgrade-check.sh --dry-run
== Commerce Starter upgrade preflight ==
Repository:             /private/.../iss130-fixture2.0zDXMO/downstream
Upstream remote:        upstream (configured)
Current STARTER_VERSION: 0.1.0
Base tag for comparison: v0.1.0
Mode:                   dry-run (read-only; using git ls-remote)

== Newer stable tags ==
  v0.2.0

== Local core changes since v0.1.0 ==
1 file(s). These are the paths a newer tag may also touch:
  src/modules/core.ts

== New upstream migrations ==
v0.2.0: likely conflict files:
  src/modules/core.ts
v0.2.0: new migration(s) not present locally:
  drizzle/0001_extra.sql

CAUTION: upstream and downstream share drizzle/meta/_journal.json.
Never edit or renumber upstream entries; read the migration caveat in
docs/guides/STARTER-UPGRADES.md before merging.

== Summary ==
Upgrade available: v0.1.0 -> v0.2.0
Next steps:
  1. Review: git log --oneline v0.1.0..v0.2.0
  2. Read:   docs/guides/STARTER-UPGRADES.md
  3. Merge the tag (not main): git merge --no-ff v0.2.0
No working-tree, database, or env changes were made.
```

Exit code: `0`. The same fixture also exercised the missing-upstream error (exit `1`), the fetch
mode (`git fetch upstream --tags`), and a clean tree before and after.

## Prettier

```text
$ npx --yes prettier@3.4.2 --check \
    README.md \
    docs/guides/INTEGRATION_GUIDE.md \
    docs/guides/STARTER-UPGRADES.md \
    docs/planning/future/STARTER-DISTRIBUTION.md \
    docs/planning/epics/EPIC-010-post-baseline-hardening.md \
    docs/planning/issues/ISS-130-starter-distribution-and-downstream-upgrades.md \
    reports/ISS-130-VERIFICATION.md
Checking formatting...
[warn] README.md
[warn] docs/guides/INTEGRATION_GUIDE.md
[warn] docs/planning/epics/EPIC-010-post-baseline-hardening.md
[warn] Code style issues found in 3 files. Run Prettier with --write to fix.
```

The three warnings are pre-existing. The same three files fail at base `befd513` when checked from
copies of the base blobs:

```text
$ npx --yes prettier@3.4.2 --config .prettierrc --check <base-copies>/*.md
Checking formatting...
[warn] .../EPIC-010-post-baseline-hardening.md
[warn] .../INTEGRATION_GUIDE.md
[warn] .../README.md
[warn] Code style issues found in 3 files.
```

The new files (`STARTER-UPGRADES.md`, `STARTER-DISTRIBUTION.md`) and the ISS-130 issue file pass
`prettier --check` with no warnings. They were formatted with the same Prettier version. The report
file you are reading is checked in the same way. The pre-existing files were not mass-reformatted to
avoid a large unrelated diff in this docs-only PR.

## `git diff --check`

```text
$ git diff --check befd513..4c8a56b && echo "git diff --check befd513..HEAD: PASS"
git diff --check befd513..HEAD: PASS

$ git diff --check && echo "git diff --check: PASS"
git diff --check: PASS
```

## CI

- PR: [#76](https://github.com/jtanori/com/pull/76)
- CI status: **pending** on the PR.
- The full `npm run verify` / build / E2E suite was intentionally not run locally: this is a
  docs-only change plus one read-only shell script. CI is the gate for the six checks.
- ISS-130 remains in **Verification**, not Done, until the PR's CI run is green.

## Constraints and deviations

- `package.json` was not modified (no scripts or dependencies added). The guide documents the plain
  commands (`bash scripts/upgrade-check.sh`, `npm run db:migrate`, `bash scripts/verify.sh`).
- `docs/operations/` and `scripts/doctor.sh` were not touched.
- No database, migration, runtime, dev server, or external service was used.
- The canonical worktree has no `upstream` remote; the clean-tree dry-run supplied it ephemerally via
  `GIT_CONFIG_*` so the shared git config stayed untouched. The fixture run exercises a real
  `upstream` remote.
- The preflight script prints file names and tags only; it never reads or prints environment values.
- No production secrets or env files were read, printed, or modified.
