# Fork setup — agent handoff packet

This packet is the brief for an agent that will create and configure a new
site-specific fork. It is deliberately scoped to the **repeatable, non-public
setup**: fork, repository configuration, local baseline, Vercel project, secrets,
and the first deployment to the Vercel default URL.

It stops before the human-only steps: DNS cutover, owner/legal activation, and
the full theme. See [`FORK-TO-PRODUCTION.md`](FORK-TO-PRODUCTION.md) for the
complete operator runbook and [`../operations/DEPLOYMENT.md`](../operations/DEPLOYMENT.md)
for the environment matrix.

**Workspace contract:** this packet is executed from the existing upstream/source
checkout. The fork is a separate clone at a new path. Do not modify, migrate,
deploy, or point the source checkout at production; its `.env.production`,
`.env.local`, and `.vercel/` belong to whatever deployment they already describe.

## 1. Mission

Take the fork from zero to a healthy, non-public production deployment on the
Vercel default URL, with:

- repository settings and the `production` environment configured;
- a green local baseline and a green hosted CI run;
- production secrets in Vercel and the GitHub `production` environment;
- one successful release through the release workflow;
- evidence and a written handoff for the owner.

Do **not**:

- cut over the production domain or change registrar DNS;
- claim the first owner or publish legal documents;
- build the full theme;
- create or import production products;
- run `db:seed` against production;
- run manual migrations or `vercel deploy --prod`.

## 2. Ask the owner first

Do not assume the brand, domain, locales, currency, product category, repository
location, or approval model. Ask the owner the questions below and wait for the
answers before running any command that creates a resource or changes a
repository.

1. What is the site/brand name, and is there a legal entity or public business
   name that must appear in the footer/legal pages?
2. What is the production domain, including the canonical host (apex or `www`)?
3. Is that domain already serving a live site? If yes, who owns the registrar and
   what is the approved cutover window?
4. Which locales are required, which is the default, and is translation content
   supplied or should the agent keep key parity with placeholder copy?
5. Which currency should the store display and charge in?
6. What is the product focus for launch (for example physical goods, digital
   products, services, or a single launch category), and are there category names
   that must be used?
7. Which GitHub org/account and repository name should own the fork, and should
   it be public or private?
8. Who is the owner, who approves production releases, and does the `production`
   environment require reviewers?
9. Where will the filled `.env.production` live, and how will the agent access it
   without exposing values in chat or logs?
10. Should the first deploy use the Vercel default `*.vercel.app` URL, or a
    staging subdomain? Do not attach the production domain for the rehearsal.
11. Are payments enabled for the rehearsal, or should Stripe/Conekta stay empty?
12. Are the logo, favicon, brand colors, and approved copy available? If not,
    should the agent use a neutral placeholder and leave final branding for the
    theme phase?
13. Is email already verified at the provider, and who can add SPF/DKIM records?
14. Is there anything the agent must **not** touch (existing DNS, an existing
    deployment, a specific Vercel team, a compliance constraint)?
15. What is the target GitHub plan (Free/Pro/Team/Enterprise), and can the
    agent's authenticated account create the fork there, configure rulesets, and
    enable secret scanning? If not, who creates the fork and adds the agent as
    admin?
16. What is the source-checkout path (where this packet is being read) and the
    target path for the fork clone? They must be different directories.
17. Do the existing `.env.production` and `.vercel/project.json` in the source
    checkout belong to another deployment and must be left untouched? The agent
    must not copy or reuse them.
18. For Neon: which region, is the production database new and empty, are the
    runtime and migration users distinct, and are `NEON_API_KEY`,
    `NEON_PROJECT_ID`, and `BACKUP_PASSPHRASE` ready?
19. For object storage: provider, region, endpoint, path-style setting, and are
    credentials ready? They must not be the local MinIO defaults.
20. For Vercel: which team, who creates the project connected to the fork, who
    issues the project-scoped token, and which function region?
