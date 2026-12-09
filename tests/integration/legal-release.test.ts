import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { legalDocuments, legalSettings, adminAuditLog } from "@/infrastructure/db/schema";
import { seedLegalDefaults } from "@/modules/compliance/seed";
import {
  publishLegalDocument,
  archiveLegalDocument,
  restoreLegalDocument,
  saveLegalDraft,
  saveLegalIdentity,
} from "@/modules/compliance/editor";
import { readComplianceReport } from "@/modules/compliance/repository";
import { checkLegalCompliance } from "../../scripts/check-legal-compliance";
import { createLegalDatabaseFixture } from "../helpers/legal-database";
import { legalContentFixture, legalIdentityFixture } from "../helpers/legal-fixtures";

function run(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { env, cwd: process.cwd() });
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
    });
    const timer = setTimeout(() => child.kill("SIGKILL"), 90000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}
const owner = { id: randomUUID(), role: "owner" as const, email: "fixture-owner@merchant.test" };
let fixture: Awaited<ReturnType<typeof createLegalDatabaseFixture>>;
let env: NodeJS.ProcessEnv;
let directory: string;

beforeAll(async () => {
  fixture = await createLegalDatabaseFixture();
  await seedLegalDefaults(fixture.connection);
  env = { ...process.env, DATABASE_URL_UNPOOLED: fixture.url };
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "iss126-legal-report-"));
});
afterAll(async () => {
  await fixture?.close();
  if (directory) fs.rmSync(directory, { recursive: true, force: true });
});

