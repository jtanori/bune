# Forking this starter for a new production site

This guide is the end-to-end path for taking this repository, creating a
site-specific copy, deploying it to its own Vercel project and domain, giving it
a new theme, and keeping the copy upgradeable from this repository.

It is intentionally a **fork runbook**, not a replacement for the reference
material:

- [`FORK-SETUP-AGENT-HANDOFF.md`](FORK-SETUP-AGENT-HANDOFF.md) — the delegated
  agent brief for the fork, repository setup, Vercel link, secrets, and first
  rehearsal deploy.
- [`../operations/DEPLOYMENT.md`](../operations/DEPLOYMENT.md) — the production
  environment matrix, secret stores, preflight, and troubleshooting.
- [`STARTER-UPGRADES.md`](STARTER-UPGRADES.md) — merging future `v*` releases.
- [`../specs/THEMING_SPEC.md`](../specs/THEMING_SPEC.md) — token/pack rules.
- [`../guides/DESIGN-SYSTEM-CONTRIBUTING.md`](DESIGN-SYSTEM-CONTRIBUTING.md) —
  how to make UI changes without breaking the design-system gates.

> **One repository per site.** Do not deploy two sites from one branch by
> switching environment variables. Each site gets its own repository, Vercel
> project, database, storage bucket, email sender, and secrets.

## 0. Decide the model before forking

There are two different kinds of work, and they should not share a branch
strategy:

| Work                                                                            | Where it belongs | Why                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Brand, theme, navigation, copy, policies, content, site-specific config         | The fork         | These are supported seams and merge cleanly.                                                                                                                                                           |
| Generic bug fixes, performance work, new domain modules, migrations, CI changes | Upstream first   | `src/modules`, `src/app`, `src/infrastructure`, `drizzle/`, `scripts/`, `.github/`, and `package.json` are core-owned. Fixing them only in the fork turns every future upgrade into a manual conflict. |

