# ISS-269: Promote and verify exact Vercel deployments

## Goal

A release or rollback may be reported healthy only after the exact deployment intended by that action is the active Vercel production target, its configured public hostname is assigned to it, and smoke has run against that hostname. `target: production` and `READY` alone are not proof of promotion.

## Incident

During the v0.1.6 booking cutover, the exact-SHA deployment was READY but only had its generated Vercel alias. With `autoAssignCustomDomains=false`, the custom domain remained on v0.1.4. The release workflow's smoke used `PROD_APP_URL`, so its initial green result checked the previous deployment. Manual promotion was required before maintenance appeared on the live domain.

## Baseline code gaps (before ISS-269 implementation)

- `scripts/deploy/vercel.ts` creates and polls a deployment but does not promote it or verify the active production target and aliases.
- It derives `previousId` from the latest READY production deployment, which may not be the deployment currently serving the project aliases.
- `release.yml` runs smoke against the configured public URL after a fixed ten-second sleep, without proving that URL reaches the candidate.
- `scripts/deploy/rollback.ts` treats a successful rollback API response as promotion without checking the resulting target/aliases.
- Existing unit tests cover request construction and simple READY/failed state classification, not the deployment lifecycle.

## Design invariants

1. Capture the project's active production target before creating the candidate; use that exact ID as the rollback target.
2. Verify the candidate's project, exact commit SHA, target, and READY state.
3. Promote once unless the candidate is already the active production target with every configured production host in its alias list. If the pointer is the candidate but aliases are incomplete, send the one promotion request and verify; do not repeat it after an ambiguous result.
4. Smoke must run after alias verification, against the configured public host. Record candidate ID/SHA, previous target ID, verified target ID, and verified host in release evidence.
5. Before promotion/rollback, detect if the active target drifted from the expected target and do not overwrite drift observed by a read. Vercel provides no compare-and-swap promotion precondition, so this does not eliminate a race after the read. For this solo-team deployment, treat releases and rollbacks as a single-operator production change window: no dashboard or other production promotion while one is in progress. Enforceable provider-side single-writer access is not a blocker for this issue; revisit it if the project gains other production writers or is forked.
6. Treat API timeouts as ambiguous. Re-read Vercel state before retrying. Never blindly repeat create/promote requests or report success when state cannot be proven.
7. Rollback smoke may run only after the intended previous deployment is confirmed as the active target and its aliases are verified. Keep existing schema-compatibility and delivery-claim protections.
8. Observe and report `autoAssignCustomDomains` before/after promotion. Do not silently toggle or assume its value; document any side effect of the supported promotion API.

## Initial implementation sequence (completed in `22f3ed1`)

1. Extend the typed Vercel project/deployment models and add a small injectable Vercel API client for project reads, deployment create/read, promotion, and rollback verification.
2. Refactor the deployment path into a testable state machine: snapshot active target; create exact SHA; poll READY; reconcile current target; promote if needed; poll target/aliases to a bounded deadline; record state/evidence only as verified. On uncertain outcomes, fail with an explicit reconciliation message and preserve the known IDs.
3. Update release workflow inputs/outputs so the deployment step receives the expected production URL, smoke runs only after verified promotion, and the evidence names the exact candidate and active target. Replace the fixed sleep with the bounded promotion/alias/readiness checks.
4. Update rollback execution to verify that the target is READY, that the active target has not drifted unexpectedly, and that the intended rollback target/aliases are active before post-rollback smoke. Restore manual rollback state from the exact tag's release-evidence artifact matched to the current Vercel target; fail closed if unavailable. Permit explicit, guarded manual rollback from promotion-unverified or legacy snapshots only when live target reconciliation succeeds. Unknown outcomes keep existing delivery-fence protections in place and stop for reconciliation.
5. Extend release state/evidence and operations docs with the active target, aliases, promotion state, and API-uncertain recovery procedure.
6. Add mocked tests for `autoAssignCustomDomains=false`, delayed alias propagation, stale/wrong/missing targets, wrong SHA/project, API errors/timeouts, retry reconciliation, redirect host validation, rollback verification, and evidence contents.
7. Run focused tests, typecheck, lint, full CI, and review the diff step by step. Once satisfied, commit and push this branch, open a PR, then wait for CI and review. Do not merge, change production aliases, or deploy while implementing this issue.

## Failure policy

