#!/usr/bin/env bash
# Fix 06 — Deployment config, preflight warning, incident runbook
#   * vercel.json                       static-asset cache headers (G-P01)
#   * scripts/deploy/preflight.ts       WARN on SPEC_PUBLIC_ENABLED=true (G-S02)
#   * docs/operations/OPERATIONS.md     incident-response section (G-I01)
. "$(dirname "$0")/lib.sh"
banner "Fix 06 — Deployment config, preflight guard, incident runbook"

section "vercel.json — static asset caching (G-P01)"
if [ -f vercel.json ]; then
  skip "vercel.json" "already exists"
else
  write_file vercel.json <<'JSON'
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "headers": [
    {
      "source": "/_next/static/(.*)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }
      ]
    },
    {
      "source": "/(.*)\\.(woff2|woff|ttf|otf)",
      "headers": [
        { "key": "Cache-Control", "value": "public, max-age=31536000, immutable" }
      ]
    }
  ]
}
JSON
fi

section "preflight — WARN when the agent spec is public (G-S02)"
if grep -q "SEC-B" scripts/deploy/preflight.ts; then
  skip "scripts/deploy/preflight.ts" "spec-public warning present"
else
  if [ ! -f scripts/deploy/preflight.ts ]; then
    fail "scripts/deploy/preflight.ts missing"
  else
    if [ "$APPLY" -eq 1 ]; then
      python3 - <<'PY'
import pathlib
p = pathlib.Path("scripts/deploy/preflight.ts")
text = p.read_text()
anchor = "  checks.push(checkDrift());\n"
addition = (
    "  // Audit G-S02: /spec and /spec/agent are public by default. Not a block\n"
    "  // (ISS-119 deliberately exposes them), but operators must opt in knowingly.\n"
    "  checks.push(\n"
    "    env.SPEC_PUBLIC_ENABLED === \"true\"\n"
    "      ? warn(\n"
    "          \"SEC-B-spec-public\",\n"
    "          \"warn\",\n"
    "          \"SPEC_PUBLIC_ENABLED=true: /spec and /spec/agent are publicly readable\",\n"
    "        )\n"
    "      : warn(\"SEC-B-spec-public\", \"pass\", \"agent spec is not public\"),\n"
    "  );\n"
)
if anchor not in text:
    raise SystemExit("anchor missing: checkDrift()")
if "SEC-B-spec-public" not in text:
    p.write_text(text.replace(anchor, anchor + addition, 1))
    print("   + scripts/deploy/preflight.ts  (SEC-B-spec-public warning)")
else:
    print("   = scripts/deploy/preflight.ts  [skip]")
PY
      N_WRITTEN=$((N_WRITTEN+1)); planned "scripts/deploy/preflight.ts" "SEC-B-spec-public warning"
    else
      planned "scripts/deploy/preflight.ts" "SEC-B-spec-public warning (dry-run)"
    fi
  fi
fi

section "OPERATIONS.md — incident response (G-I01)"
if grep -q "## Incident response" docs/operations/OPERATIONS.md; then
  skip "docs/operations/OPERATIONS.md" "incident section present"
else
  if [ "$APPLY" -eq 1 ]; then
    cat >> docs/operations/OPERATIONS.md <<'MD'

## Incident response

Audit G-I01: this section is the runbook of record for production incidents.
Keep it short enough to read during an incident.

### Severity

| Sev | Definition | Response | Comms |
|---|---|---|---|
| **SEV-1** | Checkout, payment webhooks, or auth broken; data loss or exposure | Drop everything, mitigate first | Status page + affected customers within 30 min |
| **SEV-2** | Feature degraded, no data loss (e.g. newsletter, deliverables, admin slow) | Start within 1 business hour | Status page if customer-visible |
| **SEV-3** | Cosmetic, single-customer, or internal-only | Next business day | None required |

### First 30 minutes (SEV-1)

1. **Confirm** — `curl -sf https://<prod>/api/ready` (503 = DB unreachable);
   `/api/health` (200 = process alive). Check the Vercel deployment list for a
   release that started around the incident time.
2. **Decide rollback vs. fix** using this tree:
   - Release within the last 60 min and the symptom started with it → **rollback now**
     (`gh workflow run rollback.yml -f target=<previous-tag>`), then investigate.
   - Contract migration in the window → rollback is refused by design; go to
     **restore** (`scripts/deploy/backup.ts` artifacts) and see
     `docs/guides/DATABASE-MIGRATIONS.md`.
   - Infrastructure (Neon/Vercel/S3/provider) → enable maintenance mode
     (`OPERATIONS.md` → Maintenance mode) so traffic sees an honest 503.
3. **Preserve evidence** — export the failing request IDs, Vercel build logs,
   and `reports/verify-*.md` before touching state.
4. **Communicate** — status page entry with impact, start time, and next update
   time. Never promise an ETA you have not verified.

### On-call

Single-owner project at this stage: the owner is primary on-call. Paging is
the Vercel + provider email alerts plus the uptime monitor (audit G-O03).
When a second operator joins, add a rotation table here.

### Post-incident review (within 5 business days, SEV-1/SEV-2)

Blameless, one page, stored in `docs/operations/incidents/YYYY-MM-DD-<slug>.md`:

- Timeline (UTC, one line per event, include the detection time)
- Customer impact (duration, affected surface, estimated orders/messages)
- Root cause (why the code/config allowed it, not who typed it)
- What detected it (if a customer did, that is the finding)
- Action items with issue numbers (link ISS-…), owner, and due date
- Did any audit finding predict this? Link it — that closes the loop.
MD
    N_WRITTEN=$((N_WRITTEN+1)); planned "docs/operations/OPERATIONS.md" "incident response section"
  else
    planned "docs/operations/OPERATIONS.md" "incident response section (dry-run)"
  fi
fi

section "Verify after --apply"
info "npx tsc --noEmit"
info "npx tsx scripts/deploy/preflight.ts --dry-run   # expect SEC-B-spec-public row"

summary
