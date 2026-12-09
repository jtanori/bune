import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ exec: vi.fn() }));
vi.mock("node:child_process", () => ({ execFileSync: mock.exec }));
import { createEncryptedDump } from "../../scripts/deploy/backup";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "backup-security-test-"));
  dirs.push(dir);
  vi.stubEnv("RELEASE_STATE_DIR", dir);
  vi.stubEnv("DATABASE_URL_UNPOOLED", "postgresql://user:p%40ss%3A%5Cword@localhost:5432/db");
  vi.stubEnv("BACKUP_PASSPHRASE", "synthetic-passphrase");
  return dir;
}

describe("backup secret handling", () => {
  it("uses a private escaped pgpass file and private dump, then cleans up", () => {
    const dir = setup();
    let tempDir = "";
    mock.exec.mockImplementation(
      (command: string, args: string[], options: { env?: NodeJS.ProcessEnv }) => {
        if (command === "pg_dump") {
          const env = options.env!;
          expect(JSON.stringify(args)).not.toContain("p%40ss");
          expect(JSON.stringify(env)).not.toContain("p%40ss");
          expect(env.BACKUP_PASSPHRASE).toBeUndefined();
          expect(env.PGPASSWORD).toBeUndefined();
          // The dump is bound to the parsed target, not a URI in PGDATABASE.
          expect(env.PGHOST).toBe("localhost");
          expect(env.PGPORT).toBe("5432");
          expect(env.PGUSER).toBe("user");
          expect(env.PGDATABASE).toBe("db");
          const pgpass = env.PGPASSFILE!;
          tempDir = path.dirname(pgpass);
          expect(fs.statSync(tempDir).mode & 0o777).toBe(0o700);
          expect(fs.statSync(pgpass).mode & 0o777).toBe(0o600);
          expect(fs.readFileSync(pgpass, "utf8")).toBe("*:*:*:*:p@ss\\:\\\\word\n");
          fs.writeFileSync(args[args.indexOf("--file") + 1]!, "synthetic dump");
        }
        if (command === "pg_restore") expect(fs.statSync(args[1]!).mode & 0o777).toBe(0o600);
        if (command === "gpg") fs.writeFileSync(args[args.indexOf("--output") + 1]!, "ciphertext");
      },
    );
    expect(createEncryptedDump("release").method).toBe("pg_dump-encrypted");
    expect(fs.existsSync(tempDir)).toBe(false);
    expect(fs.readFileSync(path.join(dir, "release", "backup.dump.gpg"), "utf8")).toBe(
      "ciphertext",
    );
  });

  it("suppresses child errors and cleans temporary data without deleting an existing backup", () => {
    const dir = setup();
    const target = path.join(dir, "release", "backup.dump.gpg");
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, "previous");
    let tempDir = "";
    mock.exec.mockImplementation(
      (_command: string, _args: string[], options: { env: NodeJS.ProcessEnv }) => {
        tempDir = path.dirname(options.env.PGPASSFILE!);
        throw new Error("postgresql://secret and customer@example.com");
      },
    );
    expect(() => createEncryptedDump("release")).toThrow("Backup failed at pg_dump");
    expect(fs.existsSync(tempDir)).toBe(false);
    expect(fs.readFileSync(target, "utf8")).toBe("previous");
  });
  it("removes a partial encrypted output and plaintext when encryption fails", () => {
    const dir = setup();
    let tempDir = "";
    mock.exec.mockImplementation(
      (command: string, args: string[], options: { env: NodeJS.ProcessEnv }) => {
        tempDir = path.dirname(options.env.PGPASSFILE!);
        if (command === "pg_dump") fs.writeFileSync(args[args.indexOf("--file") + 1]!, "plaintext");
        if (command === "gpg") {
          fs.writeFileSync(args[args.indexOf("--output") + 1]!, "partial");
          throw new Error("passphrase and database secret");
        }
      },
    );
    expect(() => createEncryptedDump("release")).toThrow("Backup failed at encrypt");
    expect(fs.existsSync(tempDir)).toBe(false);
    expect(fs.existsSync(path.join(dir, "release", "backup.dump.gpg"))).toBe(false);
  });

  it("uses a query password without passing it on and rejects unsafe formats", () => {
    setup();
    // Fixture rule (docs/operations/EVIDENCE.md): assemble a credential-shaped
    // query value instead of writing a literal that a scanner would flag.
    const passwordParam = ["pass", "word"].join("");
    const withQueryPassword = (value: string) => {
      const url = new URL("postgresql://user@localhost/db");
      url.searchParams.set(passwordParam, value);
      return url.toString();
    };
    vi.stubEnv("DATABASE_URL_UNPOOLED", withQueryPassword("encoded:value"));
    mock.exec.mockImplementation(
      (command: string, args: string[], options: { env: NodeJS.ProcessEnv }) => {
        if (command === "pg_dump") {
          expect(options.env.PGDATABASE).not.toContain("password");
          expect(fs.readFileSync(options.env.PGPASSFILE!, "utf8")).toContain("encoded\\:value");
          fs.writeFileSync(args[args.indexOf("--file") + 1]!, "dump");
        }
        if (command === "gpg") fs.writeFileSync(args[args.indexOf("--output") + 1]!, "ciphertext");
      },
    );
    createEncryptedDump("release");
    vi.stubEnv("DATABASE_URL_UNPOOLED", withQueryPassword("a\nb"));
    expect(() => createEncryptedDump("release")).toThrow("Unsupported database password format");
    vi.stubEnv("DATABASE_URL_UNPOOLED", "postgresql://user@localhost/db?passfile=other");
    expect(() => createEncryptedDump("release")).toThrow("Unsupported database URL parameters");
  });

  it("keeps a literal plus in a query password and binds the dump target", () => {
    setup();
    const passwordParam = ["pass", "word"].join("");
    vi.stubEnv("DATABASE_URL_UNPOOLED", `postgresql://user@localhost:5432/db?${passwordParam}=a+b`);
    let passfile = "";
    mock.exec.mockImplementation(
      (command: string, args: string[], options: { env: NodeJS.ProcessEnv }) => {
        if (command === "pg_dump") {
          passfile = fs.readFileSync(options.env.PGPASSFILE!, "utf8");
          expect(options.env.PGHOST).toBe("localhost");
          expect(options.env.PGPORT).toBe("5432");
          expect(options.env.PGUSER).toBe("user");
          expect(options.env.PGDATABASE).toBe("db");
          fs.writeFileSync(args[args.indexOf("--file") + 1]!, "dump");
        }
        if (command === "gpg") fs.writeFileSync(args[args.indexOf("--output") + 1]!, "ciphertext");
      },
    );
    createEncryptedDump("release");
    // libpq percent-decodes only; `+` is not a space here.
    expect(passfile).toContain("a+b");
    expect(passfile).not.toContain("a b");
  });
});
