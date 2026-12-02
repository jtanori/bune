# ADR-028: Verification Reporting and Completion Gates
- **Status:** Accepted
- **Context:** Distinguish verified vs unverified code. A passing test build alone is insufficient.
- **Decision:** Explicit four-state reporting (`VERIFIED`, `IMPLEMENTED_UNVERIFIED`, `FAILED`, `BLOCKED`). Automated script `scripts/verify.sh` writes Markdown evidence.
- **Consequences:** Clear audit trail of what is proven to work vs what remains unverified.
