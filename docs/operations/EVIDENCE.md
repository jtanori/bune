# Release evidence — content standard

Audit finding **G-EH04**: evidence bundles are quoted in release notes and
read by people who were not present when the command ran. These rules make a
bundle trustworthy and safe to publish.

## What evidence must contain

1. **Provenance header** on every captured file:
   ```text
   # command: <exact command>
   # revision: <git rev-parse --short HEAD>
   # runner:   local | CI run <id> | sandbox
   # date:     <ISO-8601 UTC>
   # exit:     <code>
   ```
2. **The real output**, including failures, skips, and infrastructure
   failures. A bundle with only green runs is not evidence, it is marketing.
3. **The command's own exit code**, captured explicitly. A pasted log without
   the exit code cannot distinguish "passed" from "the shell moved on".

## What evidence must never contain

| Forbidden | Why | Detection |
|---|---|---|
| Raw ANSI escape codes | corrupts rendered markdown/HTML | `scripts/check-evidence-hygiene.ts` |
| Credential-shaped URLs (`scheme://user:pass@host`) | a local fixture today is a Neon URL tomorrow | same checker |
| API keys/tokens/bearer strings | permanent in git history | gitleaks (fix 01) |
| Session cookies, TOTP secrets, password hashes | auth material | gitleaks + review |
| Customer PII beyond synthetic fixtures | LFPDPPP exposure | review |
| Verbatim reviewer/collaborator commentary | mixes opinion into evidence, goes stale | review |
| Agent/assistant narration ("I ran…", "as an AI…") | not reproducible | review |

Synthetic fixtures (`buyer@merchant.test`, `postgres://commerce:commerce@localhost:5433`)
are fine — they are the repo's own documented local defaults.

## Naming

`reports/<ISSUE>-<KIND>.{md,json}` where KIND ∈
`VERIFICATION | LOCAL-EVIDENCE | CI-EVIDENCE | REVIEW`. Files are append-only
historical records: never edit a published bundle to make it look greener —
attach a new bundle and say what changed.

## Redaction

Redact by **omitting**, not by masking (`***`). A masked secret still tells an
attacker it exists and its length. If a value is needed to prove the check
ran, print the check name and the boolean result.

## Review step

Before attaching a bundle to a release or PR:

```bash
npx tsx scripts/check-evidence-hygiene.ts      # automated
grep -rniE "reviewer|owner said|TODO" reports/  # manual, provenance
```
