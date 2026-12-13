# Plan template — `docs/planning/seo-plans/`

Every plan answers the same questions in the same order, so two plans can be
compared without re-reading both. Deviating from the structure is allowed only
when a section is genuinely inapplicable, and then the section states **"n/a —
because …"** rather than being deleted.

```text
# ISS-<n> — <title>
Status line: severity · release · epic · register row · plan status

## 1. Goal            One sentence. What must be true when this ships.
## 2. Current state   Verified evidence only — file paths, line numbers, or a
                      recorded runtime observation. No "probably".
## 3. Constraints     Inherited rules this must not break (money, authz,
                      i18n, ADR boundaries). Name the ADR.
## 4. Design          The decisions, and the alternative rejected for each.
## 5. Steps           Ordered, each with the file(s) it touches and the
                      command or observation that proves it done.
## 6. Step evaluation How each step maps back to §1 — this is the "evaluate
                      against the goal" pass, not a restatement of the steps.
## 7. Edge cases      The ones that bite: empty, missing, duplicate, expired,
                      concurrent, unauthorised, cross-locale, stale.
## 8. Test plan       Unit / integration / E2E, named test files, AC mapping.
## 9. Rollback        How to back this out without leaving a half-state.
## 10. Acceptance      Numbered AC-nn, testable, each traceable to evidence.
## 11. Review outcome  What the adversarial pass changed and why.
```

## Authoring rules

1. **A plan may only cite paths that exist as of `50ea5f1`.** A cited path that
   does not exist is a defect in the plan, not in the code.
2. **Acceptance criteria are written before implementation and are not redefined
   later** (`docs/agent-workflow/ISSUE-STANDARD.md` §2). If one is wrong, the
   plan says so and says why — silently weakening it is forbidden.
3. **Every edge case in §7 either has a step that handles it or an explicit
   "accepted, because …".** An edge case with neither is a gap.
4. **Sequencing references are absolute, not relative.** Write
   "must land before ISS-233", never "afterwards".
5. **No plan may depend on a capability that does not exist.** Check
   `src/modules/auth/permissions.ts` before writing `can(role, "…")`.
6. **Numeric claims carry their source.** "28 sitemap URLs" is a measurement
   with a date; "many pages" is noise.
