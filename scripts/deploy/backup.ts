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
import os from "node:os";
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

/** Keep libpq passwords out of argv and environment; never report child output. */
export function createEncryptedDump(tag: string): { id: string; method: string } {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.PROD_DATABASE_URL_UNPOOLED;
  if (!url) throw new Error("DATABASE_URL_UNPOOLED is required for the dump fallback");
  const passphrase = requireEnv("BACKUP_PASSPHRASE");
  if (/[\r\n]/.test(passphrase)) throw new Error("Unsupported backup passphrase format");
  if (process.platform === "win32") throw new Error("Dump fallback requires a POSIX runner");

  let connection: URL;
  try {
    connection = new URL(url);
    if (!["postgres:", "postgresql:"].includes(connection.protocol)) throw new Error();
  } catch {
    throw new Error("Invalid direct database URL");
  }
  // libpq decodes URI query values with percent escapes only; a literal `+`
  // stays a plus sign. Parse the raw query so credentials keep that meaning and
  // untouched parameters are never reserialized through form encoding.
  const decode = (value: string): string => {
    try {
      return decodeURIComponent(value);
    } catch {
      throw new Error("Invalid database URL encoding");
    }
  };
  const query: Array<[string, string]> = [];
  for (const part of connection.search.replace(/^\?/, "").split("&")) {
    if (!part) continue;
    const separator = part.indexOf("=");
    const rawKey = separator === -1 ? part : part.slice(0, separator);
    const rawValue = separator === -1 ? "" : part.slice(separator + 1);
    query.push([decode(rawKey), decode(rawValue)]);
  }
  // libpq URI parameters can override the authority password. Reject ambiguous
  // duplicate passwords rather than guessing which credential libpq uses.
  if (query.some(([key]) => key === "passfile" || key === "service" || key === "sslpassword")) {
    throw new Error("Unsupported database URL parameters");
  }
  const passwords = query.filter(([key]) => key === "password").map(([, value]) => value);
  if (passwords.length > 1) throw new Error("Ambiguous database password");
  const password = passwords[0] ?? decode(connection.password);
  if (/[\r\n]/.test(password)) throw new Error("Unsupported database password format");

  const host = decode(connection.hostname).replace(/^\[(.*)\]$/, "$1");
  const port = connection.port || "5432";
  const user = decode(connection.username);
  const database = decode(connection.pathname.replace(/^\//, ""));
  if (!host || !user || !database) throw new Error("Invalid direct database URL");

  // Bind pg_dump to the validated target with individual libpq settings. A URI
  // in PGDATABASE is not equivalent to selecting its host, user and TLS options.
  const connectionEnv: Record<string, string> = {
    PGHOST: host,
    PGPORT: port,
    PGUSER: user,
    PGDATABASE: database,
  };
  const queryEnv: Record<string, string> = {
    sslmode: "PGSSLMODE",
    sslrootcert: "PGSSLROOTCERT",
    sslcert: "PGSSLCERT",
    sslkey: "PGSSLKEY",
    sslcrl: "PGSSLCRL",
    connect_timeout: "PGCONNECT_TIMEOUT",
    application_name: "PGAPPNAME",
    options: "PGOPTIONS",
    target_session_attrs: "PGTARGETSESSIONATTRS",
    channel_binding: "PGCHANNELBINDING",
  };
  for (const [key, value] of query) {
    if (key === "password") continue;
    const target = queryEnv[key];
    if (!target) throw new Error("Unsupported database URL parameters");
    connectionEnv[target] = value;
  }
  const dir = releaseDir(tag);
  fs.mkdirSync(dir, { recursive: true });
  const encryptedPath = path.join(dir, "backup.dump.gpg");
  const temporaryDir = fs.mkdtempSync(path.join(os.tmpdir(), "release-backup-"));
  const dumpPath = path.join(temporaryDir, "backup.dump");
  const passwordFile = path.join(temporaryDir, "pgpass");
  const encryptedTemp = path.join(temporaryDir, "backup.dump.gpg");
  const publishTemp = path.join(dir, `.backup-${path.basename(temporaryDir)}.tmp`);
  let stage = "prepare";
  try {
    // mkdtemp is 0700 on POSIX; explicitly enforce it independently of umask.
    fs.chmodSync(temporaryDir, 0o700);
    fs.writeFileSync(
      passwordFile,
      `*:*:*:*:${password.replace(/\\/g, "\\\\").replace(/:/g, "\\:")}\n`,
      { mode: 0o600, flag: "wx" },
    );
    // Give tools only the environment they need; in particular, do not pass
    // application secrets through to subprocesses.
    const env: NodeJS.ProcessEnv = { NODE_ENV: process.env.NODE_ENV };
    for (const key of [
      "PATH",
      "HOME",
      "LANG",
      "LC_ALL",
      "TMPDIR",
      "GNUPGHOME",
      "PGSSLMODE",
      "PGSSLROOTCERT",
      "PGSSLCERT",
      "PGSSLKEY",
      "PGSSLCRL",
      "PGCONNECT_TIMEOUT",
    ]) {
      if (process.env[key] !== undefined) env[key] = process.env[key];
    }
    Object.assign(env, connectionEnv);
    env.PGPASSFILE = passwordFile;
    stage = "pg_dump";
    execFileSync(
      "pg_dump",
      ["--format=custom", "--no-owner", "--no-privileges", "--file", dumpPath],
      { stdio: "pipe", env },
    );
    fs.chmodSync(dumpPath, 0o600);
    stage = "pg_restore_list";
    execFileSync("pg_restore", ["--list", dumpPath], { stdio: "pipe", env });
    stage = "encrypt";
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
        encryptedTemp,
        dumpPath,
      ],
      { input: `${passphrase}\n`, stdio: ["pipe", "pipe", "pipe"], env },
    );
    fs.chmodSync(encryptedTemp, 0o600);
    stage = "checksum";
    const digest = createHash("sha256").update(fs.readFileSync(encryptedTemp)).digest("hex");
    stage = "publish";
    fs.copyFileSync(encryptedTemp, publishTemp, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(publishTemp, 0o600);
    fs.renameSync(publishTemp, encryptedPath);
    return { id: `pg_dump:${digest.slice(0, 16)}`, method: "pg_dump-encrypted" };
  } catch {
    throw new Error(`Backup failed at ${stage}`);
  } finally {
    fs.rmSync(temporaryDir, { recursive: true, force: true });
    fs.rmSync(publishTemp, { force: true });
  }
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
    } catch {
      console.error("[release:backup] Neon branch unavailable; falling back to encrypted dump");
      backup = createEncryptedDump(tag);
    }
  } else {
    backup = createEncryptedDump(tag);
  }

  updateState(tag, sha, { backup: { ...backup, createdAt } });
  console.log(`[release:backup] ${backup.method} ${backup.id}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(() => {
    console.error("[release:backup] Backup failed");
    process.exit(1);
  });
}