21. Who approves the `production` environment, and during what window? No
    approver means no rehearsal release.
22. May the agent run the full local `npm run verify` (Docker ports
    `5433`/`9002`/`8026`, local server on `3000`, Playwright browser)? If not,
    which gates are allowed?
23. May the agent generate missing random secrets (`CRON_SECRET`,
    `UNSUBSCRIBE_SECRET`, `BACKUP_PASSPHRASE`) without printing them, or must the
    owner supply every secret?
24. Confirm the first rehearsal tag. A fork inherits upstream tags; if
    `v0.1.0`/`v0.1.1` already exist, use the next available semver.
25. Should optional `LLM_*`, `SENTRY_DSN`, and `ANALYTICS_ID` stay empty for the
    rehearsal (warn-only), or be configured now?

After the answers, fill this table. Anything still marked `TBD` is a stop
condition.

| Item                             | Value                                |
| -------------------------------- | ------------------------------------ |
| Upstream                         | `https://github.com/jtanori/com.git` |
| Fork owner / org                 | `TBD`                                |
| Fork repository name             | `TBD`                                |
| Visibility                       | `TBD`                                |
| Site brand                       | `TBD`                                |
| Canonical domain (later)         | `TBD`                                |
| Primary locale                   | `TBD`                                |
| Secondary locale                 | `TBD`                                |
| Currency                         | `TBD`                                |
| Product focus                    | `TBD`                                |
| Owner contact                    | `TBD`                                |
| Release approver                 | `TBD`                                |
| Production environment reviewers | `TBD` (yes/no)                       |
| `.env.production` location       | `TBD` (gitignored; never in chat)    |
| Rehearsal URL                    | `https://<project>.vercel.app`       |
| Domain cutover owner             | `TBD` (human)                        |

## 3. Roles and responsibilities

| Activity                              | Setup agent | Owner / human | Release approver |
| ------------------------------------- | ----------- | ------------- | ---------------- |
| Fork and repo settings                | **R/A**     | I             | —                |
| Branch protection and required checks | **R**       | A             | —                |
| Local bootstrap and `verify`          | **R/A**     | I             | —                |
| Brand-minimum config                  | **R**       | A             | —                |
| Neon / S3 / Resend / payment accounts | C           | **R/A**       | —                |
| Vercel project creation and token     | C           | **R/A**       | —                |
| `.env.production` values              | C           | **R/A**       | —                |
| `env:check` / `env:push`              | **R**       | A             | —                |
| First release tag and workflow        | **R**       | A             | **A**            |
| DNS / domain cutover                  | C           | **R/A**       | —                |
| Owner claim and legal publish         | C           | **R/A**       | —                |
| Theme implementation and release      | Later agent | A             | A                |
| Go-live decision                      | I           | **R/A**       | C                |

`R` = responsible, `A` = accountable, `C` = consulted, `I` = informed.

## 4. Required inputs and access

### 4.1 GitHub

- `gh auth status` succeeds for an account that can create the fork and
  administer the repository.
- Permission to fork into the target org (or the owner creates the fork and adds
  the agent as admin).
- Permission to create environments, secrets, variables, rulesets, and tags.
- Actions enabled for the fork (forks often start with workflows disabled).
- Forking into an org, rulesets, and secret scanning/push protection depend on the
  org plan and the token scopes. `admin:org` may be required; if the agent lacks
  it, the owner creates the fork and adds the agent as repository admin.

### 4.2 Vercel

- A Vercel team/project owned by the site owner.
- A **project-scoped** token for `VERCEL_TOKEN`.
- `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` from the linked project.
- Permission to read/write Production environment variables.
- The project connected to the fork's GitHub repository; the release workflow
  deploys an exact SHA through the Vercel API.

A project-scoped token cannot be created before the project exists. The owner
creates the project (or provides a team token for creation), then the agent
links it and records the IDs.

### 4.3 Database and storage

- Neon (or equivalent) project with a pooled runtime URL and a direct migration
  URL.
