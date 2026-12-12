# Deployment Setup Guide (Vercel + Neon + GitHub)

This is the operator path for the single production environment. The release
pipeline is defined in [ADR-021](../adr/ADR-021-cicd-deployment.md) and
carried out by ISS-128 (spec retired per ADR-037; the pipeline is the code of record); this
guide covers the setup that happens **before** a release.

> The release workflow is the only deploy path. `vercel deploy --prod` is not a
> release, and a push to `main` never deploys. Use this guide to configure the
> target, then publish a `v*` GitHub Release or dispatch a tag/SHA from `main`.

### Release verification fixtures

The **Six Verification Gates** step runs the production build and the full
Playwright suite against the ephemeral stack. It intentionally defines CI-only
`BETTER_AUTH_SECRET`, `ORDER_PROOF_SECRET`, `EMAIL_PROVIDER=mailpit`, and
`EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true`. These are not production values and
must not be confused with the `PROD_*` release contract; removing them makes
session/order-proof issuance and the Mailpit E2E fail closed. The step has a
20-minute bound so a wedged E2E run fails instead of holding the release.

> **Creating a separate site?** Start with
> [`../guides/FORK-TO-PRODUCTION.md`](../guides/FORK-TO-PRODUCTION.md). It covers
> the fork, the new Vercel project and domain, the fresh-database bootstrap, the
> theme, and the upstream integration path; this guide remains the reference for
> the production environment matrix.

## 1. The two secret stores

Production values are intentionally split:

| Store                                 | Used by                 | Contains                                                                                                                                    |
| ------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vercel** (Production scope)         | The running application | Runtime values: pooled database URL, `APP_URL`, storage, email, payments, cron secret, optional LLM/monitoring, temporary owner bootstrap   |
| **GitHub** (`production` environment) | The release workflow    | `PROD_*` copies used by preflight/audit, the direct migration URL, Vercel/Neon deployment credentials, and the repository release variables |

The duplication exists because the app and the release runner are different
machines. A value that only exists in Vercel passes runtime but fails the audit;
a value that only exists in GitHub passes the audit but the app never sees it.
`scripts/deploy/env-manifest.ts` is the single source of truth for the mapping,
and `scripts/deploy/push-env.ts` writes both sides.

Rules:

- `DATABASE_URL` is the Neon **pooled** runtime endpoint; it goes to Vercel and
  to the protected GitHub environment as `PROD_DATABASE_URL` for audit.
- `DATABASE_URL_UNPOOLED` is the Neon **direct** endpoint, written to GitHub as
  `PROD_DATABASE_URL_UNPOOLED` for migrations and backup.
- `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `NEON_API_KEY`,
  `NEON_PROJECT_ID`, and `BACKUP_PASSPHRASE` are **GitHub-only** and keep their
  unprefixed names.
- `MAILPIT_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and `ALLOW_DEMO_SEED`
  are **never pushed** by the script. Provision the auth values manually in
  Vercel.
- `BETTER_AUTH_SECRET` is **required in production** (ISS-212): it signs session
  tokens, the app fails closed without it, and rotating it revokes every active
  session. Rotate by changing the value and redeploying; no database work is
  needed.
- `EMAIL_PROVIDER` **is** pushed (ISS-211) and is required in production. Set it
  to `resend` and provide `RESEND_API_KEY`; `mailpit` and `smtp` both fail the
  release gate because neither can deliver in production.
- `RELEASE_GATE_ENABLED` and `LEGAL_ROUTES_ENABLED` are GitHub **repository
  variables**, not environment secrets.

## 2. Neon

1. Create one project in the region closest to the Vercel function region
   (for example `aws-us-east-1` / `iad1`). One database, one production branch.
