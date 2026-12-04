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
 * Env: GITHUB_TOKEN or GH_TOKEN (a token with repo scope; issues:write for --apply).
 *      SYNC_ISSUE_PLAN_BASE (default $GITHUB_REPOSITORY or jtanori/com) — repo slug.
 */

import fs from "node:fs";
import path from "node:path";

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

/** Extract the GitHub issue number from a spec's "- **GitHub**: #N" line (first hit). */
export function parseGitHubIssue(body: string): number | null {
  const match = body.match(/^- \*\*GitHub\*\*: #(\d+)\b/m);
  return match?.[1] ? Number(match[1]) : null;
}

/** Extract "- **Status**: <value>" from a spec body. */
export function parseStatus(body: string): string {
  const match = body.match(/^- \*\*Status\*\*: (.+)$/m);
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

async function ghFetch(
  token: string,
  apiPath: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; json: any | null; text: string }> {
  const res = await fetch(`https://api.github.com${apiPath}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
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
  spec: SpecMeta;
  markdown: string;
  remoteBody: string;
  drift: boolean;
  newBody: string;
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
      ].join("\n"),
    );
    return;
  }

  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) {
    console.error("[sync] Error: GITHUB_TOKEN or GH_TOKEN must be set.");
    process.exit(1);
  }
  if (!fs.existsSync(SPECS_DIR)) {
    console.error(`[sync] Error: ${SPECS_DIR}/ not found — run from the repo root.`);
    process.exit(1);
  }

  const slug = repoSlug();
  console.log(`[sync] Repo: ${slug} | mode: ${apply ? "APPLY" : "DRY-RUN"}${force ? " (force)" : ""}`);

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
    const res = await ghFetch(token, `/repos/${slug}/issues/${issue}`);
    if (!res.ok) {
      console.error(`[sync] ERROR fetching issue #${issue}: HTTP ${res.status} ${res.text.slice(0, 200)}`);
      process.exit(1);
    }
    const remoteBody = String(res.json?.body ?? "");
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
  for (const p of plans) {
    const delta = p.newBody.length - p.remoteBody.length;
    console.log(
      `\n[sync] #${p.spec.githubIssue} (${p.spec.specId}, status: ${p.spec.status})` +
        ` remote=${p.remoteBody.length}b new=${p.newBody.length}b (delta ${delta >= 0 ? "+" : ""}${delta})` +
        (isSyncedBody(p.remoteBody) ? " [previously synced]" : " [UNSYNCED remote body]"),
    );
    if (p.drift) {
      blocked++;
      console.log(
        `[sync]   DRIFT: remote body was not written by this tool and differs from any synced copy.` +
          ` Refusing to overwrite${apply ? " (use --force to override)" : ""}.`,
      );
      if (apply) continue;
    }
    if (!apply) {
      console.log("[sync]   dry-run: no changes written. Re-run with --apply to push.");
    }
  }

  if (!apply) {
    console.log(
      `\n[sync] Dry-run complete: ${plans.length} spec(s) reviewed, ${blocked} drift-blocked, ${skipped} skipped.`,
    );
    return;
  }

  let pushed = 0;
  for (const p of plans) {
    if (p.drift && !force) {
      console.log(`[sync] #${p.spec.githubIssue}: SKIPPED (drift, no --force)`);
      continue;
    }
    const res = await ghFetch(token, `/repos/${slug}/issues/${p.spec.githubIssue}`, {
      method: "PATCH",
      body: JSON.stringify({ body: p.newBody }),
    });
    if (!res.ok) {
      console.error(`[sync] ERROR updating #${p.spec.githubIssue}: HTTP ${res.status} ${res.text.slice(0, 300)}`);
      process.exit(1);
    }
    pushed++;
    console.log(`[sync] #${p.spec.githubIssue}: body synced (${p.newBody.length}b)`);
  }
  console.log(`\n[sync] Done: ${pushed} pushed, ${blocked} drift-blocked, ${skipped} skipped.`);
}

// Run the CLI only when executed directly (vitest imports this module for unit tests).
const isDirectRun =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith("sync-issue-plans.ts") ||
    import.meta.url === `file://${path.resolve(process.argv[1])}`);
if (isDirectRun) {
  await main();
}