- Distinct runtime and migration principals.
- `NEON_API_KEY` and `NEON_PROJECT_ID` for the pre-migration backup.
- `BACKUP_PASSPHRASE`.
- Private S3-compatible bucket: endpoint, region, access key, secret, bucket.

### 4.4 Email and payments

- Resend API key.
- Verified sending domain with SPF/DKIM.
- `EMAIL_FROM`, `CONTACT_EMAIL`, `EMAIL_REPLY_TO` (optional), and
  `UNSUBSCRIBE_SECRET`.
- Stripe/Conekta keys only if payments are being enabled for the rehearsal;
  otherwise leave them empty and record that choice.

### 4.5 Local tools

- Node.js 20.x (the repo requires `>=20.9.0`). Use 20 for local parity with
  Vercel; Node 22 is allowed by `engines` but record it and rely on CI.
- Docker Desktop or an equivalent local Postgres/MinIO/Mailpit stack.
- `gh`, `vercel`, `openssl`, `git`, and `npm`.
- A browser for Playwright if the local full gate is expected to run.

### 4.6 Secrets handoff

The owner fills `.env.production` at the agreed local path. The agent may read
and validate it but must never print, log, commit, paste, or summarize secret
values. The file is gitignored.

If a secret is missing, stop and ask for the key name — never invent a value.

### 4.7 Workspace and paths

The packet is read from the **source checkout** (the existing upstream clone).
The **fork checkout** is a separate directory. Record both in §2 before running
`gh repo fork` or `git clone`.

| Path            | Meaning                                        | Rule                                                                                                                |
| --------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Source checkout | Where the agent reads this packet and the docs | Read-only for this task. Do not create `.env.production`, `.vercel/`, branches, releases, or database changes here. |
| Fork checkout   | New directory for the site repository          | All setup actions happen here: `.env.local`, `.env.production`, `.vercel/`, tags, releases.                         |

If the source checkout already has `.env.production`, `.env.local`, or `.vercel/`,
they belong to an existing deployment. Do not open, copy, overwrite, or reuse
them. If the owner has not confirmed their ownership, stop.

The fork inherits upstream tags. Check the actual tag list before choosing a
release tag; do not assume `v0.1.0` is free.

### 4.8 Local Docker isolation

Docker is local development tooling, not part of the fork. This fork's compose
uses project `bune`, container `bune-db`, database `commerce_bune`, host port
`5434`, and volume `bune-pgdata`, so it does not share PostgreSQL with the
upstream `commerce`/5433 stack. Mailpit (`commerce-mailpit` on 1026/8026) and
MinIO (`commerce-minio` on 9002/9003) still use shared names and ports; do not run
both stacks' Mailpit/MinIO at the same time.

Before `docker compose up -d`:

- run `docker compose ps` and `docker ps` from both checkouts;
- if another copy's stack is running, do not stop, reset, or remove it;
- prefer logical isolation: create a fork-specific database in the existing
  Postgres container (`commerce_<fork>`) and point the fork's `DATABASE_URL` at
  it; use a distinct MinIO bucket; Mailpit can be shared;
- if parallel stacks are required, use a fork-local compose override with a
  different project name, container names, host ports, and volumes;
- never run `docker compose down -v` or delete a database/volume the agent did
  not create.

If isolation cannot be achieved safely, stop and ask.

## 5. Stop conditions

Stop immediately and report if any of these is true:

- A required credential or value is missing.
- The source checkout contains `.env.production`, `.env.local`, or `.vercel/` and
  the owner has not confirmed they belong to another deployment that must be left
  alone.
- Another copy's Docker stack or database is running and cannot be isolated
  without stopping or resetting it.
- The agent's GitHub identity cannot create the fork, administer the repository,
  configure rulesets, or enable the required security settings, and no owner or
  admin is available.