2. Copy both connection strings:
   - **Pooled** (hostname contains `-pooler`): this becomes `DATABASE_URL` in Vercel.
   - **Direct**: this becomes `DATABASE_URL_UNPOOLED` in `.env.production`.
   - Use distinct runtime and migration database users. Set
     `sslmode=verify-full&sslrootcert=system` in both URLs, using supported
     libpq and Node trust stores; do not put the direct URL in Vercel. The
     release gate checks URL shape only, not live certificate validation or
     effective privileges. Verify both endpoints and credentials separately.

   **Create the runtime login with SQL, not the Neon API/console.** Neon adds
   API/CLI/console-created roles to `neon_superuser`, which grants
   `BYPASSRLS`, `CREATEROLE`, `CREATEDB`, and `REPLICATION`; those attributes
   cannot be narrowed later and would make the RLS policies inert. The owner
   login can create a least-privilege login directly:

   ```sql
   CREATE ROLE commerce_app LOGIN PASSWORD '<generated>'
     NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION INHERIT;
   GRANT CONNECT ON DATABASE neondb TO commerce_app;
   GRANT USAGE ON SCHEMA public TO commerce_app;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO commerce_app;
   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO commerce_app;
   GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO commerce_app;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public
     GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO commerce_app;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public
     GRANT USAGE, SELECT ON SEQUENCES TO commerce_app;
   ```

   **Current production setup (2026-12-10):** the runtime login is
   `commerce_app` (`rolsuper=false`, `rolbypassrls=false`,
   `rolcreaterole=false`, `rolcreatedb=false`, `rolreplication=false`); migrations
   use the owner login `neondb_owner`, so the usernames are distinct. Both URLs
   carry `sslmode=verify-full&sslrootcert=system`. The runtime role has the
   grants above and has been verified through the pooled URL. The earlier
   API-created `commerce_runtime` role is retained only until the next
   exact-SHA deploy is verified, then it is dropped; do not use it for new
   deployments.

   Contract migration `0013_audit_immutability` was applied on 2026-12-10
   through `contract-migration.yml` with `allow_expand_catchup=true`; normal
   releases now see no pending contract.

3. Create a Neon API key and record the project ID. They become
   `NEON_API_KEY` / `NEON_PROJECT_ID` in GitHub; the release workflow uses them
   to create a branch backup before every expand migration.
4. Choose a `BACKUP_PASSPHRASE`. It encrypts the `pg_dump` fallback used when the
   Neon branch backup is unavailable.
5. Do not create per-PR preview databases for v1. Preview deployments must never
   receive the production database URL.

The application caps the runtime pool at one connection and disables prepared
statements for pooled URLs. Migrations, Drizzle Kit, the legal seed, and admin
scripts resolve the direct URL; never run migrations from a Vercel build.

## 3. Vercel

1. Create/import the project and keep Git connected (the release workflow deploys
   an exact SHA through the Vercel API and needs the repository link).
2. Set the project's Node.js version to **20.x** (matches `engines.node >= 20`).
3. Choose a function region that matches the Neon region.
4. **Disable automatic Git deployments** for the production branch
   (`gitProviderOptions.createDeployments="disabled"`). Keep preview deployments
   disabled or isolated; see §7. The release workflow is the only production deploy
   path.
5. **Keep custom-domain auto-assignment enabled**
   (`autoAssignCustomDomains=true`). Explicit promotion/rollback needs it to move the
   configured production hostnames. The release preflight asserts both settings before
   backup or migration and records them in evidence; do not disable auto-assignment to
   block Git deploys — `createDeployments="disabled"` is the anti-bypass control.
6. Add the Production environment values. Never add production secrets to
   Preview or Development scope. The full matrix is in §4.

