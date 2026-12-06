# AUDIT-PROCEDURE — how to run these audits again

**Purpose:** make the five audits in this directory (`DASHBOARD-AUDIT.md`,
`ACCOUNT-AUDIT.md`, `STOREFRONT-AUDIT.md`, `GLOBAL-AUDIT.md`,
`DESIGN-SYSTEM-AUDIT.md`) reproducible instead of one-off documents. Anyone —
human or agent — should be able to re-run a category, get comparable findings,
and know when to stop.

**Scope rule of thumb:** an audit verifies *claims the system makes about
itself*. Specs, invariants, README promises, UI copy, and the product
contract are the truth source; the audit measures the distance between
that and the code. Anything not claimed is out of scope (see §6).

---

## 0. Before you start

1. **Pin the revision.** Record `git rev-parse --short HEAD` and the branch
   in the report header. An audit without a revision is a rumour.
2. **Read the contract layer first** (one pass, no code reading yet):
   `docs/product/PRODUCT-CONTRACT.md`, `AGENTS.md`, the relevant
   `docs/specs/*.md`, `docs/planning/ISSUES.md`, `docs/adr/*` for the area.
   Note every *invariant* (e.g. "webhook-only `paid`", "server-authoritative
   pricing", "integer minor units"). Those become audit assertions.
3. **Load the prior audits.** If a finding already exists, it is canonical:
   reference it by ID, do not re-file it. Only re-file with new evidence, and
   then update the original (see §5).
4. **Install dependencies** (`npm ci`) before any `grep`-based claim that
   depends on types; `node_modules` absence silently changes what compiles.

---

## 1. Surface audits (dashboard, account, storefront)

Use this when the deliverable is "how good is this set of pages/flows".

### 1.1 Inventory (10 min)

```bash
# every route in the surface, with line counts
find "src/app/[locale]/admin" -name "page.tsx" -o -name "layout.tsx" | xargs wc -l | sort -n
# every server action and its size
wc -l src/app/actions/*.ts
# every component the surface renders
ls src/components/<area>
```

Record the inventory in the report. A page you did not list is a page you
did not audit — say so explicitly in "Coverage gaps".

### 1.2 Read in a fixed order (the important part)

Read **page → action → service → schema → test** for each route, in that
order. The order matters because each layer's bugs look different:

| Layer | What you are looking for |
|---|---|
| Page (RSC) | Auth check present? Error/empty/loading states? N+1 in the query block? Hardcoded strings? `select *`? |
| Action | Capability check (`can(role, …)`)? Input validated with a Zod schema? Confirmation for destructive ops? Audit row written? |
| Service | Invariants (snapshot immutability, stock reservation, state machine)? Transaction boundaries? Silent `catch`? |
| Schema | Nullability vs. code assumptions, FKs/`onDelete`, indexes for the query you just read, check constraints |
| Test | Does a test prove the invariant, or just the happy path? |

### 1.3 Per-page checklist (paste into notes, one block per page)

```text
Route:            /[locale]/…
Capability gate:  none | layout-only | per-page can(...) | per-action can(...)
Data scope:       global | user-scoped | collaborator-scoped  (prove with the WHERE)
States:           empty ✓/✗  loading ✓/✗  error ✓/✗  unauthorized ✓/✗
Destructive ops:  confirm? ✓/✗   audit row? ✓/✗   undo? ✓/✗
Lists:            pagination ✓/✗  search ✓/✗  export ✓/✗  sort ✓/✗
i18n:             hardcoded strings (count + examples)
A11y:             labels, focus order, contrast, semantic landmarks
Perf:             N+1? (count the queries), unbounded SELECT, missing index
Incoherences:     field names, status vocabularies, money units, dates/TZ
```

### 1.4 Cross-cutting sweeps (run once per surface, not per page)

```bash
grep -rn "select()\.from" src/app | head          # SELECT * (PII leak / overfetch)
grep -rn "catch {}\|catch(() => {})" src          # swallowed errors
grep -rn "confirm(" src/app                       # destructive without confirm
grep -rn "console\." src                          # unlogged/unstructured errors
grep -rn "formatMoney\|InCents" src/app           # money unit mistakes (floats!)
grep -rniE "new Date\(\)|toISOString|UTC" src/app # TZ handling
grep -rn "TODO\|FIXME\|HACK" src                  # known debt
```

### 1.5 Severity rubric (keep it identical across audits)

| Sev | Test | Examples |
|---|---|---|
| **C** (critical) | Data loss, wrong money, wrong access, or a core flow that cannot complete | inventory adjust throws; orders never linked to the buyer; guest can read any order |
| **H** (high) | Security/trust hole with a narrower blast radius, or a headline promise broken | MFA secret rendered in plaintext; free-shipping promise never honoured |
| **M** (medium) | Correctness or operability gap that a user will hit | no pagination on a growing list; errors never rendered |
| **L** (low) | Polish, inconsistency, missing nicety | hardcoded string; missing empty state |

Rule: **if you cannot name the user-visible consequence, it is not C or H.**

### 1.6 Where to stop (the reach question)

Audit to the point of **decision-readiness, not completeness**. Stop a
finding when you can (a) name the consequence, (b) name the fix, (c) estimate
the effort. Deeper investigation belongs in the fix's spec, not the audit.

Explicitly **do not**:

- Re-audit generated code, vendored dependencies, or `src/themes` runtime
  (audit the *theme contract* instead).
- File style nits that lint/Prettier already enforce.
- File "missing feature" as a defect when the spec calls it out of scope —
  record it under "Planned/out of scope" instead.
- Duplicate a finding that exists in another audit doc (see §5).
- Test production. Audits are static + local-fixture only.

### 1.7 Design-system audit (tokens, components, surfaces)

Use this when the deliverable is "does the shipped UI honour the theming/component contract the
product promises". This audit measures the **contract**, not behaviour: authz, data, money, and
flow findings stay with the three surface audits and the global audit.

**Truth source:** `docs/specs/DESIGN-SYSTEM_SPEC.md` (normative) + `README.md`'s theming claims.
**Prior findings:** `docs/planning/DESIGN-SYSTEM-AUDIT.md`; stable IDs are `DS-*`.
If a behavioural finding already exists elsewhere, cross-reference it; do not re-file it (§5).

**Inventory**

```bash
find src/components -name '*.tsx' | wc -l
find "src/app/[locale]" -name 'page.tsx' | wc -l
find "src/app/[locale]/admin" -name '*.tsx' | wc -l
wc -l "src/app/[locale]/admin/layout.tsx"
```

**Measure — each row is mechanical; paste command + summary + file:line**

| # | Check | Evidence | Pass looks like |
|---|---|---|---|
| 1 | Token vocabularies agree | variables in `tailwind.config.ts`, `src/app/globals.css`, `src/themes/presets.ts`, and `var(--…)` in TSX | one vocabulary; no component uses an undefined token |
| 2 | Token adoption | palette-class count/files; `grep -rn "var(--" src --include='*.tsx'`; hardcoded `<html>` classes | zero palette classes in components; tokens drive the shell |
| 3 | Modes are real | `data-theme`/`data-mode`/`data-density` applied; `dark:` count; inline `<style>`; `setThemeId` consumers | server attributes; no inline style; switcher has consumers |
| 4 | Component layer | raw `button`/`input`/`select`/`textarea`/`table`/`dialog`; duplicated class strings; page-local components; files >250 lines | shared atoms; no duplicated control markup |
| 5 | Surfaces and slots | declared screen contracts vs implementations vs page-local fallbacks; declared slot names vs `<StoreSlot>` usages | every contract has a real default; every slot has a usage or `reserved` |
| 6 | Token families | shadows, radii, type sizes, arbitrary values, inline styles, containers; dead config | semantic tokens for every repeated value; no dead config |
| 7 | Governance | token/contrast/palette tests; lint rules; manifest; `verify` wiring | gates exist and fail on drift |

**Severity:** identical to §1.5. In this audit specifically, "H" means the headline theming promise
is broken or shipped UI is broken/ inaccessible; "M" means a per-page correctness/operability gap;
"L" means drift/docs/config boundary.

**Stop rule:** identical to §1.6. Stop when you can name the consequence, the fix, and the effort.
Do not screenshot-diff, do not measure production contrast, do not audit vendored code or the
`src/themes` runtime internals (audit the contract instead).

**Deliverable:** §4 format plus (a) a definitions table for token/component/surface, (b) a
per-surface coverage table, (c) a token inventory (exists vs. missing). End with Strengths.

---

## 2. Global audit (12 categories)

Same discipline, different unit: the category is the surface. For each of the
12 categories, the question is always "**would this fail in production, and
would we know?**"

### 2.1 Category → evidence table

Each row is a *mechanical* check with a pass/fail signal. Paste the command,
paste the output summary, cite the file+line.

| # | Category | Command / evidence | Pass looks like |
|---|---|---|---|
| 1 | Auth & Authz | `grep -rn "can(\|assertCan" src/app`; `grep -rn enableRowLevelSecurity drizzle/` | every page+action gated; RLS or a documented reason not to have it |
| 2 | Secrets | `git log -p -- .env` empty; `grep -rniE "sk_live\|AKIA\|BEGIN.*PRIVATE KEY" src scripts`; `.env*` ignored | zero hits; only `.env.example` tracked |
| 3 | Observability | `grep -rn "x-request-id\|requestId" src`; logger module exists; error tracker SDK in `package.json`; something polls `/api/ready` | correlation IDs in logs; alerts configured |
| 4 | Resilience | `grep -rn "catch {}\|catch(() => {})" src`; retry/backoff in job runner; `connect_timeout` in db client; `error.tsx` exists | no silent catches; timeouts + retries finite |
| 5 | LLM cost | `grep -rn "max_tokens\|budget\|rateLimit" src/modules/ai*`; usage recorded per call | per-user/per-order cap + alert + hard stop |
| 6 | Tests & CI | `ls .github/workflows`; gates block deploy?; `npm audit` in CI?; coverage thresholds? | deploy cannot proceed on red; audit gate present |
| 7 | DB integrity | `ls drizzle/*.sql`; `grep -rn "phase" drizzle/*.sql`; restore script exists? drill recorded? | versioned, phased, restorable, *restored* |
| 8 | Security posture | `npm audit --omit=dev`; CSP in `next.config.ts`; Zod at each boundary; prompt-injection delimiters | no high CVEs; CSP without `unsafe-*` |
| 9 | Performance | N+1 grep; `grep -rn "LIMIT\|limit(" src/app`; `revalidate`/`dynamic`; `next/image` | bounded queries; caching strategy |
| 10 | Privacy/GDPR | export/deletion/retention grep; consent records; DPA list | rights implemented, not just linked |
| 11 | Deploy/rollback | workflows exist; rollback drilled; gradual rollout? | rollback practiced, evidence attached |
| 12 | Incident readiness | runbook? status page? on-call? post-incident template? | all four exist and were used once |

### 2.2 The "claimed vs. built" test

For every ADR marked *accepted*, grep for the artifact it promised
(`x-request-id`, a logger module, RLS policy, a restore script). An accepted
ADR with no implementation is a **finding**, not documentation. This is how
G-O01 (ADR-022 unused) was found — it is the highest-yield check in the
whole procedure.

### 2.3 Stop rule for the global audit

Stop when each category has **one verdict (🟢/🟡/🔴), one sentence of why, at
least one piece of evidence, and every 🔴 has a named fix and an issue spec.**
Do not attempt to enumerate every instance of a pattern; count them
(`"13/19 pages lack pagination"`) and cite three examples.

---

## 3. Post-merge verification (run after every merge to `main`)

This is the cheap re-run, not a new audit.

```bash
git fetch origin && git log --oneline HEAD..origin/main        # what moved
git diff --stat d9432ab origin/main -- src/ drizzle/ .github/ scripts/   # source delta only
# then re-run the §2.1 table's greps and diff the results against the audit
```

Write a dated addendum section in the audit that owns the finding:

- **Addressed** → cite the commit/PR that fixed it.
- **Advanced/partial** → say exactly which half is missing.
- **Unchanged** → one line listing every finding you re-verified (proves the
  re-verification actually happened).
- **New** → new ID in the owning audit, cross-referenced from `GLOBAL-AUDIT.md`.

---

## 4. Deliverable format (all five audits follow this)

```text
1. Header: revision, date, scope, method (static/local), status
2. Executive summary: counts by severity + the one-paragraph verdict
3. Findings: ID · title (severity) · evidence (file:line) · consequence · fix (S/M/L)
4. Per-surface evaluation: the §1.3 blocks
5. Planned/out-of-scope evaluation: what the spec defers, and whether the deferral is honest
6. Roadmap: Sprint 0 (correctness/security) → 1 (usability) → 2 (features)
7. Suggested issue specs (IDs, scope, acceptance)
8. Evidence index: the exact commands used
9. Strengths: what NOT to break (every audit ends with this — it prevents
   "fix everything" rewrites and keeps the good patterns visible)
```

**Every finding must carry a mechanical fix where one exists.** If the fix
needs design, say so and write the plan (that is what `ISS-15x`/`16x` are).

---

## 5. Conflict and supersession rules

1. First audit to file an ID owns it. Later audits **reference** it.
2. New evidence → update the owning document, add a dated `> Addendum`, and
   mention it in the new finding (link both ways).
3. Never let two documents define the same finding with different severities.
   If they disagree, the owning doc wins and the other gets a pointer.
4. When a merge resolves a finding, **do not delete it** — mark it addressed
   with the commit. The history is the evidence that the audit worked.

---

## 6. What is out of scope for every audit

- Production data, real customer PII, live provider dashboards.
- Legal sufficiency of policies (the audit checks that the *mechanism*
  exists and is honest; counsel checks the words).
- Merchant copy/creative quality.
- Performance benchmarking against real traffic (static analysis only, unless
  a specific query is under suspicion — then `EXPLAIN` on a local fixture).
- Dependency licence review.
- Anything requiring credentials you do not have: record it as
  **"unverified — access required"** and name what would verify it. Never
  claim a check passed because you could not run it.

---

## 7. Cadence and ownership

| Audit | Re-run when | Owner |
|---|---|---|
| Surface (dashboard/account/storefront) | after any merge touching that surface, and before a release | whoever changed the surface |
| Global (12 categories) | before each production release, and quarterly | owner |
| Design system (§1.7) | after any merge touching `src/components`, `src/app`, `src/themes`, `tailwind.config.ts`, or `globals.css`; and before a release | whoever changed the UI |
| Post-merge delta (§3) | every merge to `main` | PR author |

Keep a one-line log at the bottom of each audit: `date · revision · verdict`.

---

## 8. Ready-to-run checklist

```bash
# 0. pin
REV=$(git rev-parse --short HEAD); echo "audit @ $REV"

# 1. contract layer
sed -n '1,80p' docs/product/PRODUCT-CONTRACT.md

# 2. inventory
find "src/app/[locale]" -name page.tsx | xargs wc -l | sort -n | tail -30

# 3. cross-cutting sweeps (§1.4 block)
# 4. per-page checklist (§1.3), page→action→service→schema→test
# 5. global category table (§2.1) if this is a global audit
# 6. if this touches UI: design-system sweep (§1.7), incl. token adoption + palette count
# 7. write the deliverable in the §4 format, ending with Strengths
# 8. file specs for every C/H; list mechanical fixes for a quick-fix session
```