- The repository already contains unrelated downstream work or a dirty tree.
- The production database is not empty when the first release is attempted.
- Preflight reports a migration, schema, legal, or environment failure.
- The release workflow fails before deployment.
- The agent cannot approve the `production` environment and no approver is
  available.
- A secret would be exposed in output, a commit, an issue, or a PR.
- The domain already points at a live site and DNS work is requested without an
  approved cutover plan.
- A destructive database operation is requested without an explicit
  development guard.
- CI is red on the exact release SHA.

Do not work around a stop condition by weakening a check, skipping a gate, or
forcing a deploy.

## 6. Phase A — agent execution

### 6.1 Read before acting

Read:

- `AGENTS.md`
- `docs/guides/FORK-TO-PRODUCTION.md`
- `docs/operations/DEPLOYMENT.md`
- `docs/operations/OPERATIONS.md` (first production release checklist)
- `docs/guides/LEGAL-COMPLIANCE.md`
- `docs/guides/EMAIL-PROVIDERS.md`
- `docs/guides/STARTER-UPGRADES.md`
- `docs/agent-workflow/VERIFICATION-STANDARD.md`
- `docs/agent-workflow/EVIDENCE-STANDARD.md`

Record the baseline before changing anything.

After reading, restate the filled §2 table and the exact command sequence to the
owner and wait for explicit approval before executing. If the session is in a
read-only/plan mode, ask the owner to switch it to execution mode first.

### 6.2 Create the fork and configure the repo

Run these from the **source checkout** only to read; create the fork and work in
the **fork checkout**:

```bash
gh repo fork jtanori/com --org <org>
git clone https://github.com/<org>/<repo>.git <fork-checkout>
cd <fork-checkout>
git remote -v
test "$(git remote get-url upstream 2>/dev/null || true)" != "" || \
  git remote add upstream https://github.com/jtanori/com.git
git fetch upstream --tags
```

Do not run `gh repo fork --clone` from the source checkout: it would try to clone
into the directory that already holds the upstream clone. If the org fork is not
permitted, the owner creates it and the agent clones it, then sets `upstream`.

Configure:

- default branch `main`;
- Actions enabled;
- branch protection/ruleset for `main`: PR required, required checks
  (`Full System Verification (Static, Unit, Integration, Build)`,
  `Schema drift`, `Migration phase`, `Migration rehearsal`,
  `Secret scan (gitleaks)`, `Dependency audit (npm, production)`), no force push,
  no deletion;
- tag protection for `v*`;
- secret scanning and push protection;
- Dependabot alerts;
- the `production` environment:

```bash
gh api --method PUT repos/<org>/<repo>/environments/production
gh variable set RELEASE_GATE_ENABLED --body false
gh variable set LEGAL_ROUTES_ENABLED --body false
```

Do not edit `STARTER_VERSION` outside a deliberate upgrade merge. If the
authenticated GitHub identity cannot create the fork, configure rulesets, or
enable secret scanning because of org plan/permissions, stop and ask the owner to
do it or grant admin.

### 6.3 Local baseline

Use Node 20.x for local parity with Vercel. If only Node 22 is installed, record
it and rely on CI; do not change `engines`.

Before starting Docker, follow §4.8. From the **fork checkout**:

```bash
cp .env.example .env.local
# Never overwrite an existing .env.local.
docker compose ps
docker compose up -d
# If sharing the existing Postgres container, create a fork-specific database:
docker compose exec db createdb -U commerce commerce_<fork>
# Then point DATABASE_URL in .env.local at commerce_<fork>.
npm ci
npm run db:migrate
npm run db:seed
npm run doctor
npm run verify
```

If another copy's stack is already running, do not stop or reset it. Use the
fork-specific database and bucket described in §4.8, or a separate compose
override with distinct project/container names, ports, and volumes.

If Docker or a browser is unavailable, run every gate that can run and record
the limitation. Do not report `Verified` for a skipped stage.

### 6.4 Brand-minimum pass

Only these supported surfaces:

