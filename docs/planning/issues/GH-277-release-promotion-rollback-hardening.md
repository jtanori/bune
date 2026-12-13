# GH-277 — Release promotion/rollback hardening

- **Issue:** [#277](https://github.com/jtanori/com/issues/277)
- **Status:** Planned — implementation in progress
- **Scope:** `scripts/deploy/`, `tests/unit/`, `.github/workflows/release.yml`, release operations docs.
- **Non-goals:** rewriting the release architecture, changing production aliases/settings in the code PR, database migrations, or changing the `v0.1.7` tag.

## Incident

The `v0.1.7` formal release failed after deployment for two independent reasons:

1. **Smoke false positive.** `scripts/deploy/smoke.ts` flags any occurrence of `localhost` or `127.0.0.1` in the full HTML. The new LLM help copy contains the prose “localhost endpoints are exempt”, so every page failed with `status 200 … localhost in HTML`.
2. **Unsafe rollback target.** The first failed attempt left `dpl_ARHs…` as the active production target without the `www.bretu.dev` alias (`autoAssignCustomDomains=false`). The second attempt recorded that unaliased deployment as `previousId`. Smoke failed, rollback promoted `dpl_ARHs…`, then alias verification failed. The target moved but the custom domain stayed on `dpl_Emhs…`, leaving target/alias split.

Root causes:

- `smoke.ts:304` uses `/(?:localhost|127\.0\.0\.1)/i.test(html)` with no URL context.
- `vercel.ts` records the active target as the rollback target even when that target is a failed, unaliased attempt.
- `rollbackAndVerifyProductionTarget` sends the rollback mutation before requiring the target to own the aliases (or prove that promotion will assign them).
- `autoAssignCustomDomains` is mutable by external actors; the workflow only warns and does not assert the production invariants.
- Failed promotion/rollback verification can leave the target and aliases split, with no compensation.

## Goals / acceptance criteria

- **AC-01** Smoke’s localhost guard matches URL contexts only (`http(s)://localhost`, `//localhost`, `localhost:port`, `127.0.0.1` with scheme/port); prose is not a leak. Unit tests cover prose and real leaks.
- **AC-02** The release selects the last **known-good, alias-owning** production deployment as the rollback target, not merely the current target. If none exists, the release fails before creating/promoting a candidate.
- **AC-03** No promotion or rollback mutation is sent when the required aliases cannot be guaranteed: `autoAssignCustomDomains=false` plus a candidate/rollback target that does not already own every configured host fails before mutation.
- **AC-04** Preflight asserts `autoAssignCustomDomains=true` and `gitProviderOptions.createDeployments="disabled"`. Failure is actionable and occurs before backup/migration/deploy. Both values are recorded in release evidence.
- **AC-05** A failed promotion/rollback verification never leaves a silent target/alias split: the state records the active target and aliases and marks `promotion-unverified`/`rollback-unverified` with a `quarantined` reconciliation. Subsequent releases/rollbacks refuse until an operator reconciles. Automatic compensation is deliberately not attempted because Vercel has no compare-and-swap and a second mutation can worsen the split.
- **AC-06** Unit tests cover: prose vs URL localhost, previous target without aliases, `autoAssignCustomDomains` false/true, failed-attempt poisoning of `previousId`, rollback alias mismatch before/after mutation, target drift, and settings-invariant failures.
- **AC-07** Operations docs state the single-writer rule, the required project settings, the known-good rollback selection, and the manual reconciliation procedure.

## Design

### 1. URL-scoped localhost detector

Add to `scripts/deploy/smoke.ts`:

```ts
export function findLocalhostLeak(html: string): string | null;
```

Match only URL/authority contexts:

- `/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i`
- `/\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i`
- `/(?:^|[\s"'(=])(?:localhost|127\.0\.0\.1):\d+/i`

Bare `localhost` in prose does not match. Use the match text in the failure detail. Add table-driven tests in `tests/unit/smoke.test.ts`.

### 2. Production settings invariants

Add a pure evaluator plus a preflight script:

- `scripts/deploy/production-settings.ts`
  - `evaluateProductionSettings(project): { ok: boolean; failures: string[] }`
  - Requires `autoAssignCustomDomains === true` and `gitProviderOptions.createDeployments === "disabled"`.
- `scripts/deploy/verify-production-settings.ts`
  - Reads the project through the existing Vercel client and exits non-zero with the failures.
- `.github/workflows/release.yml`: run it after `Preflight`, before `Backup`.
- `rollback.ts` and `vercel.ts` call the same evaluator before any mutation.
- Record `projectSettings: { autoAssignCustomDomains, createDeployments }` in release state/evidence.

Rationale: `autoAssignCustomDomains=true` is required for explicit promotion/rollback to move custom domains; `createDeployments="disabled"` is the actual anti-bypass control for Git pushes. Do not use `autoAssignCustomDomains=false` as the anti-bypass lever.

### 3. Known-good rollback target

Add to the Vercel client:

- `listProductionDeployments(): Promise<VercelDeployment[]>` (`/v6/deployments?projectId=…&target=production&state=READY&limit=…`).

Add a resolver in `vercel.ts`:

```ts
resolveKnownGoodRollbackTarget({ client, project, expectedHosts });
```

- If the active production target owns every required host, use it.
- Otherwise scan recent READY production deployments (bounded, e.g., 20) and select the newest one whose `alias` contains every host and whose project/SHA/READY identity is valid.
- If none, fail before candidate creation with “no verified alias-owning production deployment is available as a rollback target.”
- Persist `previousId`, `previousAliases`, `previousVerified`, and `previousSha` in `ReleaseState.deployment`.

This prevents a failed attempt from poisoning the next release’s rollback target.

### 4. Alias preconditions and compensation

`promoteAndVerifyProductionTarget`:

- Before sending promotion, read the candidate deployment/aliases.
- If `autoAssignCustomDomains=false` and the candidate does not already own all required hosts, throw **before** the POST: promotion cannot assign aliases.
- After a sent promotion, if verification times out with the target moved but aliases missing, do **not** send a second mutation. Mark `promotion-unverified` with a `quarantined` reconciliation; a second mutation without a compare-and-swap can worsen the split. Releases require manual reconciliation.

`rollbackAndVerifyProductionTarget`:

- Before sending rollback, require the target to own all required hosts **or** `autoAssignCustomDomains=true` (promotion can assign).
- If neither, throw `VercelRollbackNotAppliedError` before mutation.
- After a sent rollback, if verification fails with the target moved but aliases missing, do **not** send a compensating mutation; mark `rollback-unverified`/`quarantined` and keep the delivery freeze until an operator reconciles.

Quarantine means: write the active target/aliases to state/evidence and make subsequent auto-rollback/release preflight refuse until an operator reconciles.

### 5. State and evidence

Extend `ReleaseState.deployment` with:

- `previousAliases?: string[]`
- `previousVerified?: boolean`
- `previousSha?: string`
- `projectSettings?: { autoAssignCustomDomains?: boolean; createDeployments?: string }`
- `reconciliation?: { attempted: boolean; status: "none" | "compensated" | "quarantined"; detail?: string }`

Extend evidence rendering to show the rollback target’s alias ownership and settings.

## Files

- `scripts/deploy/smoke.ts` — URL-scoped detector.
- `scripts/deploy/vercel.ts` — known-good resolver, alias preconditions, compensation.
- `scripts/deploy/rollback.ts` — use the known-good target and settings invariants.
- `scripts/deploy/state.ts` — new fields.
- `scripts/deploy/production-settings.ts` — pure evaluator (new).
- `scripts/deploy/verify-production-settings.ts` — preflight entrypoint (new).
- `.github/workflows/release.yml` — settings preflight step.
- `tests/unit/smoke.test.ts`, `deploy-vercel.test.ts`, `deploy-rollback-policy.test.ts`, new `production-settings.test.ts`.
- `docs/operations/OPERATIONS.md`, `docs/operations/DEPLOYMENT.md`, `docs/planning/issues/ISS-269-vercel-deployment-promotion.md` addendum.

## Verification

```bash
npx vitest run tests/unit/smoke.test.ts tests/unit/deploy-vercel.test.ts \
  tests/unit/deploy-rollback-policy.test.ts tests/unit/production-settings.test.ts
npm run typecheck
npm run lint
npx vitest run tests/unit
npm run build
```

Full CI is the final gate. No production deployment, alias change, or setting change is part of the code PR.

## Rollout

1. Merge the code fix.
2. Reconcile production under separate approval: stop the external connector, set `autoAssignCustomDomains=true`, promote the live alias-owning deployment (`dpl_Emhs…`), verify target/aliases and live 200/200/307.
3. Create a new tag (`v0.1.8`) at the merged fix commit; do not move `v0.1.7`.
4. Run the protected release; verify target/alias/smoke/evidence.

## Risks

- Vercel exposes no compare-and-swap promotion; the single-operator window remains operational, not code-enforced.
- Alias propagation can lag; verification is bounded and reconciles reads.
- Old release snapshots may lack `previousAliases`; they must require an explicit manual target.
- Changing `autoAssignCustomDomains` remains an operator action; the pipeline asserts it but does not mutate it.
