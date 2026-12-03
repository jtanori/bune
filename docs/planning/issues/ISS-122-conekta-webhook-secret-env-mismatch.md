# ISS-122: Conekta webhook verification reads an undocumented env var — production configured per `.env.example` would verify against the public dev-default secret

- **Issue**: ISS-122
- **Date found**: 2026-12-03, while implementing ISS-120 (documented as its "Related finding")
- **Status**: Done (2026-12-03 — fix PR #32, CI run
  [47082656409](https://github.com/jtanori/com/actions/runs/47082656409), all six gates ✓)
- **Epic**: Cross-cutting (payments / security)
- **Priority**: P1 (Critical) — `security`, `payments`
- **Subsystem**: `src/modules/payments/conekta.ts`, `.env.example`, `.github/workflows/ci.yml`
- **GitHub**: TBD — file from this spec (sandbox token is issue-write blocked)

## Problem & Audit Evidence

The Conekta adapter resolves its webhook verification secret from
**`CONEKTA_SECRET_KEY`**, but every documented/configured source names
**`CONEKTA_WEBHOOK_SECRET`**:

| Source | Variable |
|---|---|
| `src/modules/payments/conekta.ts:40,59` (adapter reads) | `process.env.CONEKTA_SECRET_KEY \|\| "key_default_dev_secret"` |
| `.env.example:32` (documents) | `CONEKTA_WEBHOOK_SECRET=` |
| `.github/workflows/ci.yml:22` (sets) | `CONEKTA_WEBHOOK_SECRET: whsec_conekta_ci_secret` |
| anything in `src/` reading `CONEKTA_WEBHOOK_SECRET` | **nothing** (grep: zero matches) |

Stripe is consistent by contrast: `stripe.ts` reads `STRIPE_WEBHOOK_SECRET`, which matches
`.env.example` and `ci.yml`.

## Impact

A deployment configured exactly per `.env.example` sets `CONEKTA_WEBHOOK_SECRET`, the adapter
ignores it, and falls back to the **public dev-default** `key_default_dev_secret`:

1. **Legitimately signed Conekta webhooks are rejected** (HMAC computed with the real
   provider secret never matches the dev-default) → `order.paid` events fail → orders never
   transition to paid. Silent revenue loss.
2. **Signature forgery is trivial**: anyone who has read this repo knows the fallback secret
   and can forge valid `x-conekta-signature` digests → mark arbitrary orders as paid without
   paying. The handler's fail-closed 400 is bypassed by "valid" signatures.

Why CI has never caught this: CI sets `CONEKTA_WEBHOOK_SECRET` (unread) and not
`CONEKTA_SECRET_KEY` (read), so both the fixture and the adapter land on the dev-default —
an accidental match documented during ISS-120 (which made the route tests hermetic by
stubbing **both** names; those stubs keep working after this fix, see Scope).

## Scope & Implementation Plan

1. **Option A (recommended)** — align the adapter with the documented convention and the
   Stripe precedent: resolve
   `process.env.CONEKTA_WEBHOOK_SECRET || process.env.CONEKTA_SECRET_KEY || <dev default>`
   in `conekta.ts` (both `verifyWebhookSignature` and `parseWebhookEvent` defaults).
   `CONEKTA_SECRET_KEY` stays as a legacy fallback so existing deployments keep working.
2. Align docs/config in the **same commit** (ADR-030 Doc-Touch Matrix): `.env.example`
   already names `CONEKTA_WEBHOOK_SECRET` (no change needed — verify); update
   `docs/` references to the Conekta secret if any name `CONEKTA_SECRET_KEY`.
3. Evidence tests:
   - Integration (route-level, CI-parity): with `CONEKTA_WEBHOOK_SECRET=whsec_A` and
     `CONEKTA_SECRET_KEY` **unset**, a webhook signed with `whsec_A` must return 200;
     signed with anything else → 400.
   - Unit/adapter-level: precedence `CONEKTA_WEBHOOK_SECRET` > `CONEKTA_SECRET_KEY` >
     dev-default; legacy-only deployments (only `CONEKTA_SECRET_KEY` set) still verify.
4. **Rejected alternatives**:
   - Option B — rename the documented variable to `CONEKTA_SECRET_KEY`: breaks the published
     `.env.example` contract and diverges from the Stripe convention.
   - Option C — drop the dev-default fallback entirely (fail closed when unconfigured): good
     hardening, but changes local-dev ergonomics and belongs in a separate, explicitly
     decided change.

## Acceptance Criteria

- [x] AC-1: With only `CONEKTA_WEBHOOK_SECRET` set, the adapter verifies webhooks signed
      with that value (integration evidence, production-parity env). —
      `conekta-webhook-secret.test.ts` test 1 (200 `processed`) green in CI Gate 4,
      run 47082656409.
- [x] AC-2: `CONEKTA_SECRET_KEY` remains a working legacy fallback; precedence is
      `CONEKTA_WEBHOOK_SECRET` > `CONEKTA_SECRET_KEY` > dev-default (unit evidence). —
      4 unit tests in `payments.test.ts`: green locally (no DB needed) and in CI Gate 3.
- [x] AC-3: `.env.example`, `ci.yml`, and docs name exactly the variables the code reads;
      no stale references (ADR-030 same-commit rule). — `.env.example`, `payments.md`,
      `INTEGRATIONS.md` updated in commit `04acc28`; `ci.yml` already set the now-read
      variable (no change needed); repo-wide grep shows no stale `CONEKTA_SECRET_KEY`
      references outside the legacy-fallback docs/tests.
- [x] AC-4: ISS-120's hermetic route-test stubs (both names) keep `webhooks.test.ts` green
      without edits — verify in the fix PR's CI run. — Comment-only touch; stubs and
      assertions unchanged; Gate 4 ✓ run 47082656409.
- [x] AC-5: Fail-closed behavior preserved: wrong/missing signature → 400; no relaxation of
      `timingSafeEqual` verification; no real secrets committed. — Forged-signature 400
      test green (Gate 4); verification code untouched; fixtures are dev-only values.
- [x] AC-6: Evidence record per EVIDENCE-STANDARD attached to the fix PR. — PR #32
      evidence comment.

## Verification

```bash
# Adapter-level (needs Docker/CI-parity env for integration):
CONEKTA_WEBHOOK_SECRET=whsec_A npx vitest run tests/integration/webhooks.test.ts

# Full gates:
bash scripts/verify.sh   # or rely on the fix PR's CI run
```

## Dependencies & Related

- **Found via**: ISS-120 (GitHub #24, merged) — "Related finding" section of its spec.
  ISS-120's completion checklist requires this issue to exist before Done.
- **Blocks**: honest production-readiness assessment for Conekta checkout (ISS-105 merge
  depends on trustworthy webhook verification).
- **Coordinate with**: ISS-105 (PR #23, open) — its `conekta.ts` changes must not conflict
  with the secret-resolution edit; rebase this fix if #23 lands first.

## Security Considerations

- This is a security fix: the dev-default fallback must remain dev-only; never commit a real
  provider secret to align the names.
- Keep `crypto.timingSafeEqual` comparison and the handler's fail-closed 400 path untouched.
- Legacy fallback removal (if ever) must be announced in release notes — silent breakage of
  deployments using `CONEKTA_SECRET_KEY` is not acceptable.

## Fix record — 2026-12-03 (Option A implemented)

- `src/modules/payments/conekta.ts`: new module-level `resolveWebhookSecret()` —
  `CONEKTA_WEBHOOK_SECRET` (trimmed) > `CONEKTA_SECRET_KEY` (trimmed, legacy) >
  `"key_default_dev_secret"`. Both `verifyWebhookSignature` and `parseWebhookEvent`
  parameter defaults now call it; resolution stays at call time (stub-friendly).
  Explicit `secret` params (the `processWebhook` path) still win — unchanged.
- Tests:
  - Unit (`tests/unit/payments.test.ts`, +4): precedence both directions, legacy-only
    fallback, dev-default when neither set, explicit param wins. **Runnable locally
    (no DB needed).**
  - Integration (`tests/integration/conekta-webhook-secret.test.ts`, new, +2):
    production parity through the live route handler with only `CONEKTA_WEBHOOK_SECRET`
    set — signed-with-that-value → 200 `processed`; forged/other secret → 400
    (fail-closed preserved). Self-contained product fixture; no seed dependency.
- Doc alignment (same commit, ADR-030): `.env.example` (canonical name + legacy alias
  documented), `docs/domains/payments.md`, `docs/architecture/INTEGRATIONS.md` (env table),
  and a comment-only clarification in `tests/integration/webhooks.test.ts` (stubs and
  assertions untouched — ISS-120's hermetic stubs cover both names, so those tests need
  no rework: AC-4 by construction, confirmed by CI).
- `ci.yml` needed no change: it already sets `CONEKTA_WEBHOOK_SECRET`, which is now the
  name the code reads.

Local checks: typecheck / lint / unit — see PR body. Integration + route parity runs are
CI's (no Docker in the authoring sandbox).

## Completion Checklist

- [x] Fix implemented (Option A + rationale recorded above)
- [x] Repro confirmed — pre-fix: code inspection + ISS-120 audit (nothing in `src/` read
      the documented variable; adapter fell through to the public dev-default); post-fix:
      the production-parity integration pair (200 / fail-closed 400) green in CI Gate 4,
      run 47082656409
- [x] AC-1..AC-6 evidenced per EVIDENCE-STANDARD
- [x] `VERIFICATION-DEBT.md` / docs touched in the same commit as code
- [x] Status → **Done with evidence** — maintainer follow-up (not blocking): file the
      GitHub issue from this spec so ISS-120 (#24) can flip to Done