describe("ISS-126 real PostgreSQL optimistic concurrency", () => {
  it("allows exactly one of two simultaneous identity writes and one of two document writes", async () => {
    const [settings] = await fixture.connection.select().from(legalSettings);
    const results = await Promise.allSettled([
      saveLegalIdentity(
        owner,
        { expectedRevision: settings!.revision, identity: legalIdentityFixture },
        fixture.connection,
      ),
      saveLegalIdentity(
        owner,
        {
          expectedRevision: settings!.revision,
          identity: { ...legalIdentityFixture, legalName: "Concurrent merchant" },
        },
        fixture.connection,
      ),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({
      reason: { code: "conflict" },
    });
    const [document] = await fixture.connection.select().from(legalDocuments);
    const drafts = await Promise.allSettled(
      ["One draft", "Another draft"].map((title) =>
        saveLegalDraft(
          owner,
          {
            documentId: document!.id,
            expectedVersion: document!.version,
            content: legalContentFixture(title),
          },
          fixture.connection,
        ),
      ),
    );
    expect(drafts.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(drafts.find((result) => result.status === "rejected")).toMatchObject({
      reason: { code: "conflict" },
    });
    expect(await fixture.connection.select().from(adminAuditLog)).toHaveLength(2);
  });
});

it("CAS permits exactly one concurrent archived-to-draft recovery, with one audit and an immutable boundary", async () => {
  const [document] = await fixture.connection.select().from(legalDocuments);
  const archived = await archiveLegalDocument(
    owner,
    { documentId: document!.id, expectedVersion: document!.version },
    fixture.connection,
  );
  const before = await fixture.connection.select().from(adminAuditLog);
  const results = await Promise.allSettled(
    [1, 2].map(() =>
      restoreLegalDocument(
        owner,
        {
          documentId: archived.id,
          expectedVersion: archived.version,
        },
        fixture.connection,
      ),
    ),
  );
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.find((result) => result.status === "rejected")).toMatchObject({
    reason: { code: "conflict" },
  });
  const after = await fixture.connection.select().from(adminAuditLog);
  expect(after).toHaveLength(before.length + 1);
  expect(after.filter((audit) => audit.action === "legal.restore")).toHaveLength(1);
});

describe("ISS-126 real CLI mode fixtures and release propagation", () => {
  it("exits zero for demo drafts and one for the same live fixture, with a report", async () => {
    const report = path.join(directory, "legal.md");
    const args = ["--import", "tsx", "scripts/check-legal-compliance.ts", "--report", report];
    const demo = await run(process.execPath, args, env);
    expect(demo.code, demo.output).toBe(0);
    expect(demo.output).toContain("(warn)");
    await fixture.connection.update(legalSettings).set({ complianceMode: "live" });
    const live = await run(process.execPath, args, env);
    expect(live.code, live.output).toBe(1);
    expect(live.output).toContain("legal-terms-publication (block)");
    expect(fs.readFileSync(report, "utf8")).toContain("## Legal compliance");
    expect(fs.readFileSync(report, "utf8")).toContain("| block | fail |");
    // The same uncached reader and evaluator power owner readiness and the CLI.
    expect(await checkLegalCompliance(env)).toEqual(
      (await readComplianceReport(fixture.connection)).checks,
    );
  });

  it("blocks missing MX fields, placeholders and unreviewed publications, then passes complete reviewed live data", async () => {
    await fixture.connection
      .update(legalSettings)
      .set({ jurisdictionPacks: ["mx"], taxId: "", country: "US" });
    let checks = await checkLegalCompliance(env);
    expect(checks.find((check) => check.check === "en/legal-identity")?.detail).toContain("taxId");
    await fixture.connection.update(legalSettings).set({
      ...legalIdentityFixture,
      jurisdictionPacks: [],
      legalName: "TODO private merchant identity",
    });
    checks = await checkLegalCompliance(env);
    expect(checks.find((check) => check.check === "en/legal-identity")?.status).toBe("fail");
    expect(JSON.stringify(checks)).not.toContain("private merchant identity");
    await fixture.connection.update(legalSettings).set(legalIdentityFixture);
    for (const document of await fixture.connection.select().from(legalDocuments)) {
      const draft = await saveLegalDraft(
        owner,
        {
          documentId: document.id,
          expectedVersion: document.version,
          content: legalContentFixture(),
        },
        fixture.connection,
      );
      await publishLegalDocument(
        owner,
        { documentId: document.id, expectedVersion: draft.version, reviewed: true },
        fixture.connection,
      );
    }
    const ready = await run(
      process.execPath,
      ["--import", "tsx", "scripts/check-legal-compliance.ts"],
      env,
    );
    expect(ready.code, ready.output).toBe(0);
    const [row] = await fixture.connection.select().from(legalDocuments);
    await fixture.connection
      .update(legalDocuments)
      .set({ reviewedBy: null })
      .where(eq(legalDocuments.id, row!.id));
    const unreviewed = await run(
      process.execPath,
      ["--import", "tsx", "scripts/check-legal-compliance.ts"],
      env,
    );
    expect(unreviewed.code, unreviewed.output).toBe(1);
  });

  it("returns BLOCK for unreachable DB or missing settings instead of inventing demo mode", async () => {
    const inaccessible = await run(
      process.execPath,
      ["--import", "tsx", "scripts/check-legal-compliance.ts"],
      { ...env, DATABASE_URL_UNPOOLED: "postgres://localhost:1/unavailable" },
    );
    expect(inaccessible.code).toBe(1);
    expect(inaccessible.output).toContain("(block)");
    // This schema was created exclusively for this fixture; no public data deleted.
    await fixture.connection.delete(legalSettings);
    const missing = await run(
      process.execPath,
      ["--import", "tsx", "scripts/check-legal-compliance.ts"],
      env,
    );
    expect(missing.code).toBe(1);
    expect(missing.output).toContain("Mode unknown");
    await seedLegalDefaults(fixture.connection);
    await fixture.connection.update(legalSettings).set({ complianceMode: "live" });
  });

  it("release-audit writes the legal BLOCK section and exits nonzero; existing gates still execute", async () => {
    // No external requests or real secrets. The local DB deliberately fails the
    // new production TLS contract while still exercising the legal gate.
    // The only database actually read is the direct URL for our local fixture.
    const auditEnv = {
      ...env,
      DATABASE_URL: "postgres://fixture@production.invalid/fixture",
      NEXT_PUBLIC_APP_URL: "https://store.test",
      APP_URL: "https://store.test",
      STRIPE_SECRET_KEY: "",
      CONEKTA_PRIVATE_KEY: "",
      CRON_SECRET: randomUUID(),
      S3_ACCESS_KEY_ID: randomUUID(),
      S3_SECRET_ACCESS_KEY: randomUUID(),
      S3_ENDPOINT: "https://storage.test",
      // ISS-211: production email needs a transport that delivers.
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_fixture_key",
      // ISS-127: verified sender, contact destination, unsubscribe signing.
      EMAIL_FROM: "Store <orders@store.test>",
      CONTACT_EMAIL: "support@store.test",
      UNSUBSCRIBE_SECRET: "fixture-unsubscribe-secret-value",
      SMTP_HOST: "smtp.test",
      RELEASE_AUDIT_SKIP_VERIFY: "1",
      RELEASE_AUDIT_SKIP_DB_CHECK: "1",
    };
    await fixture.connection.update(legalSettings).set({ complianceMode: "demo" });
    const passing = await run("bash", ["scripts/release-audit.sh"], auditEnv);
    expect(passing.code, passing.output).toBe(1);
    const demoReport = fs.readFileSync("reports/release-audit.md", "utf8");
    expect(demoReport).toContain("database-verified-tls | block | fail");
    expect(demoReport).toContain("en/legal-identity | warn | fail");
    expect(demoReport).not.toContain("en/legal-identity | block | fail");
    // Change only DB mode: the same legal result must become a BLOCK.
    await fixture.connection.update(legalSettings).set({ complianceMode: "live" });
    const result = await run("bash", ["scripts/release-audit.sh"], auditEnv);
    expect(result.code, result.output).toBe(1);
    const report = fs.readFileSync("reports/release-audit.md", "utf8");
    expect(report).toContain("## Legal compliance");
    expect(report).toContain("en/legal-identity | block | fail");
    expect(report).toContain("**FAILED**");
    // Skipping the migration DB count must not skip legal checks.
    for (const title of [
      "Environment contract",
      "Security smoke",
      "Migration safety",
      "Verification debt",
      "Legal compliance",
    ])
      expect(result.output).toContain(title);
  }, 90000);
});

it("preflight legal reads still work on schema 0007 before the additive revision migration", async () => {
  // Only our guarded disposable schema; never a production/public table.
  await fixture.client`alter table legal_settings drop column revision`;
  await fixture.client`update legal_settings set compliance_mode = 'demo'`;
  const checks = await checkLegalCompliance(env);
  expect(checks.find((check) => check.check === "en/legal-database")?.status).toBe("pass");
  expect(checks.find((check) => check.check === "en/legal-settings")?.status).toBe("pass");
  expect(checks.some((check) => check.status === "fail" && check.severity === "block")).toBe(false);
});
