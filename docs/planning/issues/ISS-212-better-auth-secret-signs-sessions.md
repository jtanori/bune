# ISS-212: `BETTER_AUTH_SECRET` actually signs sessions (G-S05)

- **Issue**: ISS-212
- **Status**: Done (2026-12-06) — `BETTER_AUTH_SECRET` HMAC signing wired and proven against PostgreSQL; unit + integration green; E2E Gate 6 green on the production build (see §Evidence); owner confirmed and closed #119 by hand (ADR-033).
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: **P0** — the audit calls this the highest-risk finding: a documented security control that did nothing
- **Subsystem**: `src/modules/auth/session-token.ts` (new), `src/modules/auth/service.ts`, `src/modules/identity/service.ts`, `src/modules/settings/registry.ts`, `scripts/check-settings-audit.ts`, `.env.example`, `.env.production.example`
- **GitHub**: #119 — https://github.com/jtanori/com/issues/119
- **Finding**: `GLOBAL-AUDIT.md` §18.2 **G-S05**; `SETTINGS-MATRIX.md` §3 and §6.6
- **Decision record**: none needed — this wires up a variable the templates already claimed, with no new dependency and no architectural change (see §Alternatives, where the two rejected designs are recorded)
- **Found by**: settings audit (category 13), `scripts/check-settings-audit.ts`

## Problem

`.env.example` line 62 introduces `BETTER_AUTH_SECRET` as *the* session signing
secret, `.env.production.example` tells the operator to "provision manually in
Vercel", and `scripts/deploy/env-manifest.ts` refuses to promote it precisely
because it is treated as a credential. **No application code read it.**

Sessions were opaque random values (`randomBytes(32).toString("hex")`) stored in
`sessions.token` and looked up with an equality match:

```ts
.where(and(eq(sessions.token, token), gt(sessions.expiresAt, new Date()), ...))
```

That works — a 256-bit random token is not guessable — but it means rotating
`BETTER_AUTH_SECRET` had **no effect at all**. An operator who rotated it because
they suspected a session compromise would get a green deploy, no errors, and
every stolen cookie still valid for 30 days. The control was advertised and
absent, which is worse than absent, because it stops people from taking the
action that would have worked (deleting rows from `sessions`).

Axis-1 risk is not "sessions can be forged" — they could not be — it is
"responders believe they have revoked sessions when they have not".

## Scope

### 1. Sign the token; store the sid

`src/modules/auth/session-token.ts` (new, pure, no imports from `db`):

```text
token  = "v1.<sid>.<mac>"
sid    = 32 random bytes, hex            (unchanged: this is what the row holds)
mac    = HMAC-SHA256(BETTER_AUTH_SECRET, "session.v1.<sid>"), base64url
```

The MAC is verified **before** any query, with `timingSafeEqual` over
equal-length buffers. The table still stores the bare `sid`, so:

- the `sessions.token` column, its unique index and `idx_sessions_token` are
  unchanged — **no migration**;
- a database leak alone yields lookup keys, not usable cookies;
- revocation by row deletion still works (this was the reason not to move to
  JWT, see §Alternatives).

### 2. Fail closed in production

`resolveSigningKey()` throws `SessionSigningKeyMissingError` when
`NODE_ENV=production` and the secret is unset or blank. A deployment that forgot
the variable breaks on first login instead of signing with a value printed in
the source tree. Outside production it falls back to a deliberately
implausible `development-session-signing-key`.

### 3. Legacy tokens survive the rollout

Tokens issued before this change are bare 64-hex strings with no MAC. There is
no way to distinguish one from a forgery without the key, so they are accepted
**only** while `SESSION_TOKEN_LEGACY_ACCEPT` is not `"false"`. Default is
accept, because deploying this must not log out every user mid-session.
Operators flip it to `false` after one TTL (30 days). The switch is a
`config-var` in the registry: read on every verification, never rendered.

### 4. The audit stops exempting the variable

`KNOWN_UNREAD` had `BETTER_AUTH_SECRET` with the reason *"presented as the
session secret, unread — highest risk"*. That entry is **deleted**. If the signer
ever stops reading the variable, `settings-no-dead-vars` (a `block` check) fails.
`BETTER_AUTH_URL` stays listed, with a corrected reason: it is canonical-origin
link building with no runtime reader, and removing it from the template needs a
decision about absolute links in email.

## Out of scope

- **No JWT / no Better Auth dependency.** See §Alternatives.
- **No session table migration.** Additive signing needs none.
- No `HttpOnly`/`SameSite`/`Secure` changes — cookie attributes were already
  correct and are not part of this finding.