The release workflow needs `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and
`VERCEL_PROJECT_ID` in GitHub, not Vercel. Use a project-scoped token, not a
personal all-projects token.

## 4. Production environment matrix

`R` = required, `O` = optional (empty is skipped), `T` = temporary.

| Key                                                                                                                                                      | Vercel | GitHub | Notes                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------ | ---------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                                                                                                           | R      | R      | Pooled runtime URL; GitHub copy is `PROD_DATABASE_URL`                                                                 |
| `DATABASE_URL_UNPOOLED`                                                                                                                                  | —      | R      | Written to `PROD_DATABASE_URL_UNPOOLED`                                                                                |
| `APP_URL`                                                                                                                                                | R      | R      | Canonical HTTPS origin; written to `PROD_APP_URL`                                                                      |
| `NEXT_PUBLIC_APP_URL`                                                                                                                                    | R      | R      | Public HTTPS origin; written to `PROD_NEXT_PUBLIC_APP_URL`                                                             |
| `CRON_SECRET`                                                                                                                                            | R      | R      | Worker fail-closed secret; written to `PROD_CRON_SECRET`                                                               |
| `S3_ENDPOINT`                                                                                                                                            | R      | R      | Managed S3-compatible endpoint, not MinIO                                                                              |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`                                                                                                              | R      | R      | Never `commerce` / `commerce-dev`                                                                                      |
| `S3_BUCKET_NAME`                                                                                                                                         | R      | R      | Private deliverables bucket                                                                                            |
| `EMAIL_PROVIDER`                                                                                                                                         | R      | R      | Transport selector (ISS-211). Must be `resend` in production; `mailpit` and `smtp` fail the gate                       |
| `SMTP_HOST` / `SMTP_PORT`                                                                                                                                | O      | O      | **Not required** (ISS-211): no transport reads them for delivery. Set only when preparing a future SMTP implementation |
| `EMAIL_FROM`                                                                                                                                             | R      | R      | Sender identity, for example `Store <no-reply@your-domain.com>`                                                        |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET`                                                                                                            | O      | O      | Empty disables Stripe; if enabled, the webhook secret must be a real endpoint secret                                   |
| `CONEKTA_PRIVATE_KEY` / `CONEKTA_WEBHOOK_SECRET`                                                                                                         | O      | O      | Empty disables Conekta                                                                                                 |
| `LLM_API_KEY` / `LLM_MODEL` / `LLM_BASE_URL`                                                                                                             | O      | O      | Optional deliverables provider                                                                                         |
| `SENTRY_DSN` / `ANALYTICS_ID`                                                                                                                            | O      | O      | Optional monitoring; the audit warns when both are absent                                                              |
| `S3_REGION`, `S3_FORCE_PATH_STYLE`, `STRIPE_PUBLISHABLE_KEY`                                                                                             | O      | —      | Vercel runtime only                                                                                                    |
| `RESEND_API_KEY`                                                                                                                                         | R      | R      | Resend production API key; audit copy is `PROD_RESEND_API_KEY`                                                         |
| `MAINTENANCE_MODE`                                                                                                                                       | O      | —      | `true` opens the storefront 503 window                                                                                 |
| `MODULE_GENERATED_DELIVERABLES`, `LLM_PROVIDER`, `LLM_TIMEOUT_MS`, `LLM_TEMPERATURE`, `LLM_RESPONSE_FORMAT`, `LLM_AUTH_SCHEME`, `LLM_EXTRA_HEADERS_JSON` | O      | —      | Optional module tuning                                                                                                 |
| `LLM_DAILY_TOKEN_BUDGET`, `LLM_MAX_TOKENS_PER_ORDER`, `LLM_MAX_COMPLETION_TOKENS`, `LLM_COST_ALERT_PCT`                                                  | O      | R      | ISS-157 cost caps; the audit warns when the module is on and the daily budget is unset                                 |
| `CORS_ALLOWED_ORIGINS`, `COOKIE_DOMAIN`, `HEADLESS_STOREFRONT_ONLY`, `SPEC_PUBLIC_ENABLED`                                                               | O      | —      | Headless/deployment options                                                                                            |
| `OWNER_SETUP_TOKEN`, `OWNER_SETUP_EMAIL`                                                                                                                 | T      | —      | Only until the first owner claims; use `--include-temp`                                                                |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`                                                                                                     | —      | R      | Project-scoped deploy credentials                                                                                      |
| `NEON_API_KEY`, `NEON_PROJECT_ID`                                                                                                                        | —      | R      | Backup API                                                                                                             |
| `BACKUP_PASSPHRASE`                                                                                                                                      | —      | R      | Dump fallback encryption                                                                                               |
| `RELEASE_GATE_ENABLED`                                                                                                                                   | —      | O      | Repository variable; keep `false` until setup is complete                                                              |
| `LEGAL_ROUTES_ENABLED`                                                                                                                                   | —      | O      | Repository variable; `true` makes smoke exercise `/privacy` and `/terms`                                               |