- `src/config/brand.ts`
- `src/config/navigation.ts`
- `src/config/store.config.ts`
- `src/config/theme.ts` (keep the default theme for now)
- `messages/en.json` and `messages/es-MX.json` (keep both locales; preserve key
  parity even when the site launches in one language)
- `src/app/icon.svg` or the approved logo/favicon

Use the brand, default locale, and navigation/copy from the owner's answers in §2.
Currency is not stored in these brand-minimum files; record it for the owner
setup step and do not hardcode a currency in the theme. Do **not** create a
ThemePack or override `LandingScreen` in this phase.

Run:

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/i18n.test.ts
```

### 6.5 Vercel project

The owner creates the project, connects the fork repository, and provides the
project-scoped token. Then:

```bash
# Use VERCEL_TOKEN in the environment when the CLI cannot open a browser.
vercel login
vercel link
cat .vercel/project.json
```

If `vercel link` requires an interactive choice and the agent has no browser, the
owner links the project or supplies the generated `.vercel/project.json`; never
guess or fabricate the IDs.

Record `projectId` as `VERCEL_PROJECT_ID` and `orgId` as `VERCEL_ORG_ID`.

Configure:

- Node.js 20.x;
- a function region matching the database region;
- automatic Git deployments disabled for production;
- previews disabled or isolated with no production secrets;
- no custom domain yet; use the `*.vercel.app` production URL for the
  rehearsal.

### 6.6 Fill and push `.env.production`

```bash
cp .env.production.example .env.production
# The owner fills the values at the agreed path.
npm run env:check -- --file .env.production
npm run env:push:all -- --file .env.production          # dry-run
npm run env:push:all -- --file .env.production --apply  # write both stores
```

For the rehearsal, `APP_URL` and `NEXT_PUBLIC_APP_URL` point at the
`*.vercel.app` URL. The domain cutover is a later release.

Manual Vercel-only values:

- `BETTER_AUTH_SECRET` (required; signs sessions);
- `BETTER_AUTH_URL` (canonical origin);
- `ORDER_PROOF_SECRET` (optional; falls back to `BETTER_AUTH_SECRET`);
- `OWNER_SETUP_TOKEN` (temporary; only when the owner is ready to claim, and
  removed with a follow-up release).

Do not put production values in Preview scope. Do not print values. Verify names
only:

```bash
gh secret list --env production
gh variable list
vercel env ls production
```

### 6.7 First release rehearsal

Preconditions:

- CI green on `main`;
- release workflow checks are required;
- `RELEASE_GATE_ENABLED=false` until this point;
- the next available tag is known (a fork inherits upstream tags):

```bash
git tag --sort=-v:refname | head
```

- preflight dry-run is sane:

```bash
npx tsx scripts/deploy/preflight.ts --tag <next-tag> --sha "$(git rev-parse HEAD)" --dry-run
```

A genuinely empty production database is accepted by the fresh-bootstrap path,
including contract-phase migrations such as `0013_audit_immutability`. Do not
pre-run `db:migrate` or `db:seed` against it.

Open the gate and publish:

```bash
gh variable set RELEASE_GATE_ENABLED --body true
git tag -a <next-tag> -m "First production rehearsal for <site>"
git push origin <next-tag>
gh release create <next-tag> --title "<next-tag> — <site> rehearsal" --notes "First production rehearsal."
```

If the environment requires reviewers, the human approver approves. Watch:

```bash
gh run list --workflow release.yml --limit 5
gh run watch <run-id>
```

The workflow runs verification, exact-SHA CI assertion, preflight, backup,
migrations, legal seed, migration safety, deploy, smoke, and evidence. Do not
interfere with production migrations while it runs.

A Vercel deployment rate limit is an external condition, not a code failure;
record it and retry later. It does not authorize `vercel deploy --prod`.

### 6.8 Verify the rehearsal

```bash
curl -fsS https://<project>.vercel.app/api/health
curl -fsS https://<project>.vercel.app/api/ready
```

Then check:

- the default locale and the secondary locale;
- `/<default-locale>/catalog`;
- a product page if the catalog is not empty;
- `/status`;
- every configured locale.

Record the release run URL, deployment ID, smoke result, and any warnings.

### 6.9 Prepare the owner/legal handoff

Do not claim ownership. Prepare a short handoff:

- the rehearsal URL;
- the release run and deployment IDs;
- the exact command to set `OWNER_SETUP_TOKEN` (owner runs it);
- the owner setup path `/<locale>/owner-setup`;
- the reminder to remove the token and run another release;
- the legal review/publish path and the fact that this is not legal advice.

### 6.10 Report back

Post one status report with:

- fork repository URL;
- `main` commit;
- `production` environment and required checks;
- Vercel project and rehearsal URL;
- release run URL and deployment ID;
- health/readiness/smoke output;
- secrets present by **name only**;
- open items and the human-only steps remaining;
- explicit status: `Verified` / `Implemented (unverified)` / `Failed` / `Blocked`.

## 7. Human-only steps

| Step                                              | Why                               | Agent can prepare                                |
| ------------------------------------------------- | --------------------------------- | ------------------------------------------------ |
| Create/provide Neon, S3, Resend, payment accounts | Ownership and billing             | The exact key list and validation commands       |
| Issue the Vercel token and grant project access   | Token is project-scoped           | The link/ID capture and env push                 |
| Change DNS at the production registrar            | Registrar access and cutover risk | The records, TTL plan, and verification commands |
| Verify the Resend sending domain (SPF/DKIM)       | Provider/DNS ownership            | The DNS records and `EMAIL_FROM` check           |
| Approve the GitHub `production` environment       | Required reviewers                | Open the gate only after approval                |
| Claim the first owner and publish legal documents | Business/legal decision           | The token lifecycle and setup path               |
| Final go-live and domain cutover                  | Irreversible-facing decision      | The release steps and rollback plan              |

## 8. Phase B — domain cutover (human-led)

1. Add the production domain (and the apex redirect) in Vercel.
2. Human adds the Vercel DNS records at the registrar.
3. Wait for domain verification and HTTPS.
4. Update `APP_URL` and `NEXT_PUBLIC_APP_URL` to the canonical `https://` origin.
5. Re-run `env:check` and `env:push:all --apply`.
6. Update provider webhooks and the Resend sender if needed.
7. Publish a new release.
8. Verify health, readiness, legal routes, catalog, PDP, cart, and checkout on the
   real domain.