- If creation fails definitively, fail without promoting.
- If a promotion request fails or times out, reconcile the project target and deployment before any retry.
- If the candidate is not active, do not smoke it as production.
- If the candidate is active but the expected host cannot be verified, fail and report the active candidate and previously captured target; do not claim smoke success or blindly retry. Require an explicit reconciliation/rollback decision if the active production state is uncertain.
- If smoke fails after verified promotion, retain the existing guarded rollback path, now with target/alias verification before rollback smoke.

## Code review follow-up plan

### Review findings already addressed in `22f3ed1`

Retain regression coverage for these changes; do not redo them as part of the follow-up:

- Require the ISS-269 tool-version markers in the release candidate before backup/migration, and gate smoke on verified deployment outputs.
- Discover rollback evidence using GET-based artifact listing without assuming the workflow run SHA is the deployed SHA; validate each downloaded state against tag, release SHA, and live production target.
- Document and warn about provider-side `autoAssignCustomDomains` behavior.
- Distinguish a pre-smoke target-verification failure from an application probe failure and prevent it from triggering automatic rollback.
- Reject malformed configured production URLs, cap verification reads at the remaining deadline, restore the old freeze only when rollback sent no mutation, and reject `--rollback` in the deploy CLI.

### Follow-up implementation

1. **Smoke evidence distinguishes precheck from postcheck failure.** State now records `probesRun` separately from `verificationFailed`. A failed precheck reports smoke not run; a failed postcheck reports probes ran but final target verification failed. The requested deployment ID/SHA remain distinct from the tested identity. Unit tests cover both cases and ordinary application-probe failure.
2. **Promotion-unverified manual recovery requires an explicit destination.** The rollback state resolver rejects the implicit `previous` target for promotion-unverified snapshots before opening the delivery freeze or sending a Vercel request. Verified snapshots may still use `previous`; legacy snapshots remain recoverable only with an explicit target. The workflow artifact predicate enforces the same condition before accepting the evidence. Tests cover state resolution and the workflow predicate.
3. **Validation completed locally:** full unit suite, typecheck, lint, Prettier, and `git diff --check` pass. The initial read-only adversarial review against `main...HEAD` was completed before implementing this remediation.
4. **Release boundaries:** commit/push only to the current branch; no merge, production deployment, alias mutation, or project-setting change as part of this issue.

### Adversarial review findings — follow-up implementation

The read-only review against the updated `main` identified three in-scope gaps. The follow-up below addresses them while keeping deployment and rollback fail-closed:

1. **Admin redirect destination validation is implemented.** `scripts/deploy/smoke.ts` resolves the manually handled `/en/admin` `Location` against the request URL, then requires HTTPS, no credentials or non-default port, and a configured verified hostname. Missing or malformed locations fail. Smoke unit tests cover same-host absolute/relative redirects, off-host and scheme-relative destinations, protocol downgrade, credentials, non-default ports, and missing/malformed headers.
2. **Rollback-to-current-target rejection is implemented.** `scripts/deploy/rollback.ts` rejects `targetId === expectedCurrentId` before opening the delivery-claim fence or recording an attempt. The rollback policy regression checks guard ordering before fence opening and attempt recording; the Vercel verifier regression proves equality is rejected before any API read or mutation. Distinct-target rollback coverage remains.
3. **Production-host validation is implemented.** `expectedProductionHosts` requires a syntactically valid DNS hostname and rejects all IPv4/IPv6 literals, single-label names, and special-use/reserved or local-use suffixes (`.test`, `.invalid`, `.example`, `.localhost`, `.local`, `.internal`, `.home.arpa`, `.onion`, and `.arpa`). It does not perform DNS lookups. Release and rollback validate hosts before deployment creation, promotion, or opening the delivery fence. Table-driven tests cover IP literals, reserved/local names, malformed origins, and a valid public DNS name. An entrypoint-level mocked-fetch regression confirms invalid configuration makes no Vercel API requests.
4. **Validation and pre-push review completed:** focused deployment tests (52 tests), full unit suite (146 files / 1,721 tests), typecheck, lint, Prettier, and `git diff --check` pass. The implementation and full branch diff were reviewed against the current `origin/main` before pushing.
5. **Boundaries:** code/tests/docs only; no merge, production deployment, alias change, Vercel project-setting change, or database/data mutation. Preserve the documented single-operator production change window; it is operational, not code-enforced serialization.

### Additional CHANGES_REQUESTED findings — implementation and review

The reviews through commit `2c5e4d6` identified three additional in-scope gaps. Artifact contents and live Vercel state are treated as independent evidence: neither alone is sufficient. The proposals were reviewed step by step before implementation; no unresolved design issues remained.

