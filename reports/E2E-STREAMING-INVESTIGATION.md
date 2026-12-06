# Catalog/PDP duplicate-locator investigation

Date: 2026-12-06
Baseline: PR #100, `d5f6056`.

## Finding

The three reported failures were reproduced against a local production build:
storefront PDP heading, storefront catalog heading, and PDP JSON-LD strict read.

The original diagnosis of persistent duplicate page rendering was not confirmed.
For both catalog and PDP:

| Observation                              | Heading count | Relevant JSON-LD count |
| ---------------------------------------- | ------------- | ---------------------- |
| Raw SSR HTML tags                        | 1             | 1                      |
| Browser during stream/hydration hand-off | 2             | 2                      |
| Browser after streamed segments commit   | 1             | 1                      |

The temporary second copy was inside React's hidden `div#S:*` streaming transport
container; the live copy was under `main`. No page errors were observed in the
browser diagnostic. The server response did not contain two page trees.

React can defer its streamed segment commit beyond the browser `load` event.
Hydration can mount the live tree before the hidden transport copy is removed.
A strict Playwright single-element operation observes both, even though one is
hidden. Waiting only for `toHaveCount(1)` was also insufficient: it could pass
before hydration introduced the transient second copy.

## Solution

- Add `waitForStreamedContent` in `tests/e2e/helpers/streaming.ts`: after `load`,
  wait for hidden React `S:*` segment containers to be removed.
- Use this readiness boundary before catalog/PDP heading and JSON-LD assertions.
- Keep the original strict assertions; do not use `.first()`, visible-only
  filtering, arbitrary sleeps, or remove the loading skeletons.
- Assert exactly one heading and JSON-LD block in actual SSR tags and in the
  settled DOM. Add catalog ItemList coverage alongside the existing PDP checks.
- Add a negative-control test: persistent hidden duplicate headings and JSON-LD
  still fail the uniqueness assertions. Add a staged-segment readiness test.

This is a test synchronization fix, not a theme fallback or SEO rendering change.
The helper intentionally depends on React's current streaming transport markup;
revisit it on framework upgrades. A stuck segment fails the wait instead of
being silently ignored.

## Verification

- Before fix: targeted original specs reproduced all three reported failures.
- After fix: storefront + SEO specs, 7/7 passed.
- Stability: those specs repeated five times with one worker, **35/35 passed**,
  with no test retries.
- Final run including readiness/negative-control tests: **9/9 passed**.
- Full unit suite: **451/451 passed**, 57 files.
- Production build: passed (application source unchanged by this fix).
- TypeScript `--noEmit`: passed.
- Targeted ESLint and Prettier: passed.

Normal CI reproduction command:

```bash
npx playwright test tests/e2e/storefront.spec.ts tests/e2e/seo-metadata.spec.ts \
  tests/e2e/streaming.spec.ts --project=chromium --workers=1
```

Local verification used the unchanged production app with a disposable seeded
PostgreSQL 19 instance and Chromium 158 obtained through npm packages, because
Docker and Playwright's browser-download host were unavailable in the sandbox.
An external temporary Playwright configuration selected that browser and the
running local production server, with one worker and zero retries. CI uses
PostgreSQL 16 and its normal Playwright browser, so a CI rerun remains necessary.
No project dependencies, application rendering code, or Playwright production
configuration were changed. No full Gate 6 suite or full integration suite was
claimed; the targeted specs do not establish MinIO/Mailpit integration health.

No production database, release state, deployments, or drill evidence changed.
The successful branch restore drill and outstanding dump/rollback/N-1 legs are
independent of this test synchronization fix.
