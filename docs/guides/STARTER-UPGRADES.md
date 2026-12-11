# Commerce Starter — Downstream Upgrade Guide (`STARTER-UPGRADES.md`)

**Applies to:** downstream copies created with Pattern A (white-label fork) in
[`INTEGRATION_GUIDE.md`](./INTEGRATION_GUIDE.md).

**Starter version:** [`STARTER_VERSION`](../../STARTER_VERSION) currently reads `0.1.2`, which
corresponds to the latest stable tag `v0.1.1`. Treat `v*` tags as the supported upgrade points.

This guide explains how to pull starter improvements into a copy without diffing the whole tree,
which files are safe to customize, and how to avoid the migration conflict caused by the single
Drizzle journal.

> Examples that need a "next" release use `v0.1.3` as a placeholder. Replace it with the tag you
> are actually upgrading to.

---

## 1. Distribution model: each copy is its own repository

The starter is distributed as a source tree, not a package. The expected lifecycle is:

```text
jtanori/com (upstream, tagged releases)
        │  git fetch upstream --tags
        ▼
your-copy (origin, your history, your deployment)
        │
        ▼
your production environment
```

- `origin` points at **your** repository. That is where you push and deploy.
- `upstream` points at the starter repository. It is read-only for you.
- You merge **tags** (`v0.1.1`, `v0.1.2`, …), never `main`. Tags are immutable release points;
  `main` moves and may contain unreleased, unverified work.
- You own your `.env.local` / `.env.production`, database, storage bucket, and secrets. They are
  never copied from upstream and never committed.

If you made the copy with `git clone`, rename the original remote and add the starter explicitly
(section 3). If you started from a downloaded ZIP, run `git init` first and make an initial commit
so upgrades have a history to merge into.

---

## 2. Supported customization surfaces vs core-owned paths

Customize at the seams. A small edit to a supported surface merges cleanly; an edit to a core module
turns every future upgrade into a manual conflict.

### Supported customization surfaces

| Surface                                    | How to customize                                                                | Upgrade behavior                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `src/config/store.config.ts`               | Brand, locale, currency, shipping, navigation, active theme                     | Small, expected merge point                           |
| `src/config/headless.ts`                   | Headless API and feature toggles                                                | Small, expected merge point                           |
| `src/themes/*` + theme packs               | Add token/slot presets and register them; validate with `npm run theme:import`  | Keep custom presets in your own files                 |
| Screen packs                               | Add full-screen overrides; validate with `npm run screens:import`               | Keep custom packs in your own files                   |
| `messages/*.json`                          | Copy, translations, and ICU messages (`en`, `es-MX`)                            | Expected merge point; keep key parity                 |
| DB-backed content and settings             | Legal/content, communications, and store settings through the admin UI or seeds | No code conflict                                      |
| `.env.local`, `.env.production`            | Your local and production configuration                                         | Gitignored; never merged or overwritten               |
| Downstream-only documentation and runbooks | Your project docs                                                               | No conflict unless you also edit the same starter doc |

Prefer **registration** over forking a component: add a theme pack, a screen pack, or a slot override
instead of editing `src/components/*`. That is exactly what the three-layer theming engine is for
(see `docs/specs/THEMING_SPEC.md`).

### Core-owned paths — do not edit

Treat these as starter code. Changes here are the most common cause of upgrade conflicts:

- `src/modules/*` — domain logic (auth, catalog, cart, orders, booking, payments, jobs, …).
- `src/infrastructure/*` — database schema, client, migrations, storage adapters.
- `src/app/*` — App Router routes and Server Actions.
- `src/components/*` — shared UI (use slots or screens instead).
- `src/i18n/*`, `src/providers/*` — framework wiring.
- `drizzle/*`, `drizzle.config.ts` — migration chain and journal.
- `scripts/*`, `tests/*`, `.github/*` — tooling, verification, CI.
- `package.json`, `package-lock.json` — dependencies and scripts.
- `next.config.ts`, `tsconfig.json`, `tailwind.config.ts`, `postcss.config.mjs`,
  `vitest.config.ts`, `playwright.config.ts` — build and test configuration.
- `STARTER_VERSION` — the upstream version anchor; it is updated as part of an upgrade commit.

If you must patch a core file:

1. Keep it in a dedicated commit with a `core:` prefix so it is visible in `git log`.
2. Keep the patch as small as possible and add a test if the behavior is important.
3. Upstream the fix as a pull request when it is a general bug; the next tag will then carry it.
4. Expect to re-apply the patch after every upgrade.

---

## 3. Add the `upstream` remote and fetch tags

Run this once per copy:

