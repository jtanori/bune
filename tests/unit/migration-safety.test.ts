import { describe, expect, it } from "vitest";
import {
  checkMigrationPhases,
  findDestructiveOps,
  hasAllowDestructive,
  parseMigrationPhase,
  scanDestructiveOps,
  type MigrationSqlFile,
} from "../../scripts/check-migration-safety";

function file(name: string, content: string): MigrationSqlFile {
  return { name, content };
}

describe("Unit: migration phase annotations (DBM-AC-06)", () => {
  it("parses expand, contract, and missing phase markers", () => {
    expect(parseMigrationPhase("-- migration-phase: expand\ncreate table a ();")).toBe("expand");
    expect(parseMigrationPhase("-- migration-phase: contract\ndrop table a;")).toBe("contract");
    expect(parseMigrationPhase("-- MIGRATION-PHASE: CONTRACT")).toBe("contract");
    expect(parseMigrationPhase("create table a ();")).toBeNull();
  });

  it("requires a reason after allow-destructive", () => {
    expect(hasAllowDestructive("-- allow-destructive: intentional rebuild")).toBe(true);
    expect(hasAllowDestructive("-- allow-destructive:")).toBe(false);
    expect(hasAllowDestructive("-- allow-destructive")).toBe(false);
  });
});

describe("Unit: destructive operation detection (DBM-AC-06)", () => {
  it("detects every destructive/blocking statement class", () => {
    const cases: Array<[string, string[]]> = [
      ["DROP TABLE users;", ["DROP TABLE"]],
      ["TRUNCATE users;", ["TRUNCATE"]],
      ["DELETE FROM users;", ["DELETE FROM"]],
      ["ALTER TABLE users DROP COLUMN name;", ["DROP COLUMN"]],
      ["ALTER TABLE users RENAME COLUMN a TO b;", ["RENAME COLUMN"]],
      ["ALTER TABLE users ALTER COLUMN age TYPE bigint;", ["ALTER COLUMN TYPE"]],
      ["ALTER TABLE users ALTER COLUMN email SET NOT NULL;", ["SET NOT NULL"]],
      ["ALTER TABLE users DROP CONSTRAINT users_email_key;", ["DROP CONSTRAINT"]],
    ];

    for (const [sql, expected] of cases) {
      expect(findDestructiveOps(sql)).toEqual(expected);
    }
  });

  it("ignores destructive words that only appear in comments", () => {
    expect(findDestructiveOps("-- DROP TABLE users is intentionally not here\nselect 1;")).toEqual(
      [],
    );
    expect(findDestructiveOps("/* TRUNCATE users */\nselect 1;")).toEqual([]);
  });

  it("accepts a standalone append-only trigger but still detects actual truncation", () => {
    const guard =
      'CREATE TRIGGER "history_guard" BEFORE TRUNCATE ON "history" FOR EACH STATEMENT EXECUTE FUNCTION "reject_mutation"();';
    expect(findDestructiveOps(guard)).toEqual([]);
    expect(
      scanDestructiveOps([file("0007_history.sql", `-- migration-phase: expand\n${guard}`)]).status,
    ).toBe("pass");
    for (const separator of ["\n", "\n--> statement-breakpoint\n"]) {
      expect(findDestructiveOps(`${guard}${separator}TRUNCATE history;`)).toContain("TRUNCATE");
      expect(
        scanDestructiveOps([
          file(
            "0007_history.sql",
            `-- migration-phase: expand\n${guard}${separator}TRUNCATE history;`,
          ),
        ]).status,
      ).toBe("fail");
    }
    expect(
      findDestructiveOps(
        `CREATE FUNCTION bad() RETURNS void AS $$ BEGIN TRUNCATE history; END $$ LANGUAGE plpgsql;`,
      ),
    ).toContain("TRUNCATE");
  });

  it("pairs an ALTER TABLE with its own statement, not a later one", () => {
    const content = [
      "ALTER TABLE users ADD COLUMN nickname text;",
      "--> statement-breakpoint",
      "DROP TABLE legacy_users;",
    ].join("\n");

    const ops = findDestructiveOps(content);
    expect(ops).toContain("DROP TABLE");
    expect(ops).not.toContain("DROP COLUMN");
  });

  it("does not treat ALTER COLUMN as a type change without TYPE", () => {
    expect(findDestructiveOps("ALTER TABLE users ALTER COLUMN email SET DEFAULT '';")).toEqual([]);
  });
});

describe("Unit: destructive statements require contract + allow (DBM-AC-06)", () => {
  const destructive = "DROP TABLE users;";

  it("fails a destructive statement with no phase marker", () => {
    const result = scanDestructiveOps([file("0006_new.sql", destructive)]);
    expect(result.status).toBe("fail");
    expect(result.detail).toContain("migration-phase: contract");
  });

  it("fails a destructive statement in an expand migration", () => {
    const result = scanDestructiveOps([
      file(
        "0006_new.sql",
        `-- migration-phase: expand\n-- allow-destructive: cleanup\n${destructive}`,
      ),
    ]);
    expect(result.status).toBe("fail");
    expect(result.detail).toContain("migration-phase: contract");
  });

  it("fails a contract migration without an allow-destructive reason", () => {
    const result = scanDestructiveOps([
      file("0006_new.sql", `-- migration-phase: contract\n${destructive}`),
    ]);
    expect(result.status).toBe("fail");
    expect(result.detail).toContain("allow-destructive");
  });

  it("passes contract + allow-destructive", () => {
    const result = scanDestructiveOps([
      file(
        "0006_new.sql",
        `-- migration-phase: contract\n-- allow-destructive: intentional rebuild\n${destructive}`,
      ),
    ]);
    expect(result.status).toBe("pass");
  });

  it("passes a clean expand migration", () => {
    const result = scanDestructiveOps([
      file(
        "0006_new.sql",
        "-- migration-phase: expand\nALTER TABLE users ADD COLUMN nickname text;",
      ),
    ]);
    expect(result.status).toBe("pass");
  });
});

describe("Unit: new migrations declare a phase (DBM-AC-06)", () => {
  it("grandfathers the frozen legacy migrations", () => {
    expect(checkMigrationPhases([file("0005_stormy_loa.sql", "create table a ();")]).status).toBe(
      "pass",
    );
  });

  it("fails a new migration without a phase marker", () => {
    const result = checkMigrationPhases([file("0006_new.sql", "alter table a add column b int;")]);
    expect(result.status).toBe("fail");
    expect(result.detail).toContain("0006_new.sql");
  });

  it("passes a new migration with a phase marker", () => {
    expect(
      checkMigrationPhases([
        file("0006_new.sql", "-- migration-phase: expand\nalter table a add column b int;"),
      ]).status,
    ).toBe("pass");
  });
});
