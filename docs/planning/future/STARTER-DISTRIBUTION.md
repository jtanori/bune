# Starter Distribution: Future Options (`STARTER-DISTRIBUTION.md`)

- **Status:** Future exploration — no implementation committed.
- **Related:** [`STARTER-UPGRADES.md`](../../guides/STARTER-UPGRADES.md),
  [`INTEGRATION_GUIDE.md`](../../guides/INTEGRATION_GUIDE.md),
  [`ADR-029`](../../adr/ADR-029-database-migration-workflow.md).
- **Scope:** long-term ways to distribute starter improvements without asking every copy to merge a
  source tree. This document intentionally does **not** create a new epic or issue; the v1 plan is
  fork + tag merge.

## Context

V1 supports a downstream copy by adding the starter as an `upstream` remote and merging `v*` tags.
That is cheap, works with the existing repository layout, and keeps the customization surfaces
(`store.config.ts`, themes, screen packs, messages, DB-backed content) intact. It does **not** solve
core conflicts or the single `drizzle/` journal; those are documented limitations with explicit
workarounds.

The question for a future release is whether to change the distribution model so upgrades become
mostly conflict-free. Four options are on the table.

## Evaluation criteria

| Criterion         | Why it matters                                                     |
| ----------------- | ------------------------------------------------------------------ |
| Upgrade effort    | Time an operator spends per release, including conflict resolution |
| Conflict-free     | Whether core ownership is enforced by the distribution mechanism   |
| Migration story   | How downstream schema changes coexist with upstream migrations     |
| Customization fit | Whether the existing theme/screen/config seams still work          |
| Operational cost  | Build, publish, versioning, and support burden on maintainers      |
| Time to deliver   | Distance from today's repository to a usable v1                    |

## Option 1 — Fork + merge (current v1)

**How it works:** each copy is a normal repository; the starter is an `upstream` remote; upgrades
merge a tagged release.

- **Upgrade effort:** low to medium. A clean copy is quick; a copy with core patches is a manual
  conflict each time.
- **Conflict-free:** no. Core edits collide with upstream changes.
- **Migration story:** one shared `drizzle/` journal; downstream DDL is the hardest conflict.
- **Customization fit:** excellent — all supported seams remain source-level.
- **Operational cost:** lowest. No publishing pipeline, no package boundaries, no registry.
- **Time to deliver:** already shipped.

**Verdict:** keep for v1. It is honest about the trade-off and is enough for a small number of
copies that customize only at the seams.

## Option 2 — Git subtree

**How it works:** vendor the starter under a prefix (for example `vendor/commerce-starter/`) and use
`git subtree pull --prefix ... upstream <tag>`; downstream changes live outside the vendored prefix
or are pushed back with `git subtree push`.

- **Upgrade effort:** medium. Subtree pull is one command, but conflicts still occur inside the
  vendored tree.
- **Conflict-free:** no. The mechanism changes how history is recorded, not who owns core files.
- **Migration story:** unchanged — the vendored `drizzle/` still shares one journal.
- **Customization fit:** poor. App Router, package manifests, and configuration paths assume the
  repository root; a prefix would require layout changes or a wrapper app.
- **Operational cost:** medium. Contributors must learn subtree commands; `subtree split` is easy to
  get wrong.
- **Time to deliver:** medium.

**Verdict:** not worth the layout change. It adds a second history model without removing conflicts.

## Option 3 — Published workspace packages

**How it works:** split the repository into publishable packages such as `@commerce/core`,
`@commerce/ui`, and `@commerce/themes`. A downstream app depends on versioned packages and owns only
its app shell, configuration, and custom packs. Upgrades become dependency bumps.

- **Upgrade effort:** low for patch/minor releases; majors still need migration notes and possibly
  codemods.
- **Conflict-free:** yes for package internals. The downstream repository no longer contains core
  source, so there is nothing to merge.