```bash
git remote add upstream https://github.com/jtanori/com.git
# If upstream already exists but points at the wrong URL:
git remote set-url upstream https://github.com/jtanori/com.git
git fetch upstream --tags
```

Confirm the tags are available. `STARTER_VERSION` tells you what this copy was based on:

```bash
cat STARTER_VERSION
git tag --sort=-v:refname | head -n 10
```

> Do not paste remote URLs that contain credentials into issue trackers or PRs.

Then run the read-only preflight:

```bash
bash scripts/upgrade-check.sh --dry-run
```

The script refuses a dirty working tree, verifies the `upstream` remote, prints the current
`STARTER_VERSION`, lists newer `v*` tags, lists local core changes, and reports upstream migrations
that are not present locally. It prints file names and tags only, never environment values, and
makes no working-tree or database changes. Drop `--dry-run` to fetch tags first, or run
`git fetch upstream --tags` yourself and keep the dry-run mode.

---

## 4. Review the release before merging

Never merge a tag you have not reviewed. Replace `v0.1.1` with your current tag and `v0.1.2` with
the target tag:

```bash
git log --oneline v0.1.1..v0.1.2
git diff --stat v0.1.1..v0.1.2
git diff --name-only v0.1.1..v0.1.2 -- drizzle/
git show v0.1.2:drizzle/meta/_journal.json
```

Check for:

- **New migrations.** Any `drizzle/*.sql` file and a changed `drizzle/meta/_journal.json` means
  there is a database step. Read section 7 before merging.
- **New or renamed environment keys.** Compare `.env.example`; add only the **names** your
  deployment needs, and set values in your own environment. Never copy production secrets between
  copies.
- **Breaking changes.** Read the release notes, ADRs, and `docs/` changes that ship with the tag.
- **Files you also changed.** Those are the likely conflicts. The preflight script highlights the
  overlap.

If the diff is large, review it by area (`src/modules`, `src/app`, `drizzle/`, `scripts/`,
`.github/`) instead of reading one enormous patch.

---

## 5. Merge the tag, not `main`

Create a dedicated branch and merge the tag with an explicit merge commit:

```bash
git switch -c chore/upgrade-starter-v0.1.2
git merge --no-ff v0.1.2
```

Why a tag:

- A tag is immutable and points at a reviewed, deployed release.
- `main` moves; merging it mixes unreleased changes into your upgrade.
- A tag is easy to name in the upgrade PR, the rollback plan, and the evidence report.

If you need a fix that is only on `main`, either wait for the next tag or cherry-pick it
deliberately into a separate commit and record why. Do not merge `main` as a shortcut.

---

## 6. Conflict policy

Conflicts are expected at the seams and wherever you patched a core file.

1. **Keep custom behavior at the seams.** Re-apply brand, theme, screen, message, and configuration
   changes to the supported surfaces. Do not copy upstream core files over your custom behavior.
2. **Re-apply core patches deliberately.** Never resolve a core conflict with a blanket
   `git checkout --theirs` or `git checkout --ours`. Read each hunk and keep the smallest correct
   patch.
3. **Leave `.env*` alone.** These files are gitignored, so a merge cannot overwrite them. Do not add
   them to the merge.
4. **Regenerate lockfiles.** If upstream changed `package.json`, accept the dependency change and run
   `npm install` (or `npm ci` in CI) rather than hand-merging `package-lock.json`.
5. **Treat upstream migrations and the journal as immutable.** See section 7.
6. **Verify after resolving.** A conflict-free merge is not a working upgrade; run section 8.

Commit the merge only after the conflict resolution is coherent. Do not squash the upstream history
away; it is useful for the next upgrade and for rollback.

---

## 7. Database caveat: one `drizzle/` journal

Drizzle applies migrations as one ordered chain: numbered SQL files in `drizzle/` plus
`drizzle/meta/_journal.json`, which records each entry's `idx` and tag. The starter ships one journal.
Upstream and downstream both append to it.

That creates two predictable problems:

- **Journal conflict.** Both sides add an entry to `_journal.json`, usually at the same `idx`, so Git
  reports a conflict in that file on almost every upgrade that changes the schema.
- **Ambiguous numbering.** `drizzle-kit generate` chooses the next index from the branch it runs on.
  Two branches generated independently can produce the same `NNNN_` prefix and two different
  "next" migrations.

### Recommended workaround: do not add downstream DDL

For most storefront customizations you do not need a schema change. Use existing tables, the
DB-backed content/settings records, JSON columns, or configuration. No downstream migration means no
journal conflict.

### If you need a custom schema

Isolate it from the starter journal. Keep upstream `drizzle/` untouched and run your own migration
chain **after** upstream:

