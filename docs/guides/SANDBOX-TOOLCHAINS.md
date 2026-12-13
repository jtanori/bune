# Sandbox Toolchains: Chromium and PostgreSQL Without the CDN

How to get a real browser and a real database inside a network-restricted
sandbox, where `npx playwright install` and Docker are not available.

> **Why this file exists.** This setup was re-derived from scratch more than
> five times across sessions, each time costing 30–60 minutes and usually one
> wrong hypothesis ("the cookie is broken", "the app 500s") before the actual
> cause was found. The original browser and database recipes were verified
> from a clean sandbox on 2026-12-05. For the current Lite checks see the
> [latest local results](../planning/BUNE-RETAIL-STOREFRONT-PLAN.md#local-verification-record).
>
> **The rule this file encodes:** a failed `playwright install` or a missing
> `psql` is an _environment setup problem_, not a reason to weaken a test, skip
> a gate, or accept that a failure "only happens in CI". Install the binary.

## Start here: choose services before implementing

1. Identify the services needed by the issue and the tests that exercise them.
   Check existing processes, ports, environment and test configuration first;
   coordinate before changing shared resources. Prefer a working local/Docker
   stack or a real provider's test environment. For the standard stack follow
   [Quick Start](../../README.md#quick-start): `npm run setup` and
   `npm run doctor`. Doctor checks Compose, so its failures remain meaningful
   even if alternative services are running.
2. If Docker, a local browser/database, or the necessary service is unavailable,
   use the relevant fallback sections below. Install only what is needed. Record
   actual services, ports, commands, results and limitations in the issue evidence;
   request real-service/CI verification when a fallback cannot establish it.
3. Check the target before any migration or seed: use only an explicitly owned,
   disposable test database and test credentials; never point these recipes at
   production or shared data. Do not overwrite `.env.local`. Check port ownership
   before starting anything; stop only processes you started. Compose volumes and
   `/tmp` test data persist until removed/reset: do not delete shared volumes or
   data as a cleanup shortcut.

### Service map

| Need                                  | Preferred local/test setup and check                                                                                                                                                | Fallback when unavailable / evidence                                                                                                                                               |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test website                          | `npm run dev` for development; for E2E `npm run build` then `npm run test:e2e` (Playwright starts `npm run start`). Check `http://localhost:3000/api/health`.                       | Section 4 covers a manually started production build and its Playwright configuration. Rebuild after changes.                                                                      |
| Browser                               | Install Playwright Chromium normally (`npx playwright install chromium`); run `npm run test:e2e`.                                                                                   | Section 1 uses an npm-distributed Chromium and a local config when the normal download is blocked; record the browser/version and differences from CI.                             |
| PostgreSQL                            | Compose `db` on host port 5434; `docker compose exec -T db pg_isready -U commerce -d commerce_bune`. Setup runs migrations/seeds only against its guarded local target.             | Sections 2–3 run real embedded PostgreSQL and prepare a disposable database. Migrate/seed only after verifying the URL and ownership.                                              |
| Email                                 | Compose Mailpit HTTP UI/API on 8026 and SMTP capture on 1026; check `curl -fsS http://localhost:8026/api/v1/info`. The app's non-production mail path uses HTTP, not SMTP.          | Section 5's HTTP-only stub supports a limited API; it does **not** test Mailpit or SMTP delivery. Production provider behavior requires a suitable real provider test environment. |
| Object storage                        | Compose MinIO S3 API on 9002, console on 9003; check `curl -fsS http://localhost:9002/minio/health/live`.                                                                           | Section 5's s3rver is S3-compatible for exercised paths, not MinIO or cloud-provider parity.                                                                                       |
| Jobs, webhooks and external providers | Inspect the issue, tests, `.env.example`, and relevant integration/operations docs for prerequisites, credentials and safe provider test modes; run only authorized test workflows. | No general substitute is promised here. Record missing coverage and obtain real integration or CI evidence rather than treating mocks as provider proof.                           |

`npm run test:unit`, `npm run test:integration`, and `npm run test:e2e` have
different prerequisites; consult the tests and `scripts/verify.sh` before
selecting a gate. The full verification and evidence requirements remain in
[VERIFICATION-STANDARD.md](../agent-workflow/VERIFICATION-STANDARD.md).

## 0. What the sandbox actually allows

Outbound access is limited to `github.com`, `codeload.github.com`,
`api.github.com`, `registry.npmjs.org`, `pypi.org`, `files.pythonhosted.org`.

| Need                                    | Blocked?                             | Working route                           |
| --------------------------------------- | ------------------------------------ | --------------------------------------- |
| Chromium for Playwright                 | `cdn.playwright.dev` → `ECONNRESET`  | `@sparticuz/chromium` from npm          |
| PostgreSQL server                       | Docker unavailable                   | `@embedded-postgres/linux-x64` from npm |
| `psql` / `createdb`                     | **not shipped** by embedded-postgres | `postgres` (the JS client)              |
| `gh run view --log`, artifact downloads | `*.blob.core.windows.net` TLS-closed | read the run page in a browser          |

Two consequences worth internalising:

1. **`npm` works.** `registry.npmjs.org` is reachable, so anything published as
   a package with prebuilt binaries is installable. Prefer npm over CDNs.
2. **`/tmp` does not survive a sandbox reset.** Install into `/tmp` for speed,
   but never store anything there that you would need to re-derive. This guide
   lives in the repo for exactly that reason.

## 1. Chromium via `@sparticuz/chromium`

`npx playwright install chromium` fails here:

```
Downloading Chrome for Testing 159.0.8154.6 from
  https://cdn.playwright.dev/builds/cft/159.0.8154.6/linux64/chrome-linux64.zip
  code: 'ECONNRESET', host: 'cdn.playwright.dev'
```

`@sparticuz/chromium` ships the same unbundled Chromium **inside the npm
tarball**, so no CDN is involved. Verified version: **158.0.0**, which extracts
to **Chromium 158.0.8127.0** (Playwright `^1.65.1` drives it fine — the version
does not need to match exactly, only be recent enough).

```bash
mkdir -p /tmp/chrom && cd /tmp/chrom && npm init -y && npm i @sparticuz/chromium
```

### Extract the binary

```bash
cd /tmp/chrom && node -e '
(async () => {
  const mod = require("@sparticuz/chromium");
  const Chromium = mod.default ?? mod;   // NOTE: .default is required
  console.log(await Chromium.executablePath());
})();
'
# -> /tmp/chromium
```

**API gotchas, both of which cost time:**

- `require("@sparticuz/chromium").default` — the export is wrapped. Without
  `.default` you get `undefined`.
- `executablePath` is a **static on the default export**, not an instance
  method. `const c = new Chromium(); c.executablePath()` does not exist.
- `require("@sparticuz/chromium/package.json")` throws
  `ERR_PACKAGE_PATH_NOT_EXPORTED` — read the version with
  `grep -m1 '"version"' node_modules/@sparticuz/chromium/package.json`.

### Supply the missing shared libraries

The extracted binary needs NSS/NSPR, which this sandbox does not have:

```
/tmp/chromium: error while loading shared libraries: libnspr4.so:
  cannot open shared object file: No such file or directory
```

The libraries are in the same npm package, brotli-compressed. Decompress them
once:

```bash
cd /tmp/chrom && node -e '
const fs = require("fs"), zlib = require("zlib");
fs.writeFileSync(
  "/tmp/al2023.tar",
  zlib.brotliDecompressSync(
    fs.readFileSync("node_modules/@sparticuz/chromium/bin/al2023.tar.br"),
  ),
);
'
mkdir -p /tmp/libs && tar -xf /tmp/al2023.tar -C /tmp/libs
# -> /tmp/libs/lib (12 files: libnspr4, libnss3, libnssutil3, libfreebl3, …)
```

Then **every** invocation needs the library path:

```bash
LD_LIBRARY_PATH=/tmp/libs/lib /tmp/chromium --version
# -> Chromium 158.0.8127.0
```

### Point Playwright at it

Do not edit `playwright.config.ts` for a sandbox. Use a local, uncommitted
config. Make it **standalone**, not a spread of the real one:

```ts
// playwright.local.config.ts  — GITIGNORED, never commit
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
    screenshot: "off",
    video: "off", // @sparticuz/chromium ships no ffmpeg binary
    launchOptions: {
      executablePath: "/tmp/chromium",
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    },
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
```

Spreading `playwright.config.ts` (`{ ...base, use: { ...base.use, … } }`) also
inherits its `webServer` block, and that changes what the config does — see
§4 for why. The standalone form above is the one this guide's recipes assume.

```bash
LD_LIBRARY_PATH=/tmp/libs/lib npx playwright test --config=playwright.local.config.ts
```

> **Never add `--single-process` or `--no-zygote`.** They were tried to reduce
> memory once and turned a clean 37-test suite into 18 failures with
> `Target page, context or browser has been closed` — a harness crash that
> looks exactly like an app bug. Leave them out.

> **Keep `playwright.local.config.ts` out of commits.** `git add -A` will take
> it; `git rm --cached playwright.local.config.ts` if it slips in.

## 2. PostgreSQL via `@embedded-postgres/linux-x64`

No Docker, so the repo's `docker compose` services are unavailable. The npm
package ships the real binaries. Verified versions: **19.0.0-beta.20** (PostgreSQL 19.0) and **16.16.0-beta.19** (PostgreSQL 16.16, matching the CI major). Pin the latter when CI-major parity matters.

```bash
mkdir -p /tmp/pgtest && cd /tmp/pgtest && npm init -y \
  && npm i @embedded-postgres/linux-x64@16.16.0-beta.19
```

### It ships three binaries, and that is all

```
node_modules/@embedded-postgres/linux-x64/native/bin/
  initdb  pg_ctl  postgres
```

**There is no `psql` and no `createdb`.** Any instructions using them will fail.
Use the `postgres` JS client instead (below).

### Initialise and start

```bash
export PGBIN=/tmp/pgtest/node_modules/@embedded-postgres/linux-x64/native/bin

$PGBIN/initdb -D /tmp/pgdata -U commerce --auth=trust --encoding=UTF8
$PGBIN/pg_ctl -D /tmp/pgdata \
  -o "-p 5434 -k /tmp" -l /tmp/pg.log start
$PGBIN/pg_ctl -D /tmp/pgdata status     # confirm it is up
```

`-k /tmp` sets the unix-socket directory; `-p 5434` matches the port the repo
already uses for Postgres, so existing `DATABASE_URL` values keep working.

### Create the database without `psql`

```bash
cd /tmp/pgtest && npm i postgres && node -e '
(async () => {
  const mod = require("postgres");
  const sql = (mod.default ?? mod)("postgres://commerce@localhost:5434/postgres");
  await sql.unsafe("CREATE DATABASE commerce_bune").catch(() => {});
  const r = await sql.unsafe("SELECT version()");
  console.log(r[0].version.split(",")[0]);   // PostgreSQL 19.0 on x86_64…
  await sql.end();
})();
'
```

`require("postgres")` needs the same `.default` unwrap as the Chromium package
in a CJS context.

### Environment for the app

```bash
export DATABASE_URL=postgres://commerce@localhost:5434/commerce_bune
export DATABASE_URL_UNPOOLED=$DATABASE_URL
export BETTER_AUTH_SECRET=local-dev-secret-for-e2e-verification-only
```

## 3. Migrations and seeds (the part that actually bites)

`scripts/migrate-16a.ts` **fails on a fresh database** with `42P01`. Use the
migration runner directly instead:

```bash
cd <repo> && npx tsx -e '
import { runMigrations } from "./src/infrastructure/db/migrate";
runMigrations();
'
```

Seed order matters. `runSeeds()` needs the React Server Component condition:

```bash
npx tsx --conditions=react-server -e '
import { runSeeds } from "./src/infrastructure/db/seed";
runSeeds();
'
npx tsx scripts/seed.ts
npx tsx src/infrastructure/db/seed-legal.ts    # REQUIRED for checkout E2E
```

**Skipping `seed-legal.ts` is the single most common false failure.** Without
it, checkout redirects to `/en/checkout?consent=legal_unavailable` and the E2E
times out waiting for `/orders/ORD-`, which reads like an authorization bug and
is not one.

## 4. Running the E2E suite against the real production build

Use a production build for Gate 6-like E2E coverage. The fallback browser and
service substitutes can differ from CI, so a local pass does not establish CI parity:

```bash
npm run build
npx next start -p 3000        # production build, NODE_ENV=production

LD_LIBRARY_PATH=/tmp/libs/lib npx playwright test \
  --config=playwright.local.config.ts
```

**The local config starts no server.** `playwright.local.config.ts` has no
`webServer` block — it only supplies `launchOptions` (the extracted Chromium)
and turns off video/trace/screenshots. So with the standalone config you must
start the app yourself, always, regardless of `CI`:

```bash
npm run build
npx next start -p 3000
LD_LIBRARY_PATH=/tmp/libs/lib npx playwright test --config=playwright.local.config.ts
```

This is the difference between the two configs, and it is why the recipe above
is standalone. `webServer` — and therefore `reuseExistingServer: !process.env.CI`
— exists only in the repo's `playwright.config.ts`. A spread of it inherits
`webServer`, so a config built that way behaves like the base one: if `CI=true`
and your hand-started app answers the health URL, Playwright rejects it. If you
run the base config against a server you started by hand, `CI` must be unset or
the run aborts immediately:

```
Error: http://localhost:3000/api/health is already used, make sure that
       nothing is running on the port/url or set reuseExistingServer:true
```

**`baseURL` defaults to port 3000 in both configs** (`PLAYWRIGHT_TEST_BASE_URL`
overrides it). The local config hardcodes it, so on any other port pass the
variable — there is no readiness probe to fight with, but the tests would
otherwise drive the wrong server:

```bash
npx next start -p 3004
PLAYWRIGHT_TEST_BASE_URL=http://localhost:3004 \
LD_LIBRARY_PATH=/tmp/libs/lib npx playwright test --config=playwright.local.config.ts
```

If you move the app off 3000, `NEXT_PUBLIC_APP_URL` must move with it, and it
has to be set **before `npm run build`** — it is inlined into the build.

### Put the CI env in one file you can re-source

Every command below needs the `env:` block from `ci.yml`. Write it once to
`/tmp/ci-env.sh`; because `/tmp` does not survive a reset (§0), recreate it at
the start of any session where it is missing:

```bash
cat > /tmp/ci-env.sh <<'SH'
export DATABASE_URL=postgres://commerce@localhost:5434/commerce_bune
export DATABASE_URL_UNPOOLED=$DATABASE_URL
export S3_ENDPOINT=http://127.0.0.1:9002
export S3_REGION=us-east-1
export S3_ACCESS_KEY_ID=S3RVER            # s3rver's default; CI uses MinIO creds
export S3_SECRET_ACCESS_KEY=S3RVER
export S3_BUCKET_NAME=commerce-deliverables
export SMTP_HOST=localhost
export SMTP_PORT=1026
export MAILPIT_URL=http://127.0.0.1:8026
export EMAIL_PROVIDER=mailpit
export STRIPE_WEBHOOK_SECRET=whsec_test_ci_secret
export CONEKTA_WEBHOOK_SECRET=whsec_conekta_ci_secret
export ORDER_PROOF_SECRET=ci-only-order-proof-secret-not-a-production-value
export BETTER_AUTH_SECRET=ci-only-session-signing-secret-not-a-production-value
export NEXT_PUBLIC_APP_URL=http://localhost:3000
export UNSUBSCRIBE_SECRET=ci-only-unsubscribe-secret-not-a-production-value
export CONTACT_EMAIL=support@commerce.test
SH
```

`UNSUBSCRIBE_SECRET` is required for the newsletter-unsubscribe flow (and in
production the token verifier fails closed when it is missing) — omitting it
makes the unsubscribe E2E/page render "unavailable". Keep this file aligned with
the `env:` block in `.github/workflows/ci.yml`.

Verify the file exists before sourcing it — `. /tmp/ci-env.sh` on a missing
file fails the whole command chain and the build then runs with no env at all,
which is the failure mode described below.

### Rebuild after every source change, with the same env

`next start` serves the **compiled** `.next` output, so an edit to `src/` is
invisible until `npm run build` runs again. Worse, a build made **without** the
`env:` block from `ci.yml` bakes in missing secrets and produces a wave of
failures that look like regressions but are the environment:

```bash
# every time, or the run lies to you
# PORT must match NEXT_PUBLIC_APP_URL (set in the script above) and the
# PLAYWRIGHT_TEST_BASE_URL you pass to the tests.
test -f /tmp/ci-env.sh || echo "MISSING /tmp/ci-env.sh — recreate it above"
PORT=3000
test -f /tmp/ci-env.sh && . /tmp/ci-env.sh \
  && NEXT_PUBLIC_APP_URL="http://localhost:$PORT" npm run build \
  && npx next start -p "$PORT"
```

If a suite that was passing suddenly fails broadly after a small source change,
check the build env before reading a single assertion.

### Reproduce CI's environment literally

Gate 6 runs the **production** build, so anything the production path refuses to
do without configuration will fail there and not in unit or integration tests.
The clearest example: `ORDER_PROOF_SECRET`, which deliberately throws in
production rather than fall back to a forgeable constant. When CI did not
provide it, checkout threw while issuing the guest order proof and Playwright
reported only:

```
TimeoutError: page.waitForURL: Timeout 20000ms exceeded
```

A navigation timeout, for a missing environment variable. When an E2E fails in
BOTH CI and locally, and the local server log shows a thrown error, read the
server log before reading the test:

```bash
npx next start -p 3000 2>&1 | tee /tmp/server.log   # then grep for "⨯ Error"
```

Also check for a stale `.env.local` before concluding anything — it will supply
variables CI does not have and hide the difference you are chasing. Copy the
job's `env:` block from `.github/workflows/ci.yml` and run with `env -u`:

```bash
env -u BETTER_AUTH_SECRET ORDER_PROOF_SECRET=<ci-value> \
  DATABASE_URL=… npx next start -p 3000
```

## 5. Local Mailpit HTTP and S3-compatible test stubs

Without Docker, try [standalone test services](#standalone-test-services-for-presigned-uploads-and-mail-capture)
first. If those binaries are unavailable, the **test stubs** below can help with focused checks.
They are not full Mailpit or MinIO instances and do not validate production services.

### Start the stubs

Run each in its own terminal and leave both running while tests execute:

```bash
# Terminal 1: in-memory HTTP API for the Mailpit endpoints used by the app
node scripts/sandbox/mailpit-stub.cjs

# Terminal 2: installs s3rver@3.7.1 under /tmp on first run, then starts it
scripts/sandbox/start-s3rver-stub.sh
```

Defaults bind only to loopback: Mailpit HTTP at `127.0.0.1:8026` and the
S3-compatible API at `127.0.0.1:9002`. Override ports/paths with
`MAILPIT_STUB_PORT`, `S3_STUB_PORT`, `S3_STUB_ROOT`, or `S3_STUB_DATA_DIR` if
needed. Mail is held in memory and disappears when the process stops. S3
objects live under `/tmp/commerce-s3-stub/data` by default and are kept between
runs. Both processes stop with Ctrl-C.

The Mailpit stub implements only `POST /api/v1/send`, `GET /api/v1/messages`,
`GET /api/v1/message/:id`, and a basic health response. It does **not** provide
SMTP. The app's non-production email service uses the Mailpit HTTP API; setting
`SMTP_HOST`/`SMTP_PORT` is not needed for these tests. The stub preserves `ReplyTo` for the exercised API path, but does not prove
actual Mailpit header delivery; run that assertion against real Mailpit.

The S3 stub is `s3rver`, not MinIO. Its default test credentials are `S3RVER` /
`S3RVER`; the storage integration test verified bucket creation, object
write/read, metadata inspection, presigned read URL, and delete behavior.
Deliverable workflows also exercised listing objects. Note that `s3rver@3.7.1`
does not replicate full MinIO/S3 presigned POST policy enforcement (such as
`content-length-range`, `eq $Content-Type`, or bucket `POST` CORS headers) or
24-hour lifecycle expiration; run `tests/integration/catalog-import-upload.test.ts`
and `tests/e2e/admin-product-import.spec.ts` against real MinIO (or CI) to prove
presigned POST policy enforcement and CORS behavior.

### Point tests at the stubs

Keep the database variables from section 2, and export the service settings:

```bash
export MAILPIT_URL=http://127.0.0.1:8026
export S3_ENDPOINT=http://127.0.0.1:9002
export S3_REGION=us-east-1
export S3_ACCESS_KEY_ID=S3RVER
export S3_SECRET_ACCESS_KEY=S3RVER
export S3_BUCKET_NAME=commerce-deliverables

npx vitest run tests/integration/email.test.ts tests/integration/storage.test.ts
```

Then run the broader gates with these service variables plus the application
and test variables required by the suite (including the database settings above):

```bash
npm run test:integration
LD_LIBRARY_PATH=/tmp/libs/lib npx playwright test \
  --config=playwright.local.config.ts --retries=0
```

### Standalone test services for presigned uploads and mail capture

When Docker is unavailable, prefer real local services over the stubs. The Lite follow-up used
[MinIO `RELEASE.2025-06-13T11-33-47Z`](https://github.com/minio/minio/releases/tag/RELEASE.2025-06-13T11-33-47Z)
and [Mailpit `v1.27.10`](https://github.com/axllent/mailpit/releases/tag/v1.27.10) on Linux x64.
Verify downloads against the publisher's release SHA-256 **before** running them. Keep executables
and private data outside the checkout. These are test versions, not production recommendations.

With free ports, disposable credentials and the other [CI variables](../../.github/workflows/ci.yml)
set, use the following environment in the service and test shells. Do not source the S3rver
credentials or use a shared bucket. The nonstandard port keeps MinIO separate from the stub.

```bash
export S3_ENDPOINT=http://127.0.0.1:19002 S3_REGION=us-east-1 S3_FORCE_PATH_STYLE=true
export S3_BUCKET_NAME=commerce-deliverables MAILPIT_URL=http://127.0.0.1:8026

# Terminal 1: set S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY to local test values only.
MINIO_TEST_DATA=$(mktemp -d) || exit 1
MINIO_ROOT_USER="${S3_ACCESS_KEY_ID:?}" MINIO_ROOT_PASSWORD="${S3_SECRET_ACCESS_KEY:?}" \
  MINIO_BROWSER=off MINIO_UPDATE=off \
  MINIO_API_CORS_ALLOW_ORIGIN=http://localhost:3000,http://127.0.0.1:3000 \
  minio server --address 127.0.0.1:19002 --console-address 127.0.0.1:19003 "$MINIO_TEST_DATA"

# Terminal 2: HTTP capture; no external relay.
mailpit --listen 127.0.0.1:8026 --smtp 127.0.0.1:1026 --disable-version-check --smtp-disable-rdns

# Test shell: same local test credentials. The initializer writes the imports/ lifecycle rule.
curl -fsS "$S3_ENDPOINT/minio/health/live"
curl -fsS "$MAILPIT_URL/api/v1/info"
npx tsx scripts/storage/init-imports-lifecycle.ts
npx vitest run tests/integration/{email,storage,catalog-import-upload}.test.ts
```

Run `tests/e2e/admin-product-import.spec.ts` after a production build to verify browser POSTs from
port 3000. The mail test exercises Mailpit's HTTP API, not SMTP. Stop both processes after the run.
`npm run doctor` still checks Compose and port 9002, not the override above.

### Bune Lite storefront checks

For a standalone test store, explicitly export `DATABASE_URL`, `DATABASE_URL_UNPOOLED` and
`E2E_DATABASE_URL` to the same verified, migrated, disposable local database with legal fixtures.
Playwright and the themed runner use the **exported** E2E URL or `commerce_bune_test` on 5434,
not `.env.local` or the preserved `commerce_bune` runtime URL. Do not attach to a remote server.
The SQL role needs `CREATEDB`. Use local HTTP, path-style S3 with permission to create, list
and remove test buckets and objects.
Leave `THEME_PACKS` unset. After `npm run build`, the repository config starts the default app on 3000.

- `tests/e2e/storefront-lite.spec.ts` and `storefront-lite-visual.spec.ts` use
  `helpers/storefront-lite-app.ts` and the existing
  `tests/helpers/legal-app.ts` fixture. Each worker gets a separate migrated database, Next build
  copy, cache, port and random `bune-lite-*` bucket. The test creates its own admin and signs in.
  Do not run the settings outage or cleanup SQL against the shared store. Normal teardown removes
  the worker's resources, including uploads left behind by an interrupted assertion.
- `tests/e2e/storefront-lite-fonts.spec.ts` uses the default app and Chromium to check both locales.
  To exercise concurrent runs, use `npx playwright test tests/e2e/storefront-lite*.spec.ts --repeat-each=2 --workers=2 --retries=0`.
  Compare shared settings, catalog, sessions, audit rows and bucket contents before and after.

`npm run test:e2e:theme:screens` uses port 3100 for separate `none`, `atelier-sample` and
`editorial-reference` processes. Free both ports before `npm run verify`. Report the services
actually used. The verification report quotes commands as literal Markdown; do not re-execute
gates while logging their results.

### Verified coverage and limits

With these stubs, the full local production-build E2E run passed **47 tests**
and skipped **1** (`theme-override`, which requires `THEME_PACKS`; that test
passes separately with `THEME_PACKS=atelier-sample`). The contact notification
flow that previously failed without Mailpit now passes. Integration coverage
reaches **213/213 tests across 46/46 files**; storage, email, booking-email,
booking-reminder, deliverable, and worker-storage tests pass. The legal-documents
parent-delete assertion that used to fail here was a real portability bug, now
fixed: PostgreSQL 18 changed the SQLSTATE for a violated `ON DELETE RESTRICT`
foreign key from 23503 (`foreign_key_violation`) to 23001
(`restrict_violation`), so the test pinned one major's spelling. It now asserts
the condition via `isReferencedRowViolation` in `tests/helpers/postgres-error.ts`.
That historical run used PostgreSQL 19.0 beta, not CI's PostgreSQL 16, so it is
not a claim of full CI parity. Even when using the pinned PostgreSQL 16 binary,
the service stubs remain different from CI. `npm run verify` remains a separate required gate.

These results show the stubs unblock the exercised local test paths; they do
not emulate all Mailpit/MinIO behavior, SMTP, or cloud-provider semantics.
Use real CI services for release evidence and compare failures against CI before
attributing them to a code change.

## 6. What still cannot be done from here

- **CI logs and artifacts.** `gh run view --log` and artifact downloads resolve
  to `*.blob.core.windows.net`, which TLS-closes. Only
  `gh api repos/…/check-runs/<id>/annotations` works. Ask the user to read the
  run page, or run the failing gate locally with the recipe above.

## 7. Cheat sheet

```bash
# Chromium
mkdir -p /tmp/chrom && cd /tmp/chrom && npm init -y && npm i @sparticuz/chromium
node -e 'const m=require("@sparticuz/chromium"),C=m.default??m;C.executablePath().then(console.log)'
node -e 'const f=require("fs"),z=require("zlib");f.writeFileSync("/tmp/al2023.tar",z.brotliDecompressSync(f.readFileSync("node_modules/@sparticuz/chromium/bin/al2023.tar.br")))'
mkdir -p /tmp/libs && tar -xf /tmp/al2023.tar -C /tmp/libs
LD_LIBRARY_PATH=/tmp/libs/lib /tmp/chromium --version      # Chromium 158.0.8127.0

# Postgres
mkdir -p /tmp/pgtest && cd /tmp/pgtest && npm init -y && npm i @embedded-postgres/linux-x64
B=/tmp/pgtest/node_modules/@embedded-postgres/linux-x64/native/bin
$B/initdb -D /tmp/pgdata -U commerce --auth=trust
$B/pg_ctl -D /tmp/pgdata -o "-p 5434 -k /tmp" -l /tmp/pg.log start

# E2E (always both variables)
LD_LIBRARY_PATH=/tmp/libs/lib npx playwright test --config=playwright.local.config.ts
```

## 8. When this guide is wrong

Package layouts change. Verify rather than assume, and fix this file in the
same commit that proves it wrong:

```bash
ls node_modules/@embedded-postgres/linux-x64/native/bin/   # psql present?
ls node_modules/@sparticuz/chromium/bin/                   # *.br names changed?
grep -m1 '"version"' node_modules/@sparticuz/chromium/package.json
```