9. Keep the previous deployment and a rollback tag.

Do not change DNS and secrets in separate, unrecorded steps. Record the cutover in
the release evidence.

## 9. Phase C — theme

After the rehearsal and real product data:

- use the owner-provided theme prompt;
- build the ThemePack and `LandingScreen` pack in the fork;
- validate `theme:import` / `screens:import` / `theme:check`;
- run the themed E2E;
- release the theme as a normal `v0.1.x` tag.

The setup agent should not start the theme unless the owner expands the scope.

## 10. Guardrails

- Never print, log, commit, or paste secret values.
- `.env.production` stays gitignored; only `.env.production.example` is committed.
- Never run `db:seed` against production.
- Never run production migrations by hand; the release workflow owns them.
- Never use `vercel deploy --prod` as a release shortcut.
- Never merge upstream `main`; merge `v*` tags.
- Never force-push shared history.
- Never perform destructive database operations without the development guard
  and explicit confirmation.
- Do not weaken tests, types, lint, CSP, or acceptance criteria to pass a gate.
- Do not change DNS, domain, owner, legal, or payment settings without approval.

## 11. Evidence

Capture:

- `npm run verify` output or the list of gates run with limitations;
- CI run URL for the exact SHA;
- release run URL and deployment ID;
- preflight/backup/migration/smoke results from the release artifacts;
- health, readiness, and page checks;
- secret **names** present, never values;
- the handoff report.

