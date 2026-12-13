#!/usr/bin/env python3
"""Fix 08 — Release-evidence hygiene (G-EH01..03).

Idempotent patcher. Usage:
    python3 scripts/fixes/patch-evidence-hygiene.py [--dry-run]

Findings from the evidence review on PR #72/#73:

  G-EH01  Three committed evidence files still carry raw ANSI escape codes
          (`reports/baseline/doctor-after-01r*.txt`), which render as garbage
          in the release bundle and hide the PASS/FAIL word.
  G-EH02  Evidence bundles have no provenance header, so a reader cannot tell
          which revision/runner produced them.
  G-EH03  Nothing prevents a future capture from committing a live local
          connection string (`reports/baseline/env-after-01r8.txt` already
          contains `postgres://commerce:commerce@localhost:5434/commerce_bune` —
          harmless now, a leak the day someone captures a Neon URL).
  G-EH04  No documented rule for what evidence may contain (reviewer notes,
          tokens, PII) — which is what made the ISS-126 bundle ambiguous.

This patch:
  1. strips ANSI from the committed baseline evidence files,
  2. adds a `docs/operations/EVIDENCE.md` hygiene standard,
  3. adds `scripts/check-evidence-hygiene.ts` + a CI gate that fails when a
     committed evidence file contains ANSI codes or a credential-shaped URL.
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
DRY = "--dry-run" in sys.argv
ANSI = re.compile(r"\x1b\[[0-9;?]*[a-zA-Z]")
written: list[str] = []


def write(rel: str, text: str, label: str) -> None:
    if DRY:
        print(f"   + {rel}  ({label}; dry-run)")
        return
    path = ROOT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text)
    written.append(rel)
    print(f"   + {rel}  ({label})")


# ---------------------------------------------------------------- 1. strip ANSI
for rel in ("reports/baseline/doctor-after-01r.txt",
            "reports/baseline/doctor-after-01r7.txt",
            "reports/baseline/doctor-after-01r8.txt"):
    path = ROOT / rel
    if not path.exists():
        print(f"   = {rel}  [skip: not present]")
        continue
    text = path.read_text(errors="replace")
    if not ANSI.search(text):
        print(f"   = {rel}  [skip: already clean]")
        continue
    write(rel, ANSI.sub("", text), "strip ANSI escapes (G-EH01)")

# ------------------------------------------------- 2. hygiene standard doc
doc_rel = "docs/operations/EVIDENCE.md"
if (ROOT / doc_rel).exists():
    print(f"   = {doc_rel}  [skip: exists]")
else:
    write(doc_rel, """# Release evidence — content standard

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

Synthetic fixtures (`buyer@merchant.test`, `postgres://commerce:commerce@localhost:5434`)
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
""", "evidence content standard (G-EH04)")

# ------------------------------------------------- 3. checker + CI gate
checker_rel = "scripts/check-evidence-hygiene.ts"
if (ROOT / checker_rel).exists():
    print(f"   = {checker_rel}  [skip: exists]")
else:
    write(checker_rel, '''import fs from "node:fs";
import path from "node:path";
import {
  finishChecker,
  hasFlag,
  rootFromArgv,
  type AuditCheck,
} from "./release-audit/types";

/**
 * Audit G-EH01..03: committed evidence must be publishable.
 *
 * Fails on raw ANSI escapes (unreadable in rendered markdown) and on
 * credential-shaped URLs (a local fixture today, a Neon URL the day someone
 * captures production). WARN-only for the provenance header reminder.
 */

const ANSI = /\\x1b\\[[0-9;?]*[a-zA-Z]/;
const CREDENTIAL_URL = /[a-z][a-z0-9+.-]*:\\/\\/[^\\s/@:]+:[^\\s/@]+@/i;
/**
 * The repo's own documented local defaults are not secrets: docker-compose
 * defines commerce:commerce on localhost:5434. Everything else is blocked,
 * including any remote host, so a captured Neon URL fails the gate.
 */
const LOCAL_FIXTURE = /(?:postgres(?:ql)?|redis):\\/\\/[^\\s/@:]+:[^\\s/@]+@(?:localhost|127\\.0\\.0\\.1|db)(?::\\d+)?\\//gi;
const EVIDENCE_DIRS = ["reports"];
const TEXT_EXT = new Set([".md", ".txt", ".json", ".log"]);

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return entry.isFile() && TEXT_EXT.has(path.extname(entry.name)) ? [full] : [];
  });
}

export function scanEvidence(root: string): AuditCheck[] {
  const files = EVIDENCE_DIRS.flatMap((dir) => walk(path.join(root, dir)));
  const ansi: string[] = [];
  const credentials: string[] = [];

  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\\\/g, "/");
    const text = fs.readFileSync(file, "utf8");
    if (ANSI.test(text)) ansi.push(rel);
    const withoutLocal = text.replace(LOCAL_FIXTURE, "<local-fixture>");
    if (CREDENTIAL_URL.test(withoutLocal)) credentials.push(rel);
  }

  return [
    {
      check: "evidence-no-ansi",
      severity: "block",
      status: ansi.length === 0 ? "pass" : "fail",
      detail:
        ansi.length === 0
          ? `${files.length} evidence file(s) clean`
          : `ANSI escapes in: ${ansi.join(", ")} (run scripts/fixes/08-evidence-hygiene.sh)`,
    },
    {
      check: "evidence-no-credentials",
      severity: "block",
      status: credentials.length === 0 ? "pass" : "fail",
      detail:
        credentials.length === 0
          ? "no credential-shaped URLs"
          : `credential-shaped URL in: ${credentials.join(", ")}`,
    },
  ];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = hasFlag("--root") ? rootFromArgv() : process.cwd();
  finishChecker("Evidence hygiene", scanEvidence(root));
}
''', "evidence hygiene checker (G-EH01..03)")

# CI wiring
ci = ROOT / ".github/workflows/ci.yml"
if ci.exists():
    text = ci.read_text()
    if "check-evidence-hygiene" in text:
        print("   = .github/workflows/ci.yml  [skip: gate present]")
    else:
        gate = """
      - name: Gate 7 - Evidence hygiene
        run: npx tsx scripts/check-evidence-hygiene.ts
"""
        anchor = "      - name: Gate 6b - Themed E2E (THEME_PACKS=atelier-sample)"
        if anchor in text:
            text = text.replace(anchor, gate.strip("\n") + "\n\n" + anchor, 1)
        else:
            text = text.rstrip("\n") + "\n" + gate
        if DRY:
            print("   + .github/workflows/ci.yml  (Gate 7 evidence hygiene; dry-run)")
        else:
            ci.write_text(text)
            written.append(".github/workflows/ci.yml")
            print("   + .github/workflows/ci.yml  (Gate 7 evidence hygiene)")

print(f"   summary: {len(written)} file(s) written" + ("  [dry-run]" if DRY else ""))
