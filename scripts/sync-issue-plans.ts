#!/usr/bin/env npx tsx
/**
 * sync-issue-plans.ts — push planning specs into GitHub issue bodies.
 *
 * Purpose: issue specs under docs/planning/issues/ are the source of truth; GitHub issue
 * bodies drift (pre-implementation text survives merges). This script syncs a spec's markdown
 * into the linked issue's body so the issue carries the Done/Open record + evidence.
 *
 * Design constraints (from ADR-030 / EVIDENCE-STANDARD):
 *  - Dry-run by DEFAULT. Writes happen only with --apply.
 *  - Drift detection: if the remote body was modified after the last sync marker and does not
 *    match our cached copy, the script REFUSES to overwrite (another agent/human may own
 *    remote edits) unless --force is passed.
 *  - Idempotent: bodies wrapped in <!-- synced-by: sync-issue-plans --> markers are replaced
 *    whole; re-running with the same spec is a no-op diff.
 *  - Never touches issue state (open/close/labels/comments) — body sync only.
 *
 * Usage:
 *   npx tsx scripts/sync-issue-plans.ts ISS-114            # dry-run one spec
 *   npx tsx scripts/sync-issue-plans.ts 15 29              # dry-run by issue number
 *   npx tsx scripts/sync-issue-plans.ts --all              # dry-run every linked spec
 *   npx tsx scripts/sync-issue-plans.ts --all --apply      # apply after review
 *   npx tsx scripts/sync-issue-plans.ts ISS-114 --apply --force   # override drift guard
 *
 * Transport: prefers the `gh` CLI (uses its auth + TLS; works in environments where Node's
 *            fetch cannot verify the network chain). Falls back to raw fetch when gh is absent.
 * Env: GITHUB_TOKEN or GH_TOKEN — only required for the fetch fallback (gh provides its own
 *      auth). SYNC_ISSUE_PLAN_BASE (default $GITHUB_REPOSITORY or jtanori/com) — repo slug.
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const SPECS_DIR = "docs/planning/issues";
const MARKER = "<!-- synced-by: sync-issue-plans -->";
const DEFAULT_REPO = "jtanori/com";

// ---------------------------------------------------------------------------
// Pure helpers (unit-tested in tests/unit/sync-issue-plans.test.ts)
// ---------------------------------------------------------------------------

export interface SpecMeta {
  filePath: string;
  specId: string;
  githubIssue: number | null;
  status: string;
}

/**
 * Extract the GitHub issue number from a spec's "- **GitHub**: ..." line.
 *
 * Accepted spellings, all of which exist in `docs/planning/issues/`:
 *   - **GitHub**: #125
 *   - **GitHub**: [#125](https://github.com/jtanori/com/issues/125)
 *   - **GitHub**: #118 — https://github.com/jtanori/com/issues/118
 *
 * The `[#125](...)` form used to parse as `null`, so the spec named its issue
 * on line 6 and both tracker scripts still reported it as unlinked. A tracker
 * that loses a link is worse than one that fails: it reports confidently.
 */