Use `scripts/capture-evidence.ts` for local bundles and follow
[`../agent-workflow/EVIDENCE-STANDARD.md`](../agent-workflow/EVIDENCE-STANDARD.md).

## 12. Phase A acceptance criteria

- [ ] Fork exists with `origin` and `upstream` correct; the source checkout is untouched.
- [ ] `main` branch protection uses the exact required check names.
- [ ] `production` environment exists; `RELEASE_GATE_ENABLED` starts `false`.
- [ ] Local baseline is recorded; `npm run verify` or a documented subset is green.
- [ ] Local Node/Docker isolation is recorded; no other copy's database or stack was reset.
- [ ] Brand-minimum config and bilingual copy are in place; currency is recorded for owner setup.
- [ ] Vercel project is linked; Node/region/auto-deploy settings are correct.
- [ ] `.env.production` passes `env:check`; secrets are in Vercel and GitHub.
- [ ] `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` are set manually in Vercel; `ORDER_PROOF_SECRET` is recorded if used.
- [ ] The release tag is the next available semver, not an inherited upstream tag.
- [ ] First release workflow succeeds through deploy and smoke.
- [ ] Health and readiness answer on the rehearsal URL.
- [ ] No domain cutover, owner claim, legal publish, production products, or theme work has been done.
- [ ] A written handoff lists the human-only remaining steps.

## 13. Copy-paste prompt for the setup agent

```text
You are the setup agent for a new site fork of Commerce Starter.

Before doing anything, ask the owner the questions in §2 of
docs/guides/FORK-SETUP-AGENT-HANDOFF.md and wait for answers. Do not assume a
brand, domain, locale, currency, product category, repository location, or
approval model.

Run-specific context (fill only from the owner's answers):
- Upstream: https://github.com/jtanori/com.git
- Source checkout (read-only): <source-checkout>
- Fork checkout (all work happens here): <fork-checkout>
- Fork: <org>/<repo>
- Brand: <brand>
- Canonical domain (later, not now): <domain>
- Default locale: <locale>
- Secondary locale: <locale>
- Currency: <currency>
- Product focus: <focus>
- Rehearsal URL: https://<project>.vercel.app
- Next available release tag: <next-tag>
- Owner/approver: <name>
- .env.production path: <path>

Read docs/guides/FORK-SETUP-AGENT-HANDOFF.md,
docs/guides/FORK-TO-PRODUCTION.md, docs/operations/DEPLOYMENT.md,
docs/operations/OPERATIONS.md, and AGENTS.md before acting.

The source checkout is only for reading. Never create branches, tags, releases,
.env files, .vercel files, or database changes there. If it already has
.env.production, .env.local, or .vercel/, they belong to another deployment and
must be left untouched.

Your scope is Phase A only: fork and repo configuration, local baseline,
brand-minimum config, Vercel project link, .env.production validation and push,
and one release to the Vercel default URL. Stop before DNS cutover, owner claim,
legal publish, production products, and theme work.

Before executing, restate the filled §2 table and the exact command sequence and
wait for explicit owner approval. If this session is in a read-only/plan mode,
ask the owner to switch to execution mode first.

Hard rules:
- Never print, log, commit, or paste a secret.
- Never run db:seed or a manual migration against production.
- Never use vercel deploy --prod.
- Never merge upstream main; tags only.
- Never change DNS, domain, owner, legal, or payment settings.
- Never stop, reset, or remove another copy's Docker stack or database. Isolate
  with a fork-specific database/bucket or a separate compose project, and never
  run docker compose down -v.
- Stop and report if a credential is missing, preflight fails, CI is red,
  the database is not empty, an approver is unavailable, or the GitHub identity
  lacks the required org permissions.

Deliver a single status report with the fork URL, main SHA, Vercel project and
rehearsal URL, release run/deployment IDs, health/readiness/smoke output,
secret names (not values), open human-only steps, and an explicit
Verified / Implemented (unverified) / Failed / Blocked status.
```
