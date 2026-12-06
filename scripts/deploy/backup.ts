#!/usr/bin/env npx tsx
/**
 * Pre-migration backup guard (ISS-128 §D).
 *
 * Prefers a Neon branch. Falls back to an encrypted, verified pg_dump. Fails
 * closed when neither path succeeds. Never prints the database URL.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { releaseDir, updateState } from "./state";

interface NeonBranch {
  id: string;
  name?: string;
  current_state?: string;
  primary?: boolean;
}

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required`);
  return value;
}

async function neon<T>(pathname: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`https://console.neon.tech/api/v2${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    throw new Error(`Neon API ${pathname} failed (${response.status})`);
  }
  return (await response.json()) as T;
}

async function createNeonBranch(tag: string): Promise<{ id: string; method: string }> {
  const token = requireEnv("NEON_API_KEY");
  const projectId = requireEnv("NEON_PROJECT_ID");

  const branches = await neon<{ branches: NeonBranch[] }>(
    `/projects/${encodeURIComponent(projectId)}/branches`,
    token,
  );
  const parent = branches.branches.find((branch) => branch.primary) ?? branches.branches[0];
  if (!parent) throw new Error("Neon project has no branches to branch from");

  const created = await neon<{ branch: NeonBranch }>(
    `/projects/${encodeURIComponent(projectId)}/branches`,
    token,
    {
      method: "POST",
      body: JSON.stringify({
        branch: { name: `release-${tag}-${Date.now()}`, parent_id: parent.id },
        // A read-only endpoint makes the backup directly drillable/restorable.
        // Neon branches are data snapshots; without an endpoint the connection
        // URI endpoint returns 404 and the backup cannot be verified.
        endpoints: [{ type: "read_only" }],
      }),
    },
  );

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const current = await neon<{ branch: NeonBranch }>(
      `/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(created.branch.id)}`,
      token,
    );
    const state = current.branch.current_state;
    if (state === "failed") throw new Error("Neon branch creation failed");
    if (!state || state === "ready") {
      return { id: created.branch.id, method: "neon-branch" };
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }

  throw new Error("Neon branch did not become ready before timeout");
}

function createEncryptedDump(tag: string): { id: string; method: string } {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.PROD_DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is required for the dump fallback");
  const passphrase = requireEnv("BACKUP_PASSPHRASE");

  const dir = releaseDir(tag);
  fs.mkdirSync(dir, { recursive: true });
  const dumpPath = path.join(dir, "backup.dump");
  const encryptedPath = `${dumpPath}.gpg`;

  try {
    execFileSync(
      "pg_dump",
      ["--format=custom", "--no-owner", "--no-privileges", "--file", dumpPath, url],
      { stdio: "pipe" },
    );
    // A successful catalog read proves the dump is complete enough to restore.
    execFileSync("pg_restore", ["--list", dumpPath], { stdio: "pipe" });
    execFileSync(
      "gpg",
      [
        "--batch",
        "--yes",
        "--symmetric",
        "--cipher-algo",
        "AES256",
        "--passphrase-fd",
        "0",
        "--output",
        encryptedPath,
        dumpPath,
      ],
      { input: `${passphrase}\n`, stdio: ["pipe", "pipe", "pipe"] },
    );
  } finally {
    if (fs.existsSync(dumpPath)) fs.rmSync(dumpPath);
  }

  const digest = createHash("sha256").update(fs.readFileSync(encryptedPath)).digest("hex");
  return { id: `pg_dump:${digest.slice(0, 16)}`, method: "pg_dump-encrypted" };
}

async function main(): Promise<void> {
  const tag = argValue("--tag") ?? process.env.RELEASE_TAG;
  const sha = argValue("--sha") ?? process.env.RELEASE_SHA ?? process.env.GITHUB_SHA ?? "unknown";
  const dryRun = process.argv.includes("--dry-run");

  if (!tag) {
    console.error("[release:backup] --tag is required");
    process.exit(1);
  }

  if (dryRun) {
    updateState(tag, sha, {
      backup: { method: "dry-run", id: "dry-run", createdAt: new Date().toISOString() },
    });
    console.log("[release:backup] dry-run: no backup created");
    return;
  }

  const createdAt = new Date().toISOString();
  let backup: { id: string; method: string };

  if (process.env.NEON_API_KEY && process.env.NEON_PROJECT_ID) {
    try {
      backup = await createNeonBranch(tag);
    } catch (error) {
      console.error(
        "[release:backup] Neon branch unavailable; falling back to encrypted dump:",
        error instanceof Error ? error.message : error,
      );
      backup = createEncryptedDump(tag);
    }
  } else {
    backup = createEncryptedDump(tag);
  }

  updateState(tag, sha, { backup: { ...backup, createdAt } });
  console.log(`[release:backup] ${backup.method} ${backup.id}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error("[release:backup] error:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
