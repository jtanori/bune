# ISS-130: Starter distribution and downstream upgrade path (PR B)

- **Issue**: ISS-130
- **Status**: VERIFICATION BLOCKED ON OWNER — docs, version anchor, and read-only preflight implemented and merged (PR #76, `451198a`); all eight acceptance criteria checked. The remaining criterion is not code and not a gate: it is one recorded run of `scripts/upgrade-check.sh` against an actual **downstream** repository, which does not exist in this repo. Nothing further can be produced from here.
- **Epic**: `EPIC-010` (post-baseline production hardening; distribution track)
- **Priority**: P2 — `documentation`, `operations`
- **Subsystem**: new `docs/guides/STARTER-UPGRADES.md`, new `STARTER_VERSION`, optional
  `scripts/upgrade-check.sh`, new `docs/planning/future/STARTER-DISTRIBUTION.md`,
  `README.md`, `docs/guides/INTEGRATION_GUIDE.md`
- **GitHub**: #60 — https://github.com/jtanori/com/issues/60
- **Depends on**: none (docs-first); benefits from ISS-123/ISS-125/ISS-128 landing first
- **Blocks**: none

## Problem

The starter is designed to be cloned or copied, and each copy is expected to become its
own repository. Today there is no documented way to pull starter improvements into a copy
without manually diffing the whole tree.

| Risk                 | Current behavior                                      | Consequence                                             |
| -------------------- | ----------------------------------------------------- | ------------------------------------------------------- |
| Divergence           | Copies edit core files directly                       | Upstream changes conflict on every upgrade              |
| No version anchor    | No starter version file or upgrade tags               | A copy cannot tell what it is based on                  |
| Migration collisions | One `drizzle/` folder and one `_journal.json`         | Downstream migrations conflict with upstream migrations |
| No upgrade procedure | `INTEGRATION_GUIDE.md` covers cloning/rebranding only | Operators improvise a merge and skip verification       |
| Ambiguous ownership  | Custom code can live anywhere                         | Nobody knows which files are safe to edit               |

## Assessment

| Approach                             | Effort | Conflict-free | Verdict                       |
| ------------------------------------ | ------ | ------------- | ----------------------------- |
| Fork + `upstream` remote + merge/tag | Low    | No            | **v1** — document and support |
| Git subtree                          | Medium | No            | Not worth the layout change   |
| Published packages / workspaces      | High   | Yes           | Future ADR + epic             |
| Scaffolding CLI + codemods           | High   | Partial       | Future                        |

The repo already exposes the right extension points:

- `src/config/store.config.ts` — brand, currency, shipping, theme.
- `src/themes/*` + `npm run theme:import` — design system.
- Screen packs + `npm run screens:import`.
- `src/messages/*.json` — copy and translations.
- DB-backed legal/content (ISS-125) and communications settings (ISS-127).
- Optional-module env flags.

That is enough to make a documented fork workflow useful in v1 without refactoring the
core.

## Scope (v1)

### A. Version anchor

1. Add `STARTER_VERSION` at the repo root (semver, for example `0.1.0`).
2. Treat `v*` tags as stable upgrade points; `main` is not an upgrade target.
3. Reference the version in the upgrade guide and `README.md`.

### B. Upgrade guide

Add `docs/guides/STARTER-UPGRADES.md` covering:

1. Distribution model: each copy is its own repository with an `upstream` remote.
2. Supported customization surfaces and "do not edit core" paths.
3. `git remote add upstream ...`, `git fetch upstream --tags`.
4. Reviewing `git log --oneline <current>..<tag>` and new migration files.
5. Merging a **tag**, not `main`.
6. Conflict policy: keep custom changes at the seams; re-apply edits to core files
   deliberately.
7. Database caveat: one `drizzle/` journal; downstream schema changes are not
   merge-friendly and must be isolated or avoided.
8. Verification after upgrade: `npm run db:migrate`, `bash scripts/verify.sh`.
9. Rollback: redeploy the previous commit; restore the database from the pre-upgrade
   backup for contract changes.
10. A short checklist for the upgrade PR.

### C. Upgrade preflight (optional but recommended)

Add `scripts/upgrade-check.sh`:

1. Refuse to run on a dirty working tree.
2. Verify the `upstream` remote exists.
3. Fetch tags.
4. Print the current `STARTER_VERSION` and newer tags.
5. List locally modified core files that are likely to conflict.
6. List new upstream migrations not present locally.
7. Make no changes.

### D. Future plan

Add `docs/planning/future/STARTER-DISTRIBUTION.md` comparing:

- fork + merge (current),
- git subtree,
- published workspace packages (`@commerce/core`, `@commerce/ui`,
  `@commerce/themes`),
- scaffolding CLI with codemods.

Recommend an ADR before implementing the package split. Do not create a new epic or
issue number for it in v1.

## Out of scope

- Extracting the core into packages or a monorepo.
- Conflict-free automated upgrades or codemods.
- Multiple Drizzle journals or runtime migration merging.
- Changing the existing theme/screen/import systems.
- Hosting a template registry or upgrade service.

## Expected behavior

- A downstream copy can add `upstream`, review a tagged release, merge it, run
  migrations and verification, and roll back if needed.
- The guide clearly states what is safe to customize and what will conflict.
- The single-journal limitation is explicit, not discovered during an upgrade.
- The future document gives a concrete, costed direction for seamless upgrades.

## Acceptance criteria

- [x] **UPG-AC-01**: `STARTER_VERSION` exists, is semver, and is referenced by the guide
      and `README.md`.
- [x] **UPG-AC-02**: The guide documents the upstream remote, tag-based merge, conflict
      policy, migration caveat, verification, and rollback.
- [x] **UPG-AC-03**: The guide lists the supported customization surfaces and the
      core-owned paths that should not be edited.
- [x] **UPG-AC-04**: The single `drizzle/` journal limitation is documented with the
      expected conflict and a recommended workaround.
- [x] **UPG-AC-05**: `scripts/upgrade-check.sh` reports newer tags, modified core files,
      and new migrations, and refuses a dirty tree; a fixture or dry-run is recorded.
- [x] **UPG-AC-06**: The future document compares the four approaches and recommends an
      ADR before the package split.
- [x] **UPG-AC-07**: `README.md` and `docs/guides/INTEGRATION_GUIDE.md` link to the
      upgrade guide.
- [x] **UPG-AC-08**: ADR-030 Doc-Touch Matrix files are updated in the same commit.

## Security considerations

- The upgrade guide must not encourage copying production secrets between copies.
- The preflight script prints file names and tags only, never env values.
- Downstream repositories must keep their own `.env.production` and tokens.
- Merging upstream must not overwrite a downstream `.env.*` file; it is gitignored.

## Test requirements

- Shellcheck-style review or `bash -n scripts/upgrade-check.sh`.
- Dry-run of `scripts/upgrade-check.sh` against the real repo with a clean tree.
- A fixture directory or temporary git repo proving the dirty-tree refusal and newer-tag
  listing (if feasible without network).
- `npx prettier --check` on the changed Markdown and `git diff --check`.

## Verification

```bash
bash -n scripts/upgrade-check.sh
bash scripts/upgrade-check.sh --dry-run
npx prettier --check docs/guides/STARTER-UPGRADES.md \
  docs/planning/future/STARTER-DISTRIBUTION.md README.md
git diff --check
```

## Required evidence

- `STARTER_VERSION` value and the tag used in the dry-run.
- `upgrade-check.sh` output with a clean tree.
- Dirty-tree refusal output.
- Prettier and `git diff --check` output.
- CI run URL with all six gates green (docs-only change).

## Evidence

Recorded in [`reports/ISS-130-VERIFICATION.md`](../../../reports/ISS-130-VERIFICATION.md):
`STARTER_VERSION` value and tag, clean-tree `--dry-run`, dirty-tree refusal, a local fixture
showing newer-tag/migration/conflict reporting, Prettier and `git diff --check` results, and the
CI placeholder for [PR #76](https://github.com/jtanori/com/pull/76). This issue stays in
**Verification** until the PR's CI run is green.

## Documentation updates (ADR-030)

| File                                                      | Change                |
| --------------------------------------------------------- | --------------------- |
| `docs/guides/STARTER-UPGRADES.md`                         | new upgrade guide     |
| `docs/planning/future/STARTER-DISTRIBUTION.md`            | new future plan       |
| `STARTER_VERSION`                                         | new version anchor    |
| `README.md`                                               | link and version note |
| `docs/guides/INTEGRATION_GUIDE.md`                        | link from Pattern A   |
| `docs/planning/epics/EPIC-010-post-baseline-hardening.md` | child issue link      |

## Execution isolation (ISS-112)

Docs and a read-only shell script. No database or dev server required.

## Completion checklist

- [x] `STARTER_VERSION` added
- [x] Upgrade guide complete
- [x] `upgrade-check.sh` added and dry-run recorded
- [x] Future distribution plan added
- [x] README and integration guide linked
- [x] ADR-030 files updated
- [x] Status moved to Verification until CI is green

## References

- `docs/guides/INTEGRATION_GUIDE.md`
- `docs/adr/ADR-029-database-migration-workflow.md`
- `docs/adr/ADR-030-continuous-documentation-sync.md`
- [#50](https://github.com/jtanori/com/issues/50) — ISS-123 (closed; spec retired with the spec tree, ADR-037)

## Verification pass — 2026-12-06 (ISS-166 reconciliation)

The `Verification` status was re-checked against the tree rather than repeated.
What exists and works:

- `STARTER_VERSION` (`0.1.1`) and the `README.md`/`docs/guides/STARTER-UPGRADES.md`
  consumer path, including the `upstream` remote + `v*` tag merge procedure.
- `scripts/upgrade-check.sh` (read-only preflight: version compare + divergence).

What this pass did **not** do: run the upgrade flow against a real downstream
copy. That needs a second repository and is the human step `ADR-033` keeps out of
a script's hands. No code change was required for this status; the spec body now
matches the merged state.
