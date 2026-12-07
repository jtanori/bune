#!/usr/bin/env node
/**
 * Issue-state reconciliation (ISS-166).
 *
 * `sync-issue-plans.ts` is body-only by design: it never touches issue state.
 * That is safe, but it means shipped specs stay open. This script closes the
 * gap without weakening the drift guard:
 *
 *  - Dry-run by DEFAULT. `--apply` is required to write.
 *  - Reads `- **Status**:` from each `docs/planning/issues/*.md` (specs) and
 *    `docs/planning/epics/*.md` (epics).
 *  - **Closes only `Done` specs.** `Verification` is reported and NEVER closed
 *    automatically — a human confirms the evidence first. Enforced twice: for
 *    the classification and again at the write.
 *  - Epics are tracked, never closed. An epic is a body of work, and GitHub has
 *    no epic state to reconcile — writing `--apply` over one would be the
 *    auto-close this script exists to prevent.
 *  - Never edits bodies. Use `sync-issue-plans.ts` for that.
 *
 * Usage:
 *   npx tsx scripts/sync-issue-state.ts               # dry-run, every spec
 *   npx tsx scripts/sync-issue-state.ts --apply        # close Done issues
 *   npx tsx scripts/sync-issue-state.ts ISS-129 --apply
 *   npx tsx scripts/sync-issue-state.ts --json         # machine-readable plan
 */
import fs from "node:fs";
import path from "node:path";

/**
 * `synced` is a Done spec whose issue is already closed: the document and the
 * tracker agree, so there is nothing to write. Without it the plan proposed
 * `close` for work that had already been closed by hand, and `--apply` printed
 * one `FAILED #n` line per issue — a write failure reported for a non-problem.
 */
type Action = "close" | "report" | "synced" | "skip";

/** A spec is a unit of shippable work; an epic is a container of specs. */
export type SpecKind = "spec" | "epic";

export interface SpecState {
  id: string;
  file: string;
  kind: SpecKind;
  githubIssue: number | null;
  status: string;
  classification: "done" | "verification" | "open";
  action: Action;
  reason: string;
}

/**
 * An open GitHub issue that no spec *or* epic claims.
 *
 * The gap this closes: `planFromSpecs` only ever walks the filesystem, so an
 * issue opened without a spec (`#118`/`#119` were created that way) appeared in
 * neither the plan nor the summary. The tracker said "57 specs" and looked
 * complete while two high-severity findings were untracked. Silence is the
 * wrong default, so an unclaimed open issue is now surfaced explicitly and the
 * run reports it as work to do, not as a skip.
 */
export interface UntrackedIssue {
  number: number;
  title: string;
}

const ISSUES_DIR = "docs/planning/issues";
/**
 * Epics live beside the specs and are tracked in the same GitHub issue list.
 * Omitting them made a documented epic (`EPIC-010`, #1) report as untracked for
 * as long as it stayed open — an inventory that names work as missing while the
 * work is documented is the same silence this script was extended to break.
 */
const EPICS_DIR = "docs/planning/epics";
/**
 * `- **Status**: <value>` is the documented form (`ISSUE-STANDARD.md` §1). One
 * live document writes the colon inside the bold (`- **Status:** Done`), which
 * the strict pattern read as `(missing)` — so a finished bug was reported as
 * open work forever.
 *
 * The delimiter is required in one of those two positions. An earlier revision
 * made both colons optional, which also accepted `- **Status** Done` — a line
 * that is not valid metadata anywhere in the repo. That mattered because a
 * parsed `Done` is what authorises an issue close: a typo'd status line could
 * have closed a linked issue. Tolerating the known spellings is the goal;
 * tolerating spellings that were never used is not.
 */
const STATUS_LINE = /^-\s+\*\*Status(?::\*\*|\*\*:)\s*(.+)$/m;
/**
 * The documented form is a bare `#<n>`. Two live documents instead wrote a
 * markdown link (`[#125](https://…)`), which parsed as "no issue linked" and
 * surfaced as `UNTRACKED` despite the spec naming its issue on line 6. All
 * three forms are accepted: bare, bracketed link, and `#118 — <url>`.
 */