`EMAIL_PROVIDER`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `RESEND_API_KEY`, `CONTACT_EMAIL`, `UNSUBSCRIBE_SECRET` and the optional Mailpit override are also pushed to GitHub as `PROD_*` audit copies.

The local `scripts/check-env-contract.ts` severity matrix remains authoritative:
missing database/public URL/cron/storage values block, and so does a production
email configuration that cannot deliver (ISS-211); missing optional
LLM/monitoring values warn.

### Object storage CORS, lifecycle, and CSP (ADR-045)

Browser-direct catalog imports (`POST /api/v1/admin/products/import/upload`)
POST directly from the admin browser to the private `S3_BUCKET_NAME` bucket
with a 10-minute presigned POST policy (`1..10_000_000` bytes):

- **Production AWS S3 (POST-compatible object storage):** Apply and verify the
  bucket CORS policy with the tracked script:
  ```bash
  npm run deploy:bucket-cors:apply -- --env-file .env.production
  npm run deploy:bucket-cors:check
  ```
  The script derives the allowed origins from `APP_URL` / `NEXT_PUBLIC_APP_URL`
  and writes `AllowedMethods: ["POST"]`, `AllowedHeaders: ["*"]`,
  `ExposeHeaders: ["ETag"]`, `MaxAgeSeconds: 3000`. The release workflow runs the
  check before backup/migration/deploy and fails on `*`, non-POST methods, extra
  origins, or a missing ETag. Apply the `imports/` lifecycle rule in
  `docker/minio/lifecycle.json` (`Days: 1`, `NoncurrentVersionExpiration: 1`,
  effective ~24–48 hours because S3 rounds to the next midnight UTC and runs
  asynchronously) **before** deploying the UI; a missing CORS rule fails at
  browser preflight (`OPTIONS`) before any upload or parse runs. Keep the bucket
  private (no public read/list) and either unversioned or configured with
  `NoncurrentVersionExpiration` so deleted/expired imports do not remain as
  noncurrent versions. `docker/minio/cors.json` is an illustrative reference,
  not the production source of truth. `CORS_ALLOWED_ORIGINS` is the app’s
  `/api/v1`/`/spec` allowlist and is unrelated to bucket uploads.
- **Cloudflare R2 note:** R2 does not support browser HTML-form `POST` uploads
  (`createPresignedPost`); adding CORS/lifecycle rules does not enable `POST` on
  R2. Until presigned `PUT` upload support (`#244`) is added, presigned browser
  uploads `> 4_000_000` bytes require AWS S3 or MinIO.
- **Local Docker MinIO:** `docker-compose.yml` enables `MINIO_API_CORS_ALLOW_ORIGIN`
  (`http://localhost:3000,http://127.0.0.1:3000`, because MinIO configures CORS
  server-wide rather than via `PutBucketCors`) and runs `minio-init` (plus
  `scripts/storage/init-imports-lifecycle.ts` in CI, preserving existing rules)
  to apply the `imports/` lifecycle rule (`Days: 1`, effective ~24–48 hours) on
  `commerce-deliverables`.
- **CSP:** `src/middleware.ts` passes `S3_ENDPOINT`, `S3_BUCKET_NAME`, and
  `S3_FORCE_PATH_STYLE` into `buildContentSecurityPolicy` so `connect-src`
  allows both path-style (`S3_FORCE_PATH_STYLE=true`) and virtual-hosted
  (`https://<bucket>.<host>`, `S3_FORCE_PATH_STYLE=false`) upload origins.