1. **Bind rollback evidence to the trusted release workflow.** The rollback workflow now follows each artifact's `workflow_run.id` and accepts only completed runs of `.github/workflows/release.yml` triggered by `release` or by `workflow_dispatch` from the repository default branch. It intentionally does not require a successful conclusion or equality between workflow `head_sha` and deployed `RELEASE_SHA`: rollback may follow a post-deployment smoke failure, and a trusted manual release can select a separately tagged SHA. Existing exact tag/SHA/live-target checks remain in force, and invalid/missing artifact candidates are skipped in favor of later candidates. Unit coverage exercises trusted and rejected run metadata, including a failed completed release run; workflow assertions cover the metadata and event/ref gates.
2. **Add guarded recovery for an interrupted `promoting` state.** Recovery is allowed only for a manual rollback with an explicit destination, never for automatic rollback or implicit `previous`. Before changing the delivery freeze, the implementation reads Vercel and confirms the recorded candidate remains the active production target; for `promoting`, it also confirms the configured project, recorded SHA, and READY state. Existing schema-compatibility checks, delivery-claim fencing, alias verification, and single-mutation/reconciliation rules remain in force. The workflow artifact selector mirrors the explicit-target predicate. Unit tests cover the state/target policy and valid, stale, and wrong-SHA preflight cases; the preflight occurs before freeze mutation.
3. **Prevent a stale rollback no-op from replacing freeze ownership.** After opening the delivery-claim fence and checking claims/unknown freeze state, but before writing a new freeze generation or rollback-attempt state, the implementation verifies that Vercel's live production target equals `expectedCurrentId`. If the requested destination is already active while the snapshot expects another current target, the verifier raises `VercelRollbackNotAppliedError` and sends no rollback request. The ordering is covered by a regression assertion, with verifier tests for active-target drift and an already-active stale destination. Normal post-request reconciliation remains unchanged.
4. **Validation and boundaries.** Focused rollback policy/Vercel tests pass (38 tests); the full unit suite passes (146 files / 1,724 tests); typecheck and lint pass; `git diff --check` passes. `npm run format:check` fails on 298 repository-wide pre-existing formatting warnings, including many files outside this change; all changed files were individually formatted with Prettier. No merge, push, deployment, production alias or Vercel-setting change, or database/data mutation has occurred. Preserve the accepted single-operator production change window; it remains operational, not code-enforced.

### Accepted concurrency control for this solo team

The read-then-promote race is a valid provider/API limitation: Vercel does not offer a compare-and-swap precondition for this promotion request, and GitHub workflow concurrency cannot serialize a dashboard action. For the current solo team, accept the documented operational control rather than blocking this PR on provider-side single-writer permissions. The operator running a release/rollback owns a single production change window and must not promote through the dashboard or another workflow until the operation has completed and its target/aliases are reconciled. Keep the limitation explicit in operations documentation; do not describe it as code-enforced protection. If additional production writers are introduced, reassess permissions or another provider-side control before relying on the same assumption.

## Scope / non-goals

- No production deployment, alias change, Vercel project-setting mutation, database migration, or data import is part of this issue.
- No new environment or approval workflow is required.
- Do not hard-code `bretu.dev`; derive the expected hostname from deployment configuration.
- Do not depend on the domain-level API if the token lacks access; use the project production-target/alias response plus live checks of the configured host.

## Addendum (2026-12-12, #277)

The `v0.1.7` release exposed two remaining gaps after the ISS-269 implementation:

1. **Smoke false positive.** `smoke.ts` matched the bare word `localhost` anywhere in
   the HTML, so new LLM help copy containing “localhost endpoints are exempt” failed
   every page despite `200` responses. The guard now matches only URL forms
   (`http(s)://localhost`, `//localhost`, `localhost:port`, loopback with scheme/port).
2. **Unsafe rollback target.** The first failed attempt left an unaliased deployment as
   the active target. The next release recorded it as `previousId`; rollback promoted it,
   then failed alias verification and left the target/alias split. The deploy path now
   selects the last known-good deployment that owns every configured host, and refuses
   to release when none exists. Promotion/rollback also refuse before mutation when
   `autoAssignCustomDomains=false` and the target lacks the aliases.

The release preflight now asserts `autoAssignCustomDomains=true` and
`gitProviderOptions.createDeployments="disabled"` before backup/migration; both are
recorded in evidence. The single-writer rule remains operational: do not let another
connector or dashboard action mutate the production target or project settings during
a release/rollback window.
