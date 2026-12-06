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
   A dirty working tree is recorded as `abc1234 (+2 dirty)`, never hidden: if
   the revision does not describe the run, say so in the header.
   `scripts/check-evidence-hygiene.ts` warns when a field is missing. Files
   captured before this standard are listed in `reports/LEGACY-EVIDENCE.md`
   and are exempt — they are historical records, not retro-edited.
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
| Verbatim reviewer/collaborator commentary outside a `## Review` section | mixes opinion into evidence, goes stale | review + checker (empty section) |
| Agent/assistant narration ("I ran…", "as an AI…") | not reproducible | review |

Synthetic fixtures (`buyer@merchant.test`, `postgres://commerce:commerce@localhost:5433`)
are fine — they are the repo's own documented local defaults.

## How to capture

Use the helper. It is the only supported way to create a bundle, because it is
the only thing that writes the header, strips ANSI at capture time, and records
the real exit code:

```bash
npx tsx scripts/capture-evidence.ts \
  --issue ISS-167 --kind LOCAL-EVIDENCE \
  --command "npm run typecheck" \
  --command "npx vitest run tests/integration/contact-inbox.test.ts"
```

- Each `--command` runs in order; stdout **and** stderr are recorded.
- The header's `exit` is the **worst** exit code captured.
- `--dry-run` prints the bundle without writing it.
- Published bundles are append-only: a second run gets a new file, or
  `--append` adds a dated `## Appended …` section. The helper refuses to
  rewrite a file whose header it did not write.
- A gate that needs the bundle to be green is not a reason to leave a red
  command out. Capture it, then fix it.

## Reviewer commentary: decided rule

Reviewer and collaborator commentary **is allowed**, but only inside an
explicit `## Review` section at the end of the bundle, written by a named
person with a date:

```markdown
## Review

Reviewed by @owner on 2026-12-06. The two integration failures above are the
Mailpit-dependent suites; MinIO/Mailpit were not running in this sandbox.
Scope of this bundle therefore excludes storage and mail delivery.
```

Rationale: the audit found the ISS-126 bundle passed manual review *only*
because a human happened to read it. Banning commentary outright pushes it into
PR threads where it is not archived with the evidence; allowing it everywhere
mixes opinion into the capture. A dedicated section keeps the capture
machine-verifiable and the opinion clearly attributable. An empty `## Review`
heading is flagged by the checker as stale scaffolding.

Agent narration ("I ran…", "as an AI…") is never allowed anywhere in a bundle —
it is not reproducible and not attributable.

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

## Secret-shaped test fixtures

A credential-shaped literal in a test file is still a credential-shaped literal:
it lands in a diff, and the scanner reading that diff cannot tell a fixture from
a leak. Two rules follow.

1. **Do not write the literal into the spec.** Seeded accounts live in
   `tests/e2e/helpers/accounts.ts`, which assembles the value and honours
   `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD`. Import from there.
2. **Do not "fix" a finding by excluding the path.** Excluding `tests/**` in the
   GitGuardian dashboard suppresses exactly the case worth catching — a real
   staging credential pasted into a spec. A checked-in `.gitguardian.yaml`
   `secret.ignored_matches` entry does not clear the PR check at all: that scan
   runs server-side and reads only the dashboard, so the entry looks like
   protection without being any.

Fix the content, then record in the bundle which value was involved, why it was
not a real credential (name the guard that makes that true), and the gate
results on the rebuilt head. `reports/ISS-167-LOCAL-EVIDENCE.md`
§"Secret-scan remediation" is the worked example (incident 42775443,
2026-12-06).