- **Migration story:** packages must define who owns migrations and how a downstream schema change is
  applied. A package cannot silently own the app's database. This needs an explicit contract:
  upstream migrations shipped as package assets plus a documented runner, or a downstream-owned
  migration layer that consumes package schema snapshots.
- **Customization fit:** good if themes, slots, screens, and config remain public APIs; worse if the
  current deep imports (`src/modules/...`, `src/app/...`) are treated as public.
- **Operational cost:** high. Monorepo build, package versioning, changelogs, peer dependencies,
  release automation, and a support policy for majors.
- **Time to deliver:** high.

**Verdict:** the best long-term end state, but only after an ADR defines package boundaries,
public APIs, versioning, and migration ownership. Do not split the repository before that decision.

## Option 4 — Scaffolding CLI with codemods

**How it works:** a `create-commerce-starter` CLI generates a project, and an `upgrade` command
applies versioned codemods to a downstream tree. The starter remains source-distributed, but upgrade
mechanics become automated.

- **Upgrade effort:** low to medium for covered changes; uncovered changes still need manual work.
- **Conflict-free:** partial. Codemods can rewrite known patterns, but arbitrary core patches and
  local divergence remain.
- **Migration story:** the CLI can order schema steps, but it still needs the same journal/ownership
  contract as the package split.
- **Customization fit:** good, because it operates on the same source layout.
- **Operational cost:** high. Every breaking change needs a reliable codemod plus fixtures; false
  positives are dangerous in a production codebase.
- **Time to deliver:** high.

**Verdict:** valuable as a complement to packages, not as the first move. Codemods are only safe
once the public customization surfaces and version boundaries are stable.

## Comparison

| Approach                      | Effort | Conflict-free | Migration story                   | Layout change | Verdict                |
| ----------------------------- | ------ | ------------- | --------------------------------- | ------------- | ---------------------- |
| Fork + merge (`upstream` tag) | Low    | No            | Single journal, documented        | None          | **v1 — current**       |
| Git subtree                   | Medium | No            | Single journal, unchanged         | Prefix/vendor | Not worth it           |
| Published workspace packages  | High   | Yes           | Needs explicit ownership ADR      | Monorepo      | Future, after an ADR   |
| Scaffolding CLI + codemods    | High   | Partial       | Needs the same ownership contract | None          | Complement to packages |

## Recommendation

1. **Keep fork + tag merge for v1.** It matches the current layout and keeps the customization seams
   usable. Document the limits instead of pretending they do not exist.
2. **Write an ADR before any package split.** The ADR must decide:
   - package boundaries (`@commerce/core`, `@commerce/ui`, `@commerce/themes`, and what stays in the
     app shell);
   - which imports are public API and which remain internal;
   - versioning and release cadence (independent package versions vs one starter version);
   - migration ownership and the downstream schema-change contract;
   - support policy for major versions and deprecations;
   - how themes, screen packs, slots, and `store.config.ts` survive the split.
3. **Sequence the work:** ADR and boundary design → internal workspace packages in this repository →
   published packages and a thin app template → optional CLI/codemods. Do not start with a CLI; it
   automates a contract that does not exist yet.
4. **Revisit when the trigger is real.** Good triggers are a rising number of downstream copies, a
   repeated conflict pattern in `drizzle/` or core modules, or upgrade reviews that routinely take
   more than a day. Until then, the maintenance cost of a package split is not justified.

No new epic or issue number is created here. A future package-split proposal should reference this
document and open the ADR first.

## Risks and open questions

- **Migration ownership:** the single-journal problem does not disappear automatically when code is
  packaged; it needs an explicit downstream migration layer.
- **Public API surface:** today many imports reach into `src/modules` and `src/app`. Packaging
  requires a deliberate, documented public surface.
- **Support burden:** published packages imply semver and a deprecation policy; a source tree does
  not.
- **Theme/screen compatibility:** packs must remain loadable across minor versions, or every theme
  becomes a breaking change.
- **Release evidence:** the six-gate verification and release workflow must cover packages and the
  app template, not just the starter repository.