- **Fallback:** When storage is unavailable (`503` or upload failure), the wizard
  falls back to `multipart/form-data` only for files `<= 4_000_000` bytes (under
  Vercel's ~4.5 MB function limit; multipart does not need CORS). Larger
  background-tier upload caps are tracked in `#227` and `#240`.

## 5. GitHub `production` environment

Create the environment and its policy:

```bash
gh api --method PUT repos/<owner>/<repo>/environments/production
gh api repos/<owner>/<repo>/environments/production
```

Configure it in **Settings → Environments → production**:

- Deployment branches and tags: `main` and `v*` only.
- If your plan supports required reviewers, add them. The v1 contract also works
  with a published `v*` Release or a manual dispatch of a tag/SHA from `main`
  plus the `RELEASE_GATE_ENABLED` kill switch. GitHub may reject required
  reviewers on some plans; that does not remove the tag/manual gate.
- Add the secrets from §4. `PROD_*` values and deploy credentials are environment
  secrets; `RELEASE_GATE_ENABLED` and `LEGAL_ROUTES_ENABLED` are repository
  variables.

Useful inspection commands:

```bash
gh auth status
gh secret list --env production
gh variable list
gh api repos/<owner>/<repo>/environments/production
```

Enable the release gate only after everything else is configured:

```bash
gh variable set RELEASE_GATE_ENABLED --body false   # keep closed during setup
gh variable set RELEASE_GATE_ENABLED --body true    # open the release path
```

The release job also requires a successful CI run for the exact SHA with the
Full System Verification, Schema drift, Migration phase, and Migration rehearsal
checks.

## 6. Fill and promote `.env.production`

```bash
cp .env.production.example .env.production
# edit .env.production; it is ignored by git
npm run env:check        -- --file .env.production
npm run env:push:all     -- --file .env.production          # dry-run
npm run env:push:all     -- --file .env.production --apply  # write
```

The script:

- is a dry-run unless `--apply` is passed;
- creates missing keys and **skips existing keys** unless `--force` is passed;
- validates required keys and blocks localhost, local S3 defaults, CI webhook
  secrets, placeholders, and non-HTTPS public URLs **before any write**;
- refuses to push a git-tracked file (the committed example is allowed only for
  `--check`);
- never prints a value; output contains key names and actions only;
- writes Vercel values to `production` scope through the project-scoped API and
  GitHub secrets to the `production` environment with `gh`; secret values go to
  `gh` over stdin, never argv;
- checks that the `production` environment exists before writing.

Useful variants:

```bash
npm run env:check -- --file .env.production --target vercel
npm run env:push:github -- --file .env.production --only APP_URL,CRON_SECRET
npm run env:push:vercel -- --file .env.production --skip RESEND_API_KEY
npm run env:push:vercel -- --file .env.production --include-temp --only OWNER_SETUP_TOKEN
npm run env:push:all -- --file .env.production --apply --force
```

Dry-run cannot know which remote keys already exist; it prints the planned
writes. `--apply` performs the idempotent create/skip decision against the real
stores. Re-running is safe.

`OWNER_SETUP_TOKEN` is temporary. After the first owner claims ownership, remove
it from Vercel (`vercel env rm OWNER_SETUP_TOKEN production --yes`) and redeploy.
The script never deletes remote keys.

**Blank values are skipped, so a blank cannot clear a remote value.** That matters
for the two variables an operator turns off rather than sets:

```bash
# End a maintenance window: EDIT .env.production FIRST so it reads MAINTENANCE_MODE=false,
# then push that file. A shell prefix does not work - the script reads the value from
# the parsed file, not from process.env, so `MAINTENANCE_MODE=false npm run …` would
# push the file's "true" back to Vercel and leave the storefront in maintenance mode.
# `sed -i -E` is not portable: BSD/macOS sed reads -E as the backup suffix, then treats
# the script as a basic regex, matches nothing and still exits 0. Use BRE with the flags
# in the script, cover every assignment form the parser accepts (`MAINTENANCE_MODE =`,
# `export MAINTENANCE_MODE=`), and refuse to push unless the file now says false.
# Remove .env.production.bak yourself - it holds the previous values.
sed -i.bak 's/^\([[:space:]]*\(export[[:space:]][[:space:]]*\)\{0,1\}MAINTENANCE_MODE[[:space:]]*=\).*/\1false/' .env.production
grep -Ec '^[[:space:]]*(export[[:space:]]+)?MAINTENANCE_MODE[[:space:]]*=[[:space:]]*false$' .env.production \
  || { echo "MAINTENANCE_MODE not set to false - not pushing"; exit 1; }
npm run env:push:vercel -- --file .env.production --apply --force --only MAINTENANCE_MODE
# …then redeploy: the flag is read at request time from the deployment's env.

# Clear an owner bootstrap token (the script has no delete; remove it at source)
vercel env rm OWNER_SETUP_TOKEN production --yes
```

`--force` is required to overwrite an existing key; without it an existing value is
skipped and the two stores can silently disagree. It also rewrites **every** nonempty
value in the file, so pair it with `--only` for a single-variable change — otherwise a
stale `DATABASE_URL` left in `.env.production` is pushed back over a good one and the
next deployment starts against an obsolete database. Redeploy after any env change: a
running deployment does not re-read `.env.production`, and on Vercel an env change
only takes effect on the next deployment.

## 7. Preview isolation

- Keep automatic production-project preview deployments disabled, or scope every
  production secret to **Production only**.
- Never put `DATABASE_URL`, payment keys, storage credentials, `CRON_SECRET`, or
  `OWNER_SETUP_TOKEN` in Preview scope.
- Do not create preview databases for v1. The release pipeline is the only place
  that migrates production.
- If a preview is used to validate the Vercel API request (ISS-128), confirm it is
  not aliased, is not an environment, and receives no production secrets.

## 8. Verify the setup before the first release

```bash
# Names only; no values are printed.
npm run env:check -- --file .env.production
gh variable get RELEASE_GATE_ENABLED
gh secret list --env production
vercel env ls production

# Local review: the daily environment should be healthy.
npm run doctor

# Release-preflight contract (requires PROD_* values in the environment).
npx tsx scripts/deploy/preflight.ts --tag vX.Y.Z --sha <sha> --dry-run
```

Checklist:

- [ ] `DATABASE_URL` is the pooled runtime URL: present in Vercel and as the GitHub `PROD_DATABASE_URL` audit copy.
- [ ] `PROD_DATABASE_URL_UNPOOLED` holds the direct migration URL; it is not the runtime URL.
- [ ] Deploy credentials are GitHub-only and unprefixed.
- [ ] `production` environment exists and its policy allows only `main`/`v*`.
- [ ] `RELEASE_GATE_ENABLED` is the repository variable, not a secret.
- [ ] Preview has no production secrets.
- [ ] A push to `main` does not create a production deployment.
- [ ] `npm run env:check` passes for the filled file.
- [ ] The Vercel token is project-scoped.

## 9. First release, owner claim, legal activation

1. Follow the [first production release checklist](OPERATIONS.md#first-production-release-checklist)
   in `OPERATIONS.md`.
2. Before the first release, arrange the legal database provisioning described in
   [LEGAL-COMPLIANCE.md](../guides/LEGAL-COMPLIANCE.md). Preflight blocks an
   uninitialized legal database even when migrations are pending.
3. Set `OWNER_SETUP_TOKEN` (32+ random bytes) and optionally `OWNER_SETUP_EMAIL`,
   deploy, register/sign in as the intended owner, and claim ownership at
   `/[locale]/owner-setup`.
4. Remove the token, redeploy, and confirm the route returns 404.
5. Open the owner legal dashboard, review identity and both locales, publish the
   reviewed documents, and switch compliance mode to `live` only when readiness
   is clean. Templates are `DRAFT — REQUIRES LEGAL REVIEW` until the owner
   publishes a reviewed version; this is not legal advice.

## 10. Troubleshooting

| Symptom                                     | Cause / fix                                                                                          |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `production environment is missing`         | Create it with `gh api --method PUT repos/<owner>/<repo>/environments/production`                    |
| Vercel `HTTP 403`                           | Token is not project-scoped, or `VERCEL_ORG_ID` does not match the project team                      |
| Vercel `HTTP 404` on list/write             | Wrong `VERCEL_PROJECT_ID`, or the token cannot see that project                                      |
| `system-managed Vercel variable`            | The key is injected by a Vercel integration; update it in the integration instead of forcing a write |
| `gh auth status` fails                      | Run `gh auth login` and confirm the account can administer the repository environment                |
| `file is tracked by git`                    | `.env.production` must stay ignored; only the `.example` file is committed                           |
| Dry-run says “would create” but apply skips | Dry-run is a local plan; apply reads the remote stores and skips existing keys                       |
| `env:check` reports missing keys            | Fill the required values in `.env.production`; temporary keys need `--include-temp`                  |
| `env:check` reports localhost/dev defaults  | Replace them with production values; the script blocks before writing                                |
| Preview has production data                 | Move the value to Production scope only and rotate it; recreate the preview                          |
| Owner setup still works after claim         | `OWNER_SETUP_TOKEN` is still set in Vercel; remove it and redeploy                                   |

## 11. Secret rotation

Rotate `VERCEL_TOKEN`, `NEON_API_KEY`, `CRON_SECRET`, `BACKUP_PASSPHRASE`, and
provider webhook secrets after the first successful release and on a schedule.
Update Vercel and the GitHub `PROD_*` copies in the same change; the release
audit compares the two stores. `.env.production` is the local staging file for
that rotation, not a backup.

## CLI reference

These commands are setup/inspection only unless stated:

```bash
vercel login
vercel link
vercel project ls
vercel env ls production
vercel env add APP_URL production
vercel env rm APP_URL production --yes
vercel env pull .env.vercel.production --environment=production
vercel domains add example.com
vercel inspect <deployment-url>

gh auth status
gh api repos/<owner>/<repo>/environments/production
gh secret set KEY --env production --body "..."
gh secret list --env production
gh variable set RELEASE_GATE_ENABLED --body false
```

`vercel env pull` writes a local file only. `vercel deploy --prod` is **not** the
release path. Bulk writes belong to `npm run env:push:*`; the release workflow
performs the actual production deploy.

### Environment promotion safety (ISS-127 work in progress)

For a promotion that selects `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION`, supply an
explicit `false` (or `true` for an authorized staging capture deployment).
A blank value can leave a stale remote override and is refused on apply.
All-target promotion also refuses to skip existing destinations: review the
plan and use `--force` only when intentionally overwriting them. Targeted
promotions, omitted keys, and writes made outside this tool are not proof of
parity. GitHub and Vercel writes are not atomic; if any write fails, stop the
release, inspect each destination and repeat the authorized promotion after
correcting the error. Encrypted values cannot be independently compared by
this tool. Separately verify the effective database-backed `email.fromAddress`
and the sender domain: `EMAIL_FROM` seeds the setting but does not override it.

The checks above do not yet constitute an automatic release parity gate; see
ISS-127's implementation plan before relying on this for production readiness.

The release workflow sets `PUBLIC_LAUNCH=true` for a published non-prerelease
release or a manual production dispatch. The env contract then fails
`email-public-launch` if `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true`; a
prerelease keeps the staging warning. This is separate from GitHub/Vercel
parity: captured mail never delivers, no matter how consistent the stores are.
See [`EMAIL-PROVIDERS.md`](../guides/EMAIL-PROVIDERS.md).