1. Put downstream SQL and its own `meta/_journal.json` in a separate directory (for example
   `drizzle-downstream/`).
2. Add a separate Drizzle config and migration runner for that directory.
3. Apply order: `npm run db:migrate` (upstream chain), then your downstream runner.
4. Never edit or renumber upstream entries and never merge the two journals.

### If you must share the single journal

- Generate downstream migrations **only after** merging the upstream tag.
- Always append at the end; never reuse or renumber an upstream `idx`.
- Review `drizzle/meta/_journal.json` by hand and keep the upstream entries in their original order.
- Never edit a migration that has already been applied.
- Follow the expand/contract rule in
  [`ADR-029`](../adr/ADR-029-database-migration-workflow.md): ship additive/expand migrations before
  the code that needs them, and ship destructive/contract changes in a later release after a
  backup exists. Rollback is redeploying previous code against the expanded schema, not an automatic
  down migration.

Before applying a contract migration, take a database backup (or a Neon branch/snapshot) and record
it in the upgrade PR.

---

## 8. Verify after the upgrade

> **Release verification fixtures:** keep `release.yml`'s CI-only
> `BETTER_AUTH_SECRET`, `ORDER_PROOF_SECRET`, `EMAIL_PROVIDER=mailpit`, and
> `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true` when merging upstream. They run the
> production-build E2E only; the production release contract still uses the
> real `PROD_*` values. A fork without them will hang or fail at Gate 6.

Run the preflight first, then install, migrate, and run the full gate:

```bash
bash scripts/upgrade-check.sh --dry-run
npm ci
npm run db:migrate
bash scripts/verify.sh
```

- `npm run db:migrate` applies the merged upstream chain exactly once.
- `bash scripts/verify.sh` runs the six gates (typecheck, lint, unit, integration, build, E2E) and
  writes evidence to `reports/`.
- Start local infrastructure with `docker compose up -d` if integration or E2E checks need Postgres,
  MinIO, and Mailpit.
- For a production release, also run `bash scripts/release-audit.sh` and follow the release workflow.
- Check `.env.example` for new key **names** and set the values in your own environment. Never copy
  production values between copies.

Do not mark the upgrade complete until the verification report is green and a smoke test of your
customized storefront has passed.

---

## 9. Rollback

Prepare the rollback before merging:

- Tag or record your current downstream commit (`git tag pre-upgrade-<date>` or note the SHA).
- Take a database backup or Neon branch/snapshot before any contract migration.
- Keep the previous deployment available.

If the upgrade fails:

- **Code:** redeploy the previous downstream tag/commit. If the merge is already pushed, revert the
  merge commit on a new branch/PR; do not force-push shared history.
- **Database:** additive/expand migrations are backward-compatible; previous code can normally run
  against the expanded schema. If a contract migration ran, restore the pre-upgrade backup. Do not
  rely on an automatic down migration (ADR-029).
- **Environment:** restore only the values you changed; never overwrite `.env.production` with a copy
  from another environment.

Record the rollback decision and the restored backup in the upgrade PR or incident note.

---

## 10. Upgrade PR checklist

- [ ] `STARTER_VERSION` matches the tag this copy is based on; `upstream` is configured.
- [ ] `git fetch upstream --tags` completed and the target is a stable `v*` tag, not `main`.
- [ ] `bash scripts/upgrade-check.sh --dry-run` ran on a clean tree and its findings were reviewed.
- [ ] `git log --oneline <current>..<target>` and the `drizzle/` diff were reviewed.
- [ ] The tag was merged with `git merge --no-ff <target>`; conflicts were resolved at the seams.
- [ ] `npm ci` and `npm run db:migrate` completed; `bash scripts/verify.sh` is green.
- [ ] New environment keys were added by **name** only; no secrets were copied or committed.
- [ ] A database backup/rollback plan is recorded for any contract migration.
- [ ] A customized-storefront smoke test passed.
- [ ] The PR body includes the target tag, the verification evidence, and the rollback plan.

---

## Related documents

- [`INTEGRATION_GUIDE.md`](./INTEGRATION_GUIDE.md) — Pattern A/B/C integration and customization.
- [`ADR-029`](../adr/ADR-029-database-migration-workflow.md) — migration workflow and expand/contract.
- [`ADR-030`](../adr/ADR-030-continuous-documentation-sync.md) — documentation is part of done.
- [`DATABASE-MIGRATIONS.md`](./DATABASE-MIGRATIONS.md) — pooled/direct URLs, phases, maintenance mode.
- [`STARTER-DISTRIBUTION.md`](../planning/future/STARTER-DISTRIBUTION.md) — long-term alternatives to
  fork + merge.