**Recommended model:** keep the fork for the site, and land generic fixes such
as [#176](https://github.com/jtanori/com/issues/176) upstream. Tag a release,
then merge that tag into the fork. `STARTER-UPGRADES.md` calls this the
"downstream copy" model and it is the supported path.

If the schedule requires fixing generic issues in the fork first:

1. Put those changes in a dedicated `core:` commit series.
2. Open the same change as a PR upstream as soon as it is stable.
3. Expect to resolve conflicts in those files after every upstream tag.
4. Do not merge upstream `main` into the fork as a shortcut; merge tags only.

A GitHub **fork** keeps the upstream relationship and lets you open PRs back.
A new repository created from a clone or ZIP also works, but you must add the
`upstream` remote yourself (see §11).

---

## 1. Create and configure the repository

### 1.1 Create the copy

Fork under the account or organisation that will own the site:

```bash
gh repo fork jtanori/com --org <owner> --clone
cd <repo>
```

Or create the repository in the GitHub UI and push the starter tree to it. In
either case, set `origin` to the new repository and `upstream` to the starter:

```bash
git remote -v
git remote add upstream https://github.com/jtanori/com.git  # if missing
git fetch upstream --tags
git remote -v
```

`origin` is where you push and deploy. `upstream` is read-only; never push to it
from the fork.

### 1.2 Repository settings

Configure these once, before the first release:

- **Default branch:** `main`.
- **Actions:** forks often have workflows disabled. Open **Actions** and enable
  them. The release workflow uses `actions/checkout` and `setup-node`; if the
  organisation restricts actions, allow those.
- **Workflow permissions:** allow GitHub Actions to create and approve pull
  requests only if your process needs it. The release job declares its own
  `contents: write`, `actions: read`, `checks: read`, and `deployments: write`.
- **Secret scanning and push protection:** enable both. Production values never
  go in Git, but this catches mistakes.
- **Dependabot alerts and security updates:** enable.
- **Branch protection / ruleset for `main`:**
  - require a pull request before merging;
  - require the status checks that gate a release: `Full System Verification`,
    `Schema drift`, `Migration phase`, `Migration rehearsal`, `Secret scan`,
    `Dependency audit`;
  - require branches to be up to date;
  - block force pushes and deletions.
- **Tag protection for `v*`:** restrict who can create or delete release tags.
- **Description and topics:** set them so operators know which site this copy
  serves.

Do **not** edit `STARTER_VERSION` by hand. It is the upstream anchor and is
updated only as part of a deliberate upgrade merge.

### 1.3 Create the `production` environment

The release workflow reads environment secrets and repository variables from a
GitHub environment named `production`.

```bash
gh api --method PUT repos/<owner>/<repo>/environments/production
gh api repos/<owner>/<repo>/environments/production
```

In **Settings → Environments → production**:

- Deployment branches and tags: `main` and `v*` only.
- Add required reviewers if the plan supports them. The tag/manual-dispatch gate
  and `RELEASE_GATE_ENABLED` still apply on plans where reviewers are unavailable.
- Leave the secrets empty for now; §5 pushes them.
- Add repository variables (not secrets):

```bash
gh variable set RELEASE_GATE_ENABLED --body false
gh variable set LEGAL_ROUTES_ENABLED --body false
```

Keep the release gate closed until Neon, Vercel, the domain, and every secret are
configured.

---

## 2. Bootstrap locally

Use the normal local stack before touching production:

```bash
cp .env.example .env.local
# Edit .env.local. Never overwrite an existing file with production values.
docker compose up -d
npm ci
npm run db:migrate
npm run db:seed
npm run doctor
npm run dev
```

Open `http://localhost:3000`. Then run the full local gate:

```bash
npm run verify
```

`db:seed` is demo data for local/CI only. It creates demo accounts and must never
be run against production. The release workflow has its own production seed path
(migrations plus the legal seed) and does not run the demo seed.

If Docker is unavailable, follow
[`SANDBOX-TOOLCHAINS.md`](SANDBOX-TOOLCHAINS.md) and record what the substitute
does not prove. A stub is not evidence of Mailpit, MinIO, or provider behavior.

---

## 3. Provision production infrastructure

You need four external services before the first release. The exhaustive matrix
is in [`DEPLOYMENT.md` §4](../operations/DEPLOYMENT.md#4-production-environment-matrix);
this is the fork-specific checklist.

### 3.1 PostgreSQL (Neon or equivalent)

1. Create one production project in the region closest to the Vercel function
   region.
2. Create distinct runtime and migration principals.
3. Record:
   - the **pooled** URL (hostname contains `-pooler`) → `DATABASE_URL`;
   - the **direct** URL → `DATABASE_URL_UNPOOLED`.
4. Use TLS (`sslmode=verify-full&sslrootcert=system`) and verify both endpoints
   independently. The preflight checks URL shape, not live certificate
   validation or effective privileges.
5. Create an API key and record the project ID for `NEON_API_KEY` /
   `NEON_PROJECT_ID`. The release workflow uses them for the pre-migration branch
   backup.
6. Choose a strong `BACKUP_PASSPHRASE` for the encrypted `pg_dump` fallback.

Do not create per-PR preview databases. Preview deployments must never receive
the production database URL.

### 3.2 Object storage

Provision a private S3-compatible bucket (AWS S3, Cloudflare R2, etc.):

- `S3_ENDPOINT`
- `S3_ACCESS_KEY_ID`
- `S3_SECRET_ACCESS_KEY`
- `S3_BUCKET_NAME`
- `S3_REGION`
- `S3_FORCE_PATH_STYLE` when the provider requires it

Do not use the local MinIO credentials (`commerce` / `commerce-dev`) in
production. Deliverables are private; public bucket access is not a shortcut.

### 3.3 Email

Production mail is HTTP, not SMTP:

- `EMAIL_PROVIDER=resend`
- `RESEND_API_KEY`
- `EMAIL_FROM` — a sender on a domain you have verified with the provider
- `EMAIL_REPLY_TO` — optional store default
- `CONTACT_EMAIL` — required contact destination
- `UNSUBSCRIBE_SECRET` — `openssl rand -base64 32`; rotating it expires every
  unsubscribe link already sent

Add the provider's SPF/DKIM records to the sending domain before the first
release. `mailpit` and `smtp` fail the production email gate because neither can
deliver. See [`EMAIL-PROVIDERS.md`](EMAIL-PROVIDERS.md).

### 3.4 Payments, jobs, and optional services

- `CRON_SECRET` — a long random value; the worker fails closed without it.
- `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` — leave empty to disable Stripe.
- `CONEKTA_PRIVATE_KEY` / `CONEKTA_WEBHOOK_SECRET` — leave empty to disable
  Conekta.
- Webhook endpoints are `https://<domain>/api/webhooks/stripe` and
  `https://<domain>/api/webhooks/conekta`. Create the provider endpoints after
  the domain is live and copy the real signing secrets.
- Optional LLM and monitoring values are listed in the matrix; missing values
  warn rather than block.

`BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` are **not pushed by the bulk script**.
Set them manually in Vercel (Production scope). `BETTER_AUTH_SECRET` signs session
tokens; the app fails closed without it, and rotating it revokes every session.

---

## 4. Link the Vercel project and the domain

### 4.1 Create and link the project

1. In Vercel, create a project from the new GitHub repository (or use
   `vercel link` and then connect the repository in the dashboard). The release
   workflow deploys an exact SHA through the Vercel API and requires the project
   to have a linked Git repository.
2. Set **Node.js 20.x**, matching `engines.node >= 20.9.0`.
3. Set the function region to match the database region.
4. Disable automatic Git deployments for the production branch. The release
   workflow is the only production deploy path.
5. Keep previews disabled, or scope every production secret to **Production
   only**. Never give Preview the production database, storage, payment keys,
   `CRON_SECRET`, or `OWNER_SETUP_TOKEN`.

Locally:

```bash
vercel login
vercel link
cat .vercel/project.json   # projectId and orgId; .vercel/ is gitignored
```

Record `projectId` as `VERCEL_PROJECT_ID` and `orgId` as `VERCEL_ORG_ID` in
`.env.production`. Create a **project-scoped** Vercel token and record it as
`VERCEL_TOKEN`. Do not use an all-projects personal token.

### 4.2 Add the domain

Do this before filling `APP_URL` so the URLs are final:

1. Vercel → Project → **Domains** → add the production domain.
2. Add the DNS records Vercel shows at the registrar.
3. Wait for the domain to show **Valid** and HTTPS to be issued.
4. Choose one canonical host (apex or `www`) and redirect the other.
5. Set both `APP_URL` and `NEXT_PUBLIC_APP_URL` to the canonical
   `https://<domain>` origin. They must match.

Optional:

- `COOKIE_DOMAIN` only when cookies must be shared across subdomains; leave it
  empty for host-only cookies.
- `CORS_ALLOWED_ORIGINS` only for a headless client.

If the domain changes later, update both URL variables, push them again, and
run a new release. Do not rely on a Vercel environment edit alone to update the
GitHub `PROD_*` audit copies.

---

## 5. Fill `.env.production` and push the secrets

### 5.1 Fill the file

```bash
cp .env.production.example .env.production
# Edit every required value. The file is gitignored; never commit it.
git check-ignore -v .env.production
```

Use the matrix in [`DEPLOYMENT.md` §4](../operations/DEPLOYMENT.md#4-production-environment-matrix)
and the comments in the example file. At minimum, a production site needs:

- database: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`
- public URLs: `APP_URL`, `NEXT_PUBLIC_APP_URL`
- jobs: `CRON_SECRET`
- storage: `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`,
  `S3_BUCKET_NAME`
- email: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`,
  `CONTACT_EMAIL`, `UNSUBSCRIBE_SECRET`
- deploy: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`,
  `NEON_API_KEY`, `NEON_PROJECT_ID`, `BACKUP_PASSPHRASE`

Do not put `MAILPIT_URL`, the local MinIO credentials, CI webhook secrets, or
placeholder values in this file. The checker blocks localhost, local S3
defaults, CI webhook secrets, placeholders, and non-HTTPS public URLs before any
write.

### 5.2 Check, dry-run, apply

```bash
npm run env:check -- --file .env.production
npm run env:push:all -- --file .env.production          # dry-run
npm run env:push:all -- --file .env.production --apply  # write both stores
```

The script:

- writes Vercel values to **Production** scope through the project-scoped API;
- writes GitHub environment secrets to `production` using `gh` over stdin;
- skips existing keys unless `--force` is passed;
- never prints a value;
- refuses a git-tracked env file.

Useful variants:

```bash
# Only the owner bootstrap values, while claiming the first owner.
npm run env:push:vercel -- --file .env.production --include-temp --only OWNER_SETUP_TOKEN,OWNER_SETUP_EMAIL

# Re-push one value after a rotation.
npm run env:push:all -- --file .env.production --apply --force --only CRON_SECRET
```

### 5.3 Manual Vercel values

`BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` are deliberately not in the bulk
script. Add them in Vercel → Project → Settings → Environment Variables →
Production. `BETTER_AUTH_URL` should be the canonical origin. Never put either
value in a committed file.

### 5.4 Verify names only

```bash
gh secret list --env production
gh variable list
vercel env ls production
```

Do not paste values into issues, PRs, or chat. If a value leaks, rotate it in
the provider and re-push both stores.

---

## 6. First production release

The release path is the GitHub **Production Release** workflow. A push to
`main` does not deploy, and `vercel deploy --prod` is not a release.

### 6.0 Brand-new database bootstrap (read this first)

The release workflow runs preflight **before** migrations. Legal preflight now
accepts a genuinely empty database as a verified fresh bootstrap **only** when
all of these are true:

- no `legal_settings`, `legal_documents`, or `legal_document_versions` tables;
- no `drizzle.__drizzle_migrations` journal;
- the migration plan has zero applied migrations;
- the `public` schema has zero relations (tables, views, or foreign tables).

In that case it records `legal-bootstrap-readiness: warn/skip` and permits the
normal order: preflight → backup → expand migrations → legal seed →
post-migration legal gate → deploy. The post-migration gate is still decisive; the
deferral is not launch clearance.

Anything else is still blocked. In particular, a database with **any** public
relation but no journal is not a fresh bootstrap; stop and investigate instead
of dropping tables to force the exception. The same applies to an outage, a
partial legal schema, a mismatched journal hash/count, or live-unready data.

Do not bypass or weaken preflight. If the check blocks and the database is not
completely empty, diagnose the actual schema state before the first release.

The same fresh-empty proof also permits **contract-phase migrations** such as
`0013_audit_immutability` to run as part of the initial schema. Without it, a new
fork cannot release `main`. An existing database still uses the separate contract
workflow.

### 6.1 Before opening the gate

- The new repository's `main` CI is green.
- The `production` environment exists with the secrets from §5.
- The domain is valid and `APP_URL` / `NEXT_PUBLIC_APP_URL` match it.
- A preflight dry-run looks sane:

```bash
npx tsx scripts/deploy/preflight.ts --tag v0.1.0 --sha "$(git rev-parse HEAD)" --dry-run
```

- The legal database path has been reviewed:
  [`LEGAL-COMPLIANCE.md`](LEGAL-COMPLIANCE.md) and the first-release checklist in
  [`OPERATIONS.md`](../operations/OPERATIONS.md#first-production-release-checklist).
  For a brand-new database, confirm it is genuinely empty and see §6.0. Do not
  run `db:seed` against production.

Then open the gate:

```bash
gh variable set RELEASE_GATE_ENABLED --body true
```

### 6.2 Publish the release

```bash
git switch main
git pull --ff-only
git tag -a v0.1.0 -m "First production release for <site>"
git push origin v0.1.0
gh release create v0.1.0 --title "v0.1.0 — <site>" --notes "First production release."
```

Or dispatch the workflow manually with a tag or a SHA reachable from `main`:

```bash
gh workflow run release.yml -f tag=v0.1.0
```

Approve the `production` environment if required, then watch:

```bash
gh run list --workflow release.yml --limit 5
gh run watch <run-id>
```

The workflow runs the full verification gates, exact-SHA CI assertion, preflight,
backup, expand migrations, the legal seed, migration safety checks, deployment,
smoke, and evidence capture. Do not run production migrations by hand while it
is running.

### 6.3 Claim the owner and remove the bootstrap token

1. Set `OWNER_SETUP_TOKEN` (32+ random bytes) and optionally
   `OWNER_SETUP_EMAIL` in Vercel before the release that will be used for
   claiming, or push them with `--include-temp`.
2. After the site is live, open `/<locale>/owner-setup` and claim ownership.
3. Remove the token from Vercel:

```bash
vercel env rm OWNER_SETUP_TOKEN production --yes
vercel env rm OWNER_SETUP_EMAIL production --yes
```

4. Run another release (a new patch tag, or a workflow dispatch of the same SHA)
   so the running deployment no longer exposes the bootstrap route.
5. Confirm `/<locale>/owner-setup` returns 404.

### 6.4 Legal and store setup

In the owner admin:

- review the legal identity and both locales;
- publish reviewed legal documents;
- switch compliance mode to `live` only when readiness is clean;
- complete the setup wizard at `/<locale>/admin/setup`;
- configure store settings: brand, currency, shipping, email sender, payments.

Templates are marked `DRAFT — REQUIRES LEGAL REVIEW` until the owner publishes a
reviewed version. This guide is not legal advice.

### 6.5 Post-deploy verification

```bash
curl -fsS https://<domain>/api/health
curl -fsS https://<domain>/api/ready
```

Then check, in a browser:

- `/<locale>` home;
- `/<locale>/catalog` and a product page;
- cart and checkout entry;
- contact and newsletter forms;
- `/status`;
- both configured locales.

Record the health/ready output, the release run URL, the deployment ID, and the
smoke result in the release evidence.

---

## 7. Create the site theme

A theme is either a **preset** (tokens only) or a **ThemePack** (tokens plus
optional slot overrides). For a distinct production site, use a ThemePack with a
unique id such as `site-<name>`.

### 7.1 Choose the customization surface

| Need                                                      | Surface                                                                               |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Brand name, logo, colors, locale, currency, shipping, nav | `src/config/brand.ts`, `policy.ts`, `features.ts`, `navigation.ts`, `store.config.ts` |
| Tokens and component surfaces                             | A new ThemePack under `src/themes/packs/<id>/`                                        |
| Full-screen layout changes                                | A screen pack under `src/themes/screens-packs/<id>/`                                  |
| Copy and translations                                     | `messages/en.json`, `messages/es-MX.json`                                             |
| Content, legal text, store settings                       | Admin UI or seeds; never hard-code into components                                    |

Do **not** edit `src/components/*`, `src/modules/*`, `src/app/*`, or
`drizzle/*` for visual work. Use slots and screens.

### 7.2 Extract the design into tokens

Use the existing prompt workflow:

1. [`../prompts/THEME_EXTRACTION_PROMPT.md`](../prompts/THEME_EXTRACTION_PROMPT.md)
   with the design reference or screenshots.
2. [`../prompts/THEME_IMPORT_PROMPT.md`](../prompts/THEME_IMPORT_PROMPT.md) to
   turn the extracted values into a ThemePack module.

The pack must supply the full required semantic color set in light and dark
(the spec's 64 colors), the type/space/shape/elevation/motion/layout families,
and the required contrast pairs. Copy the structure of
`src/themes/packs/atelier-sample/index.ts`; do not invent a parallel token format.

### 7.3 Create and validate the pack

```bash
mkdir -p src/themes/packs/site-<name>
# Add index.ts with the ThemePack (name, version, description, author, preset, optional slots)
npm run theme:import -- src/themes/packs/site-<name>/index.ts
```

The importer validates the pack shape, the required colors in both modes, the
contrast pairs, slot names against `StorefrontSlotName`, and component-token
aliases. Treat warnings as defects.

### 7.4 Register and activate it

A pack is inert until it is in all three static registries and selected at
runtime:

1. `src/themes/preset-catalog.ts` — add the preset to `BUNDLED_THEME_PRESETS`
   (generates CSS and appears in the switcher).
2. `src/themes/types.ts` — add `{ id, name }` to `BUNDLED_THEME_OPTIONS` (the
   closed cookie allowlist).
3. `src/themes/activate.ts` — add the pack to `BUNDLED_THEME_PACKS` so
   `activateThemePacks()` registers it.
4. `src/config/theme.ts` — select it with configuration:
   - replace this fork's `bune-retail` entry in `activeThemeConfig.themePacks` with the **pack id**;
   - keep a core fallback in `activeTheme` and let the selected pack provide the default preset.
     Bune Lite runs alone and pins its preset globally, not mode or density.

Setting `activeTheme` alone is not enough. An unregistered preset resolves
silently to `minimal-mono`; verify the visible result rather than trusting the
config.

### 7.5 Generate, check, and verify

```bash
npm run theme:css
npm run theme:check        # deterministic freshness + gzip budget
npm run typecheck
npm run lint
npm run verify
```

Capture which surface changed (buttons, inputs, cards, body text) and check it in
both modes and densities. A pack that validates but changes no pixel is not
integrated.

### 7.6 Optional screen pack

Only when a full-screen layout must differ from the default:

```bash
npm run screens:import -- ./path/to/screens-pack/index.ts
```

Then add it to `BUNDLED_SCREEN_PACKS` in `src/themes/activate.ts` and select it in
the theme configuration. Follow
[`STEP_2_INTEGRATE_WITH_COMMERCE_STARTER_PROMPT.md`](../prompts/STEP_2_INTEGRATE_WITH_COMMERCE_STARTER_PROMPT.md).
Screen packs do not carry tokens; keep the token pack separate.

### 7.7 Keep the pack upgradeable

- Keep the pack in its own files under `src/themes/packs/site-<name>/` and
  `src/themes/screens-packs/site-<name>/`.
- Keep the registration edits small and in the expected seams.
- Do not add a second component when an existing one fits; search
  `../specs/COMPONENT-CATALOG.md` first.
- If the upstream starter adds a pack with the same id, rename yours rather than
  resolving the conflict by deleting one.

---

## 8. Deploy the theme

Theme code is application code, so it follows the same release path:

1. Commit the pack, registrations, config, and messages on a branch.
2. Run `npm run verify` and open a PR. CI must run `catalog:check`,
   `theme:check`, and the design-system audit.
3. Merge to `main`.
4. Tag and publish a new release (`v0.1.1` or later).
5. Watch the release workflow and smoke the deployed site.

Do not change production by editing Vercel environment variables to point at an
unregistered pack. `THEME_PACKS` selects a **bundled** name; a name that is not
in either bundled map warns and uses the configured list. Empty/unset uses that same list.
Set `THEME_PACKS=none` for a pack-free deployment. Verify the actual remote value: empty values
are not pushed and do not remove an earlier override.

After deploy, verify:

- `<html data-theme="site-<name>">` on the rendered page;
- primary/secondary buttons, inputs, cards, and body text;
- light/dark and both densities;
- both locales;
- no horizontal overflow or contrast regressions on mobile.

---

## 9. Domain, cookies, and provider callbacks

The domain is part of the release contract, not an afterthought:

| Concern          | Check                                                                      |
| ---------------- | -------------------------------------------------------------------------- |
| Canonical origin | `APP_URL` = `NEXT_PUBLIC_APP_URL` = `https://<domain>`                     |
| Alternate host   | Redirect `www` ↔ apex in Vercel Domains                                    |
| Cookies          | Leave `COOKIE_DOMAIN` empty unless cross-subdomain cookies are required    |
| Email            | Sender domain SPF/DKIM verified; `EMAIL_FROM` uses it                      |
| Stripe           | Webhook endpoint uses the live domain and the real signing secret          |
| Conekta          | Same, with the Conekta webhook secret                                      |
| Headless clients | `CORS_ALLOWED_ORIGINS` lists only real origins                             |
| HSTS             | The app already sends HSTS; confirm HTTPS is valid before enabling traffic |

If the domain changes after launch, update the env values, re-push them, run a
new release, and update provider webhook endpoints. Do not leave the GitHub
`PROD_*` copies at the old origin; preflight compares them with runtime.

---

## 10. Go-live and post-launch operations

### 10.1 Launch checklist

- [ ] `main` CI green; required checks enforced by branch protection.
- [ ] `production` environment exists with the correct secrets and variables.
- [ ] Domain valid, HTTPS issued, canonical host chosen.
- [ ] `APP_URL` and `NEXT_PUBLIC_APP_URL` match the canonical host.
- [ ] Database is the production project; runtime and migration principals differ.
- [ ] Storage bucket is private; local MinIO credentials are absent.
- [ ] Email sender is verified; `EMAIL_PROVIDER=resend`; contact destination set.
- [ ] `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` are set manually in Vercel.
- [ ] Payment webhooks point at the live domain, or payments are intentionally off.
- [ ] `RELEASE_GATE_ENABLED=true` only after the rest of this list is true.
- [ ] First release run is green: preflight, backup, migrations, legal seed,
      deploy, smoke, evidence.
- [ ] Owner claimed; `OWNER_SETUP_TOKEN` removed; setup route returns 404.
- [ ] Legal documents reviewed and published; compliance mode is `live` when ready.
- [ ] Theme is visible on the real domain; both locales and modes checked.
- [ ] Health, readiness, catalog, PDP, cart, checkout entry, contact, newsletter,
      and status page smoke-tested.

### 10.2 Ongoing operations

- Rotate `VERCEL_TOKEN`, `NEON_API_KEY`, `CRON_SECRET`, `BACKUP_PASSPHRASE`, and
  provider webhook secrets after the first release and on a schedule. Update
  Vercel and the GitHub `PROD_*` copies in the same change.
- Keep the release evidence artifacts and the deployment/backup IDs.
- Monitor `/api/health`, `/api/ready`, `/status`, and the provider dashboards.
- Run a restore drill before relying on backups. See
  [`../operations/OPERATIONS.md`](../operations/OPERATIONS.md) and issue #80.
- Do not use `vercel deploy --prod`, `git push` to `main`, or a manual
  `db:migrate` against production as a release shortcut.

### 10.3 Known gaps to assess before launch

These are open in the starter and are not all launch blockers, but the owner
should make an explicit decision:

| Issue                                             | Relevance to a new site                                                                                   |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [#176](https://github.com/jtanori/com/issues/176) | Storefront query performance and catalog pagination. Assess with the real catalog size.                   |
| [#83](https://github.com/jtanori/com/issues/83)   | CDN/ISR and tag invalidation. Browsing pages are dynamic today; plan caching separately.                  |
| [#79](https://github.com/jtanori/com/issues/79)   | Sentry/error tracking and external uptime paging are not complete. Use provider-level checks until then.  |
| [#80](https://github.com/jtanori/com/issues/80)   | Backup restore drill and rollback rehearsal need operator inputs. Run one before launch.                  |
| [#77](https://github.com/jtanori/com/issues/77)   | Postgres RLS is staged, not fully enforced. Do not treat it as an isolation boundary yet.                 |
| [#175](https://github.com/jtanori/com/issues/175) | The full contact helpdesk (replies, notes, assignment, search, export) is not built.                      |
| [#60](https://github.com/jtanori/com/issues/60)   | The starter's downstream-upgrade evidence still needs one real downstream run; this fork can be that run. |

A controlled launch can proceed with these documented, provided the owner
accepts the operational mitigations. Do not describe the site as fully
"production ready" without that decision.

---

## 11. Integrating work back upstream

### 11.1 The rule

Fix generic code **upstream**, tag it, and merge the tag into the fork. The fork
should contain brand, theme, content, and configuration changes, not a second
copy of the core.

If the fork must lead:

- keep each generic fix in a `core:` commit;
- open it as a PR upstream;
- after it lands, merge the next `v*` tag and drop the local patch.

### 11.2 Add the upstream remote

```bash
git remote add upstream https://github.com/jtanori/com.git
git fetch upstream --tags
cat STARTER_VERSION
git tag --sort=-v:refname | head -n 10
bash scripts/upgrade-check.sh --dry-run
```

The preflight refuses a dirty tree, verifies `upstream`, prints the current
anchor and newer tags, lists local core changes, and reports upstream migrations
that are not present locally. It prints names only, never values.

### 11.3 Merge a release, not `main`

```bash
git switch -c chore/upgrade-starter-v0.1.2
git merge --no-ff v0.1.2
```

Review before merging:

```bash
git log --oneline v0.1.1..v0.1.2
git diff --stat v0.1.1..v0.1.2
git diff --name-only v0.1.1..v0.1.2 -- drizzle/
```

Then:

1. Resolve conflicts at the seams first. Never blanket-accept `--ours` or
   `--theirs`.
2. Regenerate the lockfile with `npm ci`/`npm install`; do not hand-merge it.
3. Keep `.env.production` and `.env.local` out of the merge.
4. Apply migrations in order: `npm run db:migrate`.
5. Run `bash scripts/verify.sh` and smoke the customized storefront.
6. Record the upgrade in the PR, including the rollback tag/backup.

### 11.4 Migrations and the single journal

Upstream and downstream share one Drizzle journal. The supported rule is:

- **Do not add downstream DDL.** Use existing tables, settings, JSON columns,
  and configuration.
- If a site-specific schema change is unavoidable, isolate it in a separate
  `drizzle-downstream/` chain with its own config and runner; never merge the two
  journals.
- If you must share the journal, generate the downstream migration **after**
  merging the upstream tag, append only, and never renumber or edit applied
  migrations.

See [`STARTER-UPGRADES.md`](STARTER-UPGRADES.md) §7 and
[`ADR-029`](../adr/ADR-029-database-migration-workflow.md).

### 11.5 Rollback

Before merging an upgrade:

- tag the current downstream commit (`pre-upgrade-<date>`);
- take a database backup or Neon branch/snapshot;
- keep the previous Vercel deployment available.

If the upgrade fails, redeploy the previous downstream tag, or revert the merge
on a new branch. Do not force-push shared history. If a contract migration ran,
restore the backup; do not rely on an automatic down migration.

---

## Appendix A — Command checklist

```bash
# Repository
gh repo fork jtanori/com --org <owner> --clone
git remote add upstream https://github.com/jtanori/com.git
git fetch upstream --tags
gh api --method PUT repos/<owner>/<repo>/environments/production
gh variable set RELEASE_GATE_ENABLED --body false
gh variable set LEGAL_ROUTES_ENABLED --body false

# Local
cp .env.example .env.local
docker compose up -d
npm ci
npm run db:migrate
npm run db:seed
npm run doctor
npm run verify

# Vercel
vercel login
vercel link
cat .vercel/project.json
# Add the domain in the dashboard, then set APP_URL/NEXT_PUBLIC_APP_URL.

# Production env
cp .env.production.example .env.production
npm run env:check -- --file .env.production
npm run env:push:all -- --file .env.production
npm run env:push:all -- --file .env.production --apply
gh secret list --env production
vercel env ls production

# First release
npx tsx scripts/deploy/preflight.ts --tag v0.1.0 --sha "$(git rev-parse HEAD)" --dry-run
gh variable set RELEASE_GATE_ENABLED --body true
git tag -a v0.1.0 -m "First production release"
git push origin v0.1.0
gh release create v0.1.0 --title "v0.1.0" --notes "First production release."
gh run watch <run-id>

# Theme
npm run theme:import -- src/themes/packs/site-<name>/index.ts
npm run theme:css
npm run theme:check
npm run verify

# Upgrade later
bash scripts/upgrade-check.sh --dry-run
git switch -c chore/upgrade-starter-v0.1.2
git merge --no-ff v0.1.2
npm ci
npm run db:migrate
bash scripts/verify.sh
```

## Appendix B — Troubleshooting

| Symptom                                                 | Likely cause / fix                                                                                                           |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Release workflow does not start                         | `RELEASE_GATE_ENABLED` is not `true`, or the release is not published / the tag is not `v*`.                                 |
| Exact-SHA CI fails with `missing`                       | That commit never ran **Full System Verification**. Push it to `main`/a `v*` tag and wait for the run; do not bypass `ci-assert.ts`. |
| `production environment is missing`                     | Create it with the `gh api` command in §1.3.                                                                                 |
| Vercel `403` during env push                            | Token is not project-scoped, or `VERCEL_ORG_ID` does not match the team.                                                     |
| Vercel `404` on env push                                | Wrong `VERCEL_PROJECT_ID`, or the token cannot see the project.                                                              |
| `system-managed Vercel variable`                        | The key is injected by a Vercel integration; change it at the integration.                                                   |
| Release preflight blocks on the database                | Read the preflight output; do not bypass it. Confirm the production URL is the direct/migration URL where required.          |
| Domain shows `Invalid Configuration`                    | DNS records are missing or proxied incorrectly; recheck the exact records Vercel shows.                                      |
| Emails do not send                                      | `EMAIL_PROVIDER` is not `resend`, sender domain is unverified, or `EMAIL_FROM` is not on that domain.                        |
| Owner setup still works after claim                     | `OWNER_SETUP_TOKEN` is still in Vercel; remove it and run a new release.                                                     |
| Theme does not change                                   | Pack is not in all three registries, or `themePacks` does not include the pack id, or CSS was not regenerated (`theme:css`). |
| Upgrade merge conflicts in `drizzle/meta/_journal.json` | Expected. Follow §11.4; do not renumber upstream entries.                                                                    |
| Preview has production data                             | Move the value to Production scope, rotate it, and recreate the preview.                                                     |

## Appendix C — Reference links

- [Production deployment setup](../operations/DEPLOYMENT.md)
- [First production release checklist](../operations/OPERATIONS.md#first-production-release-checklist)
- [First-run setup wizard](../operations/SETUP.md)
- [Starter upgrade guide](STARTER-UPGRADES.md)
- [Integration patterns](INTEGRATION_GUIDE.md)
- [Legal compliance](LEGAL-COMPLIANCE.md)
- [Email providers](EMAIL-PROVIDERS.md)
- [Theming specification](../specs/THEMING_SPEC.md)
- [Design-system contributing](DESIGN-SYSTEM-CONTRIBUTING.md)
- [ADR-021 CI/CD deployment](../adr/ADR-021-cicd-deployment.md)
- [ADR-029 migration workflow](../adr/ADR-029-database-migration-workflow.md)