const GITHUB_LINE = /^-\s+\*\*GitHub\*\*:\s*(?:\[#(\d+)\]\([^)]*\)|#(\d+)\b)/m;

/**
 * `Done` means the work shipped and was verified. Anything containing
 * "verification" is deliberately treated as "needs a human" even when it also
 * says "done" — evidence confirmation is not this script's job.
 *
 * The rule is a substring test, so it also fires on incidental prose: a Status
 * line that merely *cites* an evidence file named `…-VERIFICATION.md` reads as
 * a hold. `ISS-157` sits in exactly that state today. Keeping the rule is the
 * right trade — a false hold costs one human glance, a false close buries
 * unconfirmed evidence — so word Done lines without the trigger while writing
 * them, and expect this one to be reported until a human confirms it.
 */
export function classifyStatus(status: string): SpecState["classification"] {
  const text = status.toLowerCase();
  if (/verification/.test(text)) return "verification";
  if (/^done\b|\bdone\b/.test(text) && !/not started|backlog|ready/.test(text)) return "done";
  return "open";
}

/** Parse one directory of tracker documents. Missing directories yield []. */
function planFromDir(
  root: string,
  relDir: string,
  kind: SpecKind,
  fileName: RegExp,
  idPattern: RegExp,
): SpecState[] {
  const dir = path.join(root, relDir);
  if (!fs.existsSync(dir)) return [];

  return fs
    .readdirSync(dir)
    .filter((name) => fileName.test(name))
    .sort()
    .map((name) => {
      const file = path.join(relDir, name);
      const text = fs.readFileSync(path.join(root, file), "utf8");
      const id = idPattern.exec(name)?.[0] ?? name.replace(/\.md$/, "");
      const status = STATUS_LINE.exec(text)?.[1]?.trim() ?? "(missing)";
      const githubMatch = GITHUB_LINE.exec(text);
      const githubIssue = githubMatch ? Number(githubMatch[1] ?? githubMatch[2]) : null;
      const classification = classifyStatus(status);

      let action: Action = "skip";
      let reason = "";
      if (githubIssue === null) {
        reason = kind === "epic" ? "no GitHub issue linked" : "no GitHub issue linked";
      } else if (kind === "epic") {
        // An epic is never a close target: it tracks a body of work, and there
        // is no per-epic evidence bundle for a human to confirm.
        reason = "epic container — never auto-closed";
      } else if (classification === "done") {
        action = "close";
        reason = "spec is Done — safe to close";
      } else if (classification === "verification") {
        action = "report";
        reason = "Verification — confirm evidence, then close by hand";
      } else {
        reason = "still open work";
      }

      return { id, file, kind, githubIssue, status, classification, action, reason };
    });
}

export function planFromSpecs(root: string, only?: string[]): SpecState[] {
  return [
    ...planFromDir(root, ISSUES_DIR, "spec", /^ISS-\d+.*\.md$/, /^ISS-\d+/),
    ...planFromDir(root, EPICS_DIR, "epic", /^EPIC-\d+.*\.md$/, /^EPIC-\d+/),
  ].filter((spec) => !only || only.some((id) => spec.id === id));
}

function gh(args: string[]): { ok: boolean; output: string } {
  const { execFileSync } = require("node:child_process") as typeof import("node:child_process");
  try {
    const output = execFileSync("gh", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, output: output.trim() };
  } catch (error) {
    const err = error as { stdout?: Buffer | string; stderr?: Buffer | string };
    return { ok: false, output: String(err.stderr ?? err.stdout ?? error) };
  }
}

/**
 * The open-issue set, plus whether it can be trusted as *complete*.
 *
 * `settleClosedIssues` and the write loop both use absence to mean "closed", and
 * that inference is only sound when the listing is exhaustive. Two ways it is not:
 * an unreachable `gh` (empty set), and the `--limit` cap — a repo with more than
 * `OPEN_ISSUE_LIMIT` open issues would silently omit the tail, settle a Done spec
 * whose issue is open, and skip a close that the base implementation would have
 * attempted. Rather than truthiness on the set, the caller is told the difference.
 */
const OPEN_ISSUE_LIMIT = 500;

export interface OpenIssueSet {
  issues: Map<number, string>;
  /** False when `gh` failed or the listing hit the cap: absence proves nothing. */
  complete: boolean;
}

function fetchOpenIssues(): OpenIssueSet {
  const result = gh([
    "issue",
    "list",
    "--state",
    "open",
    "--limit",
    String(OPEN_ISSUE_LIMIT),
    "--json",
    "number,title",
  ]);
  if (!result.ok) return { issues: new Map(), complete: false };
  try {
    const rows = JSON.parse(result.output) as { number: number; title: string }[];
    return {
      issues: new Map(rows.map((row) => [row.number, row.title])),
      // At the cap the listing is truncated, so a missing number may simply be
      // past the cutoff. Treat it as unknowable rather than closed.
      complete: rows.length < OPEN_ISSUE_LIMIT,
    };
  } catch {
    return { issues: new Map(), complete: false };
  }
}

/** Issue numbers that some spec already links to. */
export function linkedIssueNumbers(plan: SpecState[]): Set<number> {
  return new Set(
    plan.map((spec) => spec.githubIssue).filter((value): value is number => value !== null),
  );
}

/**
 * Open issues that no spec claims, in issue order.
 *
 * Callers must only pass a *complete* set; on a truncated listing this reports
 * the issues it could see, which is still useful, but must not be read as "these
 * are all the unclaimed issues".
 */
export function untrackedIssues(
  plan: SpecState[],
  openIssues: Map<number, string>,
): UntrackedIssue[] {
  const linked = linkedIssueNumbers(plan);
  return [...openIssues.entries()]
    .filter(([number]) => !linked.has(number))
    .map(([number, title]) => ({ number, title }))
    .sort((a, b) => a.number - b.number);
}

/**
 * Demote a `close` action to `synced` when the issue is already closed.
 *
 * The plan is built from the filesystem alone, so a `Done` spec always looked
 * like pending work — including the seven that `--apply` closed days earlier.
 * `--apply` then attempted six redundant closes and printed a `FAILED #n` line
 * for each one, which is indistinguishable from a real write failure. Remote
 * state belongs in the plan, so the plan takes it.
 *
 * An empty or incomplete `openIssues` means the remote state is unknown (see
 * `fetchOpenIssues`); the plan is returned untouched rather than reading
 * "nothing is open" as "everything is settled".
 */
export function settleClosedIssues(
  plan: SpecState[],
  openIssues: Map<number, string>,
  complete = openIssues.size > 0,
): SpecState[] {
  // Absence only means "closed" when the listing is exhaustive. An empty set or
  // a capped listing proves nothing, so the plan is left exactly as the
  // filesystem described it.
  if (!complete || openIssues.size === 0) return plan;
  return plan.map((spec) =>
    spec.action === "close" && spec.githubIssue !== null && !openIssues.has(spec.githubIssue)
      ? { ...spec, action: "synced" as const, reason: "Done, and the issue is already closed" }
      : spec,
  );
}

export function formatPlan(
  plan: SpecState[],
  options: {
    apply: boolean;
    openIssues?: Map<number, string>;
    /** False when the listing was truncated or unavailable; absence proves nothing. */
    openIssuesIncomplete?: boolean;
  },
): string[] {
  const lines: string[] = [];
  const closes = plan.filter((spec) => spec.action === "close");
  const reports = plan.filter((spec) => spec.action === "report");
  const settled = plan.filter((spec) => spec.action === "synced");
  const settledCount = settled.length;
  lines.push(
    `[sync-state] ${options.apply ? "APPLY" : "DRY-RUN"} · ` +
      `${plan.length} spec(s) · ${closes.length} to close · ${reports.length} need review` +
      (settledCount > 0 ? ` · ${settledCount} already closed` : ""),
  );

  for (const spec of plan) {
    const issue = spec.githubIssue === null ? "—" : `#${spec.githubIssue}`;
    // Absence only means "closed" on a complete listing. When the fetch was
    // truncated or failed, an unlisted issue is *unknown*, not closed — printing
    // "closed" there would assert remote state the run never observed, which is
    // the same mistake `settleClosedIssues` avoids for write decisions.
    const state =
      spec.githubIssue !== null && options.openIssues
        ? options.openIssues.has(spec.githubIssue)
          ? "open"
          : options.openIssuesIncomplete
            ? "unknown"
            : "closed"
        : "";
    const flag =
      spec.action === "close"
        ? "CLOSE"
        : spec.action === "report"
          ? "REVIEW"
          : spec.action === "synced"
            ? "synced"
            : "skip";
    // Epics carry their filename: EPIC-011 legitimately has two documents (one
    // superseded, retained per ADR-033 §3), and collapsing them into one row
    // would hide a recorded finding instead of reporting it.
    const idLabel = spec.kind === "epic" ? `${spec.id} (${path.basename(spec.file)})` : spec.id;
    lines.push(
      `[sync-state]   ${flag.padEnd(6)} ${idLabel.padEnd(9)} ${issue.padEnd(5)} ${state.padEnd(7)} ${spec.reason}`,
    );
  }

  const untracked = options.openIssues ? untrackedIssues(plan, options.openIssues) : [];
  for (const issue of untracked) {
    lines.push(`[sync-state]   UNTRACKED #${issue.number} ${issue.title}`);
  }
  if (untracked.length > 0) {
    lines.push(
      `[sync-state] ${untracked.length} open issue(s) have NO spec under ${ISSUES_DIR}/ ` +
        `and NO epic under ${EPICS_DIR}/, so this script and sync-issue-plans cannot ` +
        `see them. Write the spec or the epic (docs/agent-workflow/ISSUE-STANDARD.md) ` +
        `and link it with "\`- **GitHub**: #<n>\`".`,
    );
  }

  if (reports.length > 0) {
    lines.push(
      `[sync-state] ${reports.length} Verification spec(s) are NOT auto-closed. ` +
        `Confirm the evidence bundle, then: gh issue close <n> -c "Evidence: <link>"`,
    );
  }
  // A finished spec with no issue link is invisible work: nothing closes, nothing
  // reports it, and the inventory still reads complete. ISS-170 shipped and said
  // `Ready` for a day in exactly this state. `skip`/`no GitHub issue linked` is
  // the right action, but it must not also be silent.
  const unlinkedDone = plan.filter(
    (spec) => spec.githubIssue === null && spec.kind === "spec" && spec.classification === "done",
  );
  if (unlinkedDone.length > 0) {
    lines.push(
      `[sync-state] ${unlinkedDone.length} Done spec(s) have no GitHub issue linked, so there is ` +
        `nothing to close: ${unlinkedDone.map((spec) => spec.id).join(", ")}. ` +
        `Add "- **GitHub**: #<n>" once an issue exists.`,
    );
  }
  // Name the settled ones instead of leaving them in the CLOSE column: a Done
  // spec whose issue is already closed used to read as a pending action, and
  // the only way to tell the difference was to run `--apply` and count errors.
  if (settled.length > 0) {
    lines.push(
      `[sync-state] ${settled.length} Done spec(s) already have their issue closed: ` +
        `${settled.map((spec) => `#${spec.githubIssue}`).join(", ")}. Nothing to write.`,
    );
  }
  if (options.openIssues && options.openIssuesIncomplete) {
    lines.push(
      `[sync-state] WARNING: the open-issue listing is incomplete (gh failed or hit ` +
        `the ${OPEN_ISSUE_LIMIT} cap), so "already closed" was NOT inferred from absence. ` +
        `Any close below is a real attempt whose result is reported.`,
    );
  }
  if (!options.apply) {
    lines.push(`[sync-state] no writes. Re-run with --apply to close the Done issues.`);
  }
  return lines;
}

function main(): void {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const json = args.includes("--json");
  const ids = args.filter((arg) => /^ISS-\d+$/i.test(arg)).map((arg) => arg.toUpperCase());
  const root = process.cwd();

  const strict = args.includes("--strict");
  // Fetch whenever gh is available: an unclaimed open issue is exactly the case
  // that used to be invisible, and it can only be seen from the remote side.
  const { issues: openIssues, complete: openIssuesComplete } = fetchOpenIssues();
  const plan = settleClosedIssues(
    planFromSpecs(root, ids.length ? ids : undefined),
    openIssues,
    openIssuesComplete,
  );
  const untracked = untrackedIssues(plan, openIssues);

  if (json) {
    console.log(JSON.stringify({ apply, strict, openIssuesComplete, plan, untracked }, null, 2));
  } else {
    for (const line of formatPlan(plan, {
      apply,
      openIssues,
      openIssuesIncomplete: !openIssuesComplete,
    }))
      console.log(line);
  }

  if (strict && untracked.length > 0) {
    console.error(
      `[sync-state] --strict: ${untracked.length} open issue(s) without a spec: ` +
        untracked.map((issue) => `#${issue.number}`).join(", "),
    );
    process.exit(1);
  }

  if (!apply) return;

  for (const spec of plan) {
    if (spec.action !== "close" || spec.githubIssue === null) continue;
    // Belt and braces: `planFromDir` already denies epics a close action, but
    // this is the only irreversible write in the script, so it re-checks the
    // two invariants rather than trusting an upstream branch to stay correct.
    if (spec.kind === "epic") continue;
    if (classifyStatus(spec.status) !== "done") continue;
    // A `Done` spec whose issue is already closed is settled, not a failure.
    // The plan cannot know remote state on its own, so the skip lives here,
    // where the open set is in scope. An empty set means `gh` was unavailable
    // and must not be read as "everything is closed".
    // Only a complete listing may be used to skip a write: on an unknown set the
    // close is attempted and its result reported, which is what the base
    // implementation did and is the honest failure mode.
    if (openIssuesComplete && openIssues.size > 0 && !openIssues.has(spec.githubIssue)) {
      console.log(`[sync-state] already closed #${spec.githubIssue} (${spec.id})`);
      continue;
    }
    const comment = `Closed by \`scripts/sync-issue-state.ts\` — spec status: ${spec.status} (${spec.file}).`;
    const result = gh(["issue", "close", String(spec.githubIssue), "--comment", comment]);
    console.log(
      result.ok
        ? `[sync-state] closed #${spec.githubIssue} (${spec.id})`
        : `[sync-state] FAILED #${spec.githubIssue}: ${result.output}`,
    );
  }
}

if (process.argv[1]?.endsWith("sync-issue-state.ts")) main();