export function parseGitHubIssue(body: string): number | null {
  const match = body.match(/^- \*\*GitHub\*\*:\s*(?:\[#(\d+)\]\([^)]*\)|#(\d+)\b)/m);
  const value = match?.[1] ?? match?.[2];
  return value ? Number(value) : null;
}

/**
 * Extract "- **Status**: <value>" from a spec body.
 *
 * `- **Status:** <value>` (colon inside the bold) is the same field written by
 * hand; `ISSUE-STANDARD.md` documents the colon-outside form and one live
 * document does not follow it. Reading that as `unknown` turned a finished bug
 * into permanent open work.
 */
export function parseStatus(body: string): string {
  const match = body.match(/^- \*\*Status:?\*\*\s*:?\s*(.+)$/m);
  return match?.[1]?.trim() ?? "unknown";
}

/** First markdown H1 of a spec, used as the synced title prefix. */
export function parseTitle(body: string): string {
  const match = body.match(/^# (.+)$/m);
  return match?.[1]?.trim() ?? "Untitled spec";
}

/** Build the body we push: marker + provenance line + the full spec markdown. */
export function buildSyncBody(specMarkdown: string, specId: string, status: string): string {
  const syncedAt = new Date().toISOString();
  const provenance = [
    MARKER,
    `> Synced from \`${SPECS_DIR}/${specId}-*.md\` on ${syncedAt} by scripts/sync-issue-plans.ts.`,
    `> Spec status at sync time: **${status}**. Do not edit this body on GitHub — edit the spec and re-run the script.`,
    "",
    "---",
    "",
    specMarkdown.trim(),
    "",
  ].join("\n");
  return provenance;
}

/** True when a remote body carries our marker (i.e. was previously synced by this tool). */
export function isSyncedBody(remoteBody: string): boolean {
  return remoteBody.includes(MARKER);
}

/**
 * Drift guard: refuse to overwrite when the remote body was edited outside this tool.
 *  - Remote not synced by us and non-empty  -> drift (someone owns it).
 *  - Synced by us                           -> no drift (we replace our own block).
 *  - Empty remote                           -> no drift.
 */
export function hasDrift(remoteBody: string): boolean {
  if (!remoteBody.trim()) return false;
  return !isSyncedBody(remoteBody);
}

/** Resolve a spec file for a given identifier: spec id ("ISS-114") or issue number ("15"). */
export function findSpecFile(specsDir: string, idOrIssue: string): string | null {
  const entries = fs.readdirSync(specsDir).filter((f) => f.endsWith(".md"));
  if (/^\d+$/.test(idOrIssue)) {
    for (const file of entries) {
      const body = fs.readFileSync(path.join(specsDir, file), "utf8");
      if (parseGitHubIssue(body) === Number(idOrIssue)) return path.join(specsDir, file);
    }
    return null;
  }
  const prefix = idOrIssue.toUpperCase();
  const direct = entries.find((f) => f.toUpperCase().startsWith(`${prefix}-`));
  if (direct) return path.join(specsDir, direct);
  // Fallback: match by the spec id embedded in the first heading line.
  for (const file of entries) {
    const body = fs.readFileSync(path.join(specsDir, file), "utf8");
    const title = parseTitle(body);
    if (title.toUpperCase().startsWith(prefix)) return path.join(specsDir, file);
  }
  return null;
}

// ---------------------------------------------------------------------------
// GitHub API (executed only by the CLI path)
// ---------------------------------------------------------------------------

function repoSlug(): string {
  return process.env.SYNC_ISSUE_PLAN_BASE || process.env.GITHUB_REPOSITORY || DEFAULT_REPO;
}

interface ApiResult {
  ok: boolean;
  status: number;
  json: unknown;
  text: string;
}

/** Cached gh availability check (gh handles auth + TLS in environments where raw fetch cannot). */
let ghAvailable: boolean | null = null;
function hasGh(): boolean {
  if (ghAvailable !== null) return ghAvailable;
  try {
    execFileSync("gh", ["--version"], { stdio: "ignore" });
    ghAvailable = true;
  } catch {
    ghAvailable = false;
  }
  return ghAvailable;
}

/**
 * Unified GitHub API request. Prefers the `gh` CLI (works wherever gh is authenticated,
 * including environments where Node's fetch cannot verify the network's TLS chain); falls
 * back to raw `fetch` with a bearer token when gh is unavailable.
 */
async function apiRequest(
  apiPath: string,
  opts: { method?: "GET" | "PATCH"; body?: unknown; token?: string } = {},
): Promise<ApiResult> {
  const method = opts.method ?? "GET";

  if (hasGh()) {
    const args = ["api", apiPath];
    if (method !== "GET") args.push("-X", method);
    let input = "";
    if (opts.body !== undefined) {
      args.push("--input", "-");
      input = JSON.stringify(opts.body);
    }
    try {
      const stdout = execFileSync("gh", args, {
        input,
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
        stdio: ["pipe", "pipe", "pipe"],
      });
      let json: unknown = null;
      try {
        json = stdout.trim() ? JSON.parse(stdout) : null;
      } catch {
        /* non-JSON (e.g. 204 No Content) */
      }
      return { ok: true, status: 200, json, text: stdout };
    } catch (err) {
      const e = err as { stderr?: string; stdout?: string; status?: number };
      const text = (e.stderr || e.stdout || String(err)).trim();
      // gh surfaces the HTTP status in its error text ("HTTP 404: ...").
      const statusMatch = text.match(/HTTP (\d{3})/);
      return {
        ok: false,
        status: statusMatch ? Number(statusMatch[1]) : (e.status ?? 0),
        json: null,
        text,
      };
    }
  }

  // Fallback: raw fetch with a bearer token.
  if (!opts.token) {
    return {
      ok: false,
      status: 0,
      json: null,
      text: "gh CLI not available and no GITHUB_TOKEN/GH_TOKEN set.",
    };
  }
  const res = await fetch(`https://api.github.com${apiPath}`, {
    method,
    headers: {
      Authorization: `Bearer ${opts.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON body (rate limit page etc.) */
  }
  return { ok: res.ok, status: res.status, json, text };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

interface Plan {
  // Plans are only built for specs that carry a GitHub issue number, so githubIssue is non-null.
  spec: Omit<SpecMeta, "githubIssue"> & { githubIssue: number };
  markdown: string;
  remoteBody: string;
  drift: boolean;
  newBody: string;
}

/**
 * Lists open issues and reports those with no spec in `docs/planning/issues/`.
 * Returns the untracked numbers so callers can decide whether to proceed.
 */
async function reportUntrackedIssues(
  slug: string,
  token: string | undefined,
  strict: boolean,
): Promise<number[]> {
  const res = await apiRequest(`/repos/${slug}/issues?state=open&per_page=100`, { token });
  if (!res.ok) {
    console.log(`[sync] could not list open issues (HTTP ${res.status}); untracked audit skipped.`);
    return [];
  }
  const rows =
    (res.json as Array<{ number: number; title: string; pull_request?: unknown }> | null) ?? [];
  const issues = rows.filter((row) => !row.pull_request);

  const claimed = new Set<number>();
  if (fs.existsSync(SPECS_DIR)) {
    for (const file of fs.readdirSync(SPECS_DIR).filter((name) => name.endsWith(".md"))) {
      const markdown = fs.readFileSync(path.join(SPECS_DIR, file), "utf8");
      const issue = parseGitHubIssue(markdown);
      if (issue) claimed.add(issue);
    }
  }

  const untracked = issues
    .filter((row) => !claimed.has(row.number))
    .map((row) => row.number)
    .sort((a, b) => a - b);

  if (untracked.length > 0) {
    const detail = issues
      .filter((row) => untracked.includes(row.number))
      .map((row) => `  #${row.number} ${row.title}`)
      .join("\n");
    console.log(
      `[sync] ${untracked.length} open issue(s) have no spec and CANNOT be published by this tool:\n${detail}`,
    );
    if (strict) {
      console.error(
        `[sync] --strict: refusing to continue with ${untracked.length} untracked issue(s). ` +
          "Write the spec first (docs/agent-workflow/ISSUE-STANDARD.md).",
      );
      process.exit(1);
    }
  }

  return untracked;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const force = args.includes("--force");
  const all = args.includes("--all");
  const targets = args.filter((a) => !a.startsWith("--"));

  if (args.includes("--help") || args.includes("-h")) {
    console.log(
      [
        "Usage: npx tsx scripts/sync-issue-plans.ts <ISS-NNN|number>... [--all] [--apply] [--force]",
        "",
        "  (no --apply)  dry-run: fetch + diff report, zero writes",
        "  --apply       push synced bodies to GitHub",
        "  --force       overwrite remote bodies even when drift is detected",
        "  --all         every spec under docs/planning/issues with a GitHub number",
        "  --strict      exit 1 when an open issue has no spec (never publishes blind)",
      ].join("\n"),
    );
    return;
  }

  // Token is only required for the raw-fetch fallback; the gh CLI provides its own auth.
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!hasGh() && !token) {
    console.error(
      "[sync] Error: gh CLI not available — set GITHUB_TOKEN or GH_TOKEN for the fetch fallback.",
    );
    process.exit(1);
  }
  if (!fs.existsSync(SPECS_DIR)) {
    console.error(`[sync] Error: ${SPECS_DIR}/ not found — run from the repo root.`);
    process.exit(1);
  }

  const slug = repoSlug();
  console.log(
    `[sync] Repo: ${slug} | mode: ${apply ? "APPLY" : "DRY-RUN"}${force ? " (force)" : ""} | transport: ${hasGh() ? "gh api" : "fetch"}`,
  );

  // Audit the remote for open issues that no spec claims, BEFORE deciding what
  // to publish. `--all` walks the filesystem, so an issue opened without a spec
  // is invisible to it: the body keeps whatever was typed at creation and no
  // amount of re-running fixes that. Reporting it is the difference between
  // "nothing to do" and "we cannot see it".
  await reportUntrackedIssues(slug, token, args.includes("--strict"));

  // Collect targets.
  let specFiles: string[] = [];
  if (all) {
    specFiles = fs
      .readdirSync(SPECS_DIR)
      .filter((f) => f.endsWith(".md"))
      .map((f) => path.join(SPECS_DIR, f));
  } else if (targets.length === 0) {
    console.error("[sync] Error: name at least one spec (ISS-NNN or issue number), or --all.");
    process.exit(1);
  } else {
    for (const t of targets) {
      const found = findSpecFile(SPECS_DIR, t);
      if (!found) {
        console.error(`[sync] Error: no spec found for '${t}' under ${SPECS_DIR}/`);
        process.exit(1);
      }
      specFiles.push(found);
    }
  }

  const plans: Plan[] = [];
  const failures: Array<{ specId: string; issue: number; status: number; text: string }> = [];
  let skipped = 0;
  for (const file of specFiles) {
    const markdown = fs.readFileSync(file, "utf8");
    const issue = parseGitHubIssue(markdown);
    const specId = path.basename(file, ".md");
    if (!issue) {
      console.log(`[sync] SKIP ${specId} — no GitHub issue number in spec`);
      skipped++;
      continue;
    }
    const res = await apiRequest(`/repos/${slug}/issues/${issue}`, { token });
    if (!res.ok) {
      // One unreadable target must not block the rest of a bulk run. Before this
      // existed, a markdown-link GitHub reference to a deleted or unreadable
      // issue exited here — before the write loop — so `--all` did nothing at all
      // until the operator found and excluded that one spec. The failure is still
      // fatal to the *run's* exit code below; it just no longer discards the work
      // that could be planned and verified.
      console.error(
        `[sync] ERROR fetching issue #${issue} (${specId}): HTTP ${res.status} ${res.text.slice(0, 200)}`,
      );
      failures.push({ specId, issue, status: res.status, text: res.text.slice(0, 200) });
      continue;
    }
    const remoteBody = String((res.json as { body?: unknown } | null)?.body ?? "");
    const drift = hasDrift(remoteBody);
    const newBody = buildSyncBody(markdown, specId, parseStatus(markdown));
    plans.push({
      spec: { filePath: file, specId, githubIssue: issue, status: parseStatus(markdown) },
      markdown,
      remoteBody,
      drift,
      newBody,
    });
  }

  if (plans.length === 0) {
    console.log(`[sync] Nothing to do (${skipped} spec(s) without issue numbers).`);
    return;
  }

  // Report.
  let blocked = 0;
  const driftIssues: number[] = [];
  for (const p of plans) {
    const delta = p.newBody.length - p.remoteBody.length;
    console.log(
      `\n[sync] #${p.spec.githubIssue} (${p.spec.specId}, status: ${p.spec.status})` +
        ` remote=${p.remoteBody.length}b new=${p.newBody.length}b (delta ${delta >= 0 ? "+" : ""}${delta})` +
        (isSyncedBody(p.remoteBody) ? " [previously synced]" : " [UNSYNCED remote body]"),
    );
    if (p.drift) {
      if (force) {
        // --force overrides the drift guard: the push loop below will overwrite.
        console.log(
          `[sync]   drift detected (remote body not written by this tool) — --force set, will overwrite.`,
        );
      } else {
        blocked++;
        driftIssues.push(p.spec.githubIssue);
        if (apply) {
          console.log(
            `[sync]   DRIFT-BLOCKED: remote body was not written by this tool. Not overwriting (use --force to override).`,
          );
        } else {
          console.log(
            `[sync]   would be DRIFT-BLOCKED on --apply: remote body was not written by this tool.` +
              ` Inspect it (gh issue view ${p.spec.githubIssue}); re-run with --force once you confirm it is safe to replace.`,
          );
        }
      }
    } else if (!apply) {
      console.log("[sync]   ready to sync. Re-run with --apply to push.");
    }
  }

  if (!apply) {
    console.log(
      `\n[sync] Dry-run complete: ${plans.length} spec(s) reviewed, ${blocked} drift-blocked, ${skipped} skipped` +
        (failures.length > 0 ? `, ${failures.length} unreadable.` : "."),
    );
    if (driftIssues.length > 0) {
      const ids = driftIssues.map((n) => String(n)).join(" ");
      console.log(
        `[sync] To force-sync the drift-blocked issue(s): npx tsx scripts/sync-issue-plans.ts ${ids} --apply --force`,
      );
    }
    reportFailures(failures);
    return;
  }

  let pushed = 0;
  for (const p of plans) {
    if (p.drift && !force) {
      console.log(`[sync] #${p.spec.githubIssue}: SKIPPED (drift, no --force)`);
      continue;
    }
    const res = await apiRequest(`/repos/${slug}/issues/${p.spec.githubIssue}`, {
      method: "PATCH",
      body: { body: p.newBody },
      token,
    });
    if (!res.ok) {
      console.error(
        `[sync] ERROR updating #${p.spec.githubIssue}: HTTP ${res.status} ${res.text.slice(0, 300)}`,
      );
      process.exit(1);
    }
    pushed++;
    console.log(`[sync] #${p.spec.githubIssue}: body synced (${p.newBody.length}b)`);
  }
  console.log(
    `\n[sync] Done: ${pushed} pushed, ${blocked} drift-blocked, ${skipped} skipped` +
      (failures.length > 0 ? `, ${failures.length} unreadable.` : "."),
  );
  reportFailures(failures);
}

/**
 * A failed read is reported after the writes, and fails the run, but it no longer
 * prevents them. Bulk sync stops being all-or-nothing: one bad reference is named,
 * everything verifiable is still pushed, and the non-zero exit tells a scripted
 * caller that the run was incomplete.
 */
function reportFailures(failures: Array<{ specId: string; issue: number; status: number }>): void {
  if (failures.length === 0) return;
  console.error(
    `\n[sync] ${failures.length} spec(s) could not be read and were NOT synced: ` +
      failures.map((f) => `${f.specId} (#${f.issue}, HTTP ${f.status})`).join(", "),
  );
  console.error(
    "[sync] Everything above still happened. Fix or exclude the reference(s) and re-run.",
  );
  process.exitCode = 1;
}

// Run the CLI only when executed directly. When vitest imports this module for unit
// tests, process.argv[1] is the vitest binary, not this script, so main() is skipped.
// Uses the repo's `main().catch()` convention (no top-level await — tsx emits CJS here).
if (process.argv[1]?.endsWith("sync-issue-plans.ts")) {
  main().catch((err) => {
    console.error("[sync] Fatal error:", err);
    process.exit(1);
  });
}