- `BETTER_AUTH_URL` is not wired to anything here; it remains a documented
  remainder.

## Alternatives considered

| Option | Why rejected |
|---|---|
| Delete the claim from both templates | Cheapest, and was the audit's own suggested alternative. Rejected because it discards a real capability (per-deployment revocation) and because production already provisions the value — removing it would strand a configured secret with no meaning. |
| Install Better Auth and adopt its session model | Would satisfy the variable's name literally, but adds a dependency and an ADR for zero security gain over signing the existing opaque token, and would need a session-table migration. |
| JWT session cookies | Loses immediate revocation: the `sessions` row exists so an admin can invalidate one session, and a JWT would need a denylist to keep that property. More moving parts, same guarantee. |

## Acceptance criteria

- [x] `BETTER_AUTH_SECRET` is read by runtime code, and the signing key is used
      for every issued session token. (`session-token.ts`, `identity/service.ts`)
- [x] A token signed with a different secret is rejected **without a database
      query**. (`getUserForSessionToken` verifies first; test asserts rejection)
- [x] Rotating `BETTER_AUTH_SECRET` invalidates every previously issued token.
      (unit: *rejects a token signed with a different secret*; integration: forged-token case)
- [x] The `sessions` row does not contain the signed token — a database dump
      alone does not yield a usable cookie. (integration: *stores the sid but
      hands the browser a signed token*)
- [x] Production with a missing or blank secret fails closed rather than signing
      with a constant. (unit: `SessionSigningKeyMissingError` cases)
- [x] Session verification and revocation keep working after the change
      (login, resolve, logout by signed token **and** by raw sid).
- [x] The settings audit no longer exempts the variable; deleting the reader
      fails `settings-no-dead-vars`. (`KNOWN_UNREAD`, one entry removed)
- [x] `.env.example` and `.env.production.example` describe what the variable
      does and how to rotate it, instead of implying a control that was absent.
- [x] Gate 6 (Playwright) re-run on the signing change. Chromium 158 was
      provisioned per `docs/guides/SANDBOX-TOOLCHAINS.md` and the suite ran
      against the production build: **47 passed / 1 skipped**
      (`theme-override`, `THEME_PACKS`-conditional). Login and the admin
      journeys pass with the signed-token cookie.

## Test requirements

| Level | File | Proves |
|---|---|---|
| Unit | `tests/unit/session-token.test.ts` (new, 10) | MAC format, tamper rejection, rotation, legacy gate, fail-closed |
| Integration | `tests/integration/session-signing.test.ts` (new, 6) | real Postgres: row holds sid, browser gets signed token, forged token refused, both auth paths resolve, logout by either shape |
| Existing | `tests/e2e/auth.spec.ts` | login/logout unchanged at the browser level |

## Verification instructions

```bash
# Prerequisites (docs/guides/SANDBOX-TOOLCHAINS.md): embedded PG on :5433,
# migrations applied, db:seed run.
npm run db:migrate
ALLOW_DEMO_SEED=true npm run db:seed

DATABASE_URL="postgres://commerce@127.0.0.1:5433/commerce" NODE_ENV=test \
  npx vitest run tests/unit/session-token.test.ts tests/integration/session-signing.test.ts

npm run typecheck && npm run lint && npm run audit:settings
```

## Documentation updates required

- `.env.example`, `.env.production.example` — **done**
- `docs/operations/SETTINGS-MATRIX.md` §3 and §6.6 — **done**
- `docs/operations/DEPLOYMENT.md` — rotation note — **done**
- `README.md` auth section — **done**
- `docs/planning/ISSUES.md` row — **done**

## Completion checklist

- [x] Implementation
- [x] Unit + integration tests
- [x] Docs updated in the same change
- [x] Settings audit clean with exemptions removed
- [x] Gate 6 evidence attached (see §Evidence)
- [ ] Owner sign-off for closure (ADR-033: `Verification` never auto-closes)

## Evidence

`reports/ISS-212-LOCAL-EVIDENCE.md`

| Gate | Result |
|---|---|
| `npm run typecheck` | pass |
| `npm run lint` | pass, 0 warnings |
| `npx vitest run tests/unit` | 898 passed / 74 files |
| `tests/integration/session-signing.test.ts` on PG19 | 6/6 |
| `npm run audit:settings` | pass; `KNOWN_UNREAD` 10 → 7 |
| Gate 6 (Playwright, production build, Chromium 158) | **47 passed / 1 skipped** |
