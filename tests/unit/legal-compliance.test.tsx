import React from "react";
import fs from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { buildLegalBundle } from "@/modules/compliance/bundle";
import { getDefaultLegalDocuments } from "@/modules/compliance/registry";
import { evaluateCompliance } from "@/modules/compliance/readiness";
import { evaluateComplianceReport } from "@/modules/compliance/report";
import { requireCheckoutConsent, resolveCheckoutConsent } from "@/modules/compliance/consent";
import {
  invalidIdentityFields,
  DocumentDraftSchema,
  DocumentPublishSchema,
  LegalIdentitySchema,
} from "@/modules/compliance/validation";
import { resolveLegalIdentity } from "@/modules/compliance/identity";
import { LEGAL_DOCUMENT_KEYS, LEGAL_LOCALES } from "@/modules/compliance/types";
import { mxPack, MX_REQUIRED_FIELDS } from "@/modules/compliance/packs/mx";
import { LegalConsent } from "@/components/consent/legal-consent";
import { StatutoryIdentity } from "@/components/compliance/statutory-identity";
import { checkLegalCompliance } from "../../scripts/check-legal-compliance";
import { isBlockingFailure, renderReportSection } from "../../scripts/release-audit/types";
import { legalContentFixture, legalIdentityFixture } from "../helpers/legal-fixtures";

function readyBundle(locale: "en" | "es-MX" = "en") {
  const bundle = buildLegalBundle({
    locale,
    settings: { ...legalIdentityFixture, complianceMode: "live", jurisdictionPacks: ["mx"] },
    databaseAvailable: true,
  });
  for (const key of LEGAL_DOCUMENT_KEYS)
    Object.assign(bundle.documents[key], legalContentFixture(), {
      source: "database",
      status: "published",
      publishedSnapshot: true,
      lastReviewedAt: "2026-12-03T00:00:00Z",
      reviewedBy: "reviewer",
      version: 7,
    });
  return bundle;
}

describe("ISS-126 Mexico pack and shared identity validation", () => {
  it.each(LEGAL_LOCALES)("adds marked drafts in %s and preserves base-only keys", (locale) => {
    const mx = getDefaultLegalDocuments(locale, ["mx"]);
    for (const key of ["privacy", "privacy-simplified", "terms", "refunds", "cookies"] as const) {
      expect(mx[key].pack).toBe("mx");
      expect(mx[key].sections[0]?.title).toContain("DRAFT — REQUIRES LEGAL REVIEW");
      expect(mx[key].status).toBe("draft");
      expect(mx[key].requiredIdentityFields).toEqual(MX_REQUIRED_FIELDS);
    }
    expect(mx.shipping.pack).toBe("base");
    expect(mx.accessibility.pack).toBe("base");
    expect(getDefaultLegalDocuments(locale).privacy.pack).toBe("base");
  });

  it("contains the requested privacy, consumer, booking and cookie review topics", () => {
    const copy = JSON.stringify(mxPack.documents["es-MX"]);
    for (const topic of [
      "sensibles",
      "ARCO",
      "Secretaría Anticorrupción y Buen Gobierno",
      "76 Bis",
      "recurrentes",
      "cinco días hábiles",
      "PROFECO",
      "24 horas",
      "10 minutos",
      "cookies",
    ])
      expect(copy).toContain(topic);
    expect(copy).not.toContain("INAI");
    // Current reschedule implementation has no cutoff/availability enforcement.
    expect(copy).toContain("no aplica automáticamente el corte configurable");
  });

  it.each([
    "taxId",
    "country",
    "postalCode",
    "arcoEmail",
    "consumerAuthority",
    "consumerAuthorityUrl",
  ] as const)("blocks missing MX %s in the shared evaluator", (field) => {
    const bundle = readyBundle();
    bundle.identity[field] = "";
    expect(invalidIdentityFields(bundle.identity, ["mx"])).toContain(field);
    expect(evaluateCompliance(bundle).canRelease).toBe(false);
  });

  it("validates RFC, Mexican address, contact and safe HTTP URLs rather than just nonempty strings", () => {
    const good = resolveLegalIdentity(legalIdentityFixture);
    expect(invalidIdentityFields(good, ["mx"])).toEqual([]);
    const invalid = invalidIdentityFields(
      {
        ...good,
        taxId: "not-an-rfc",
        country: "US",
        postalCode: "x",
        phone: "call me",
        contactEmail: "not-email",
        website: "javascript:alert(1)",
      },
      ["mx"],
    );
    expect(invalid).toEqual(
      expect.arrayContaining([
        "taxId",
        "country",
        "postalCode",
        "phone",
        "contactEmail",
        "website",
      ]),
    );
    expect(
      LegalIdentitySchema.safeParse({ ...legalIdentityFixture, website: "javascript:alert(1)" })
        .success,
    ).toBe(false);
  });

  it("rejects overlong copy, duplicate section IDs and missing explicit review", () => {
    const input = {
      documentId: "00000000-0000-4000-8000-000000000126",
      expectedVersion: 1,
      content: legalContentFixture(),
    };
    expect(DocumentDraftSchema.safeParse(input).success).toBe(true);
    expect(
      DocumentDraftSchema.safeParse({
        ...input,
        content: { ...input.content, title: "a".repeat(256) },
      }).success,
    ).toBe(false);
    expect(
      DocumentDraftSchema.safeParse({
        ...input,
        content: {
          ...input.content,
          sections: [...input.content.sections, ...input.content.sections],
        },
      }).success,
    ).toBe(false);
    expect(DocumentPublishSchema.safeParse(input).success).toBe(false);
    expect(DocumentPublishSchema.safeParse({ ...input, reviewed: false }).success).toBe(false);
    expect(DocumentPublishSchema.safeParse({ ...input, reviewed: true }).success).toBe(true);
  });
});

describe("ISS-126 consent, mode and publication rules", () => {
  it.each([
    {},
    { acceptTerms: true },
    { acceptTerms: true, acceptPrivacy: false },
    { acceptTerms: "true", acceptPrivacy: "on" },
  ])("requires both literal server-validated acceptances: %j", (input) => {
    expect(() => requireCheckoutConsent(input)).toThrow("acceptance");
  });
  it("strips client versions and resolves current IDs from the active bundle", () => {
    expect(
      requireCheckoutConsent({ acceptTerms: true, acceptPrivacy: true, privacyVersion: "forged" }),
    ).toEqual({ acceptTerms: true, acceptPrivacy: true });
    const bundle = readyBundle("es-MX");
    const now = new Date();
    expect(resolveCheckoutConsent(bundle, now)).toEqual({
      privacyVersion: "mx/privacy/es-MX@7",
      termsVersion: "mx/terms/es-MX@7",
      consentAcceptedAt: now,
    });
    bundle.documents.privacy.version = 8;
    expect(resolveCheckoutConsent(bundle).privacyVersion).toBe("mx/privacy/es-MX@8");
  });
  it.each(["unreviewed", "draft", "snapshot", "placeholder"])(
    "fails closed for live %s",
    (scenario) => {
      const bundle = readyBundle();
      if (scenario === "unreviewed") bundle.documents.privacy.reviewedBy = null;
      if (scenario === "draft") bundle.documents.privacy.status = "draft";
      if (scenario === "snapshot") bundle.documents.privacy.publishedSnapshot = false;
      if (scenario === "placeholder") bundle.identity.legalName = "TODO private identity";
      expect(() => resolveCheckoutConsent(bundle)).toThrow("unavailable");
    },
  );
  it("allows known demo but marks its order versions; missing settings never implies demo", () => {
    const demo = buildLegalBundle({
      locale: "en",
      settings: { complianceMode: "demo", jurisdictionPacks: [] },
      databaseAvailable: true,
    });
    expect(evaluateCompliance(demo)).toMatchObject({ ready: false, canRelease: true });
    expect(resolveCheckoutConsent(demo).termsVersion).toBe("demo:base/terms/en@1");
    for (const databaseAvailable of [true, false]) {
      const unknown = buildLegalBundle({ locale: "en", databaseAvailable });
      expect(evaluateCompliance(unknown).canRelease).toBe(false);
      expect(() => resolveCheckoutConsent(unknown)).toThrow("unavailable");
    }
  });
  it.each(["production", "", null])(
    "blocks an unknown runtime mode (%j), even with reviewed copy",
    (mode) => {
      // Deliberately simulate untyped/corrupt stored data; only literal demo may warn.
      const bundle = readyBundle();
      Object.assign(bundle, { mode });
      expect(evaluateCompliance(bundle)).toMatchObject({ ready: false, canRelease: false });
      expect(
        evaluateCompliance(bundle).checks.find((check) => check.check === "legal-mode"),
      ).toMatchObject({ severity: "block", status: "fail" });
      expect(() => resolveCheckoutConsent(bundle)).toThrow("unavailable");
    },
  );
  it("does not coerce a present settings row with null mode into demo", () => {
    const settings = { complianceMode: "live" as const, jurisdictionPacks: [] };
    Object.assign(settings, { complianceMode: null });
    const bundle = buildLegalBundle({ locale: "en", settings, databaseAvailable: true });
    expect(evaluateCompliance(bundle).canRelease).toBe(false);
  });
  it("requires a matching immutable snapshot, not merely a published row", () => {
    const date = new Date();
    const row = {
      id: "fixture",
      documentKey: "privacy",
      pack: "base",
      locale: "en",
      version: 3,
      status: "published" as const,
      ...legalContentFixture(),
      requiredIdentityFields: [],
      updatedAt: date,
      lastReviewedAt: date,
      reviewedBy: "owner",
    };
    const snapshot = { ...row, documentId: row.id, createdAt: date, reviewedAt: date };
    const input = {
      locale: "en",
      settings: { ...legalIdentityFixture, complianceMode: "live" as const, jurisdictionPacks: [] },
      databaseAvailable: true,
      documents: [row],
    };
    expect(buildLegalBundle(input).documents.privacy.publishedSnapshot).toBe(false);
    expect(
      buildLegalBundle({ ...input, publishedVersions: [snapshot] }).documents.privacy
        .publishedSnapshot,
    ).toBe(true);
    expect(
      buildLegalBundle({
        ...input,
        publishedVersions: [{ ...snapshot, title: "different content" }],
      }).documents.privacy.publicationMismatch,
    ).toBe(true);
  });
});

describe("ISS-126 dashboard / CLI parity and integration wiring", () => {
  it("projects the exact evaluator results for both locales into the dashboard and audit", () => {
    const bundles = [readyBundle("en"), readyBundle("es-MX")];
    bundles[1]!.documents.terms.status = "draft";
    const report = evaluateComplianceReport(bundles);
    const expected = bundles.flatMap((bundle) =>
      evaluateCompliance(bundle).checks.map((check) => ({
        ...check,
        check: `${bundle.locale}/${check.check}`,
      })),
    );
    expect(report.checks).toEqual(expected);
    expect(isBlockingFailure(report.checks)).toBe(!report.canRelease);
    expect(renderReportSection("Legal compliance", report.checks)).toContain(
      "es-MX/legal-terms-publication | block | fail",
    );
    for (const path of [
      "src/app/[locale]/admin/compliance/page.tsx",
      "src/app/[locale]/admin/settings/legal/page.tsx",
      "scripts/check-legal-compliance.ts",
    ])
      expect(fs.readFileSync(path, "utf8")).toContain("readComplianceReport");
  });
  it("does not silently use a local or pooled database", async () => {
    for (const env of [{}, { DATABASE_URL_UNPOOLED: "postgres://app@host-pooler/db" }]) {
      expect(isBlockingFailure(await checkLegalCompliance(env))).toBe(true);
    }
  });
  it("wires real readiness into audit and pre/post-migration release steps", () => {
    expect(fs.readFileSync("scripts/release-audit.sh", "utf8")).toContain(
      'run_checker "Legal compliance" "check-legal-compliance.ts"',
    );
    const preflight = fs.readFileSync("scripts/deploy/preflight.ts", "utf8");
    expect(preflight).toContain("await checkPreflightLegal(root, env, plan)");
    expect(fs.readFileSync("scripts/deploy/legal-preflight.ts", "utf8")).toContain(
      "return checkLegalCompliance(env)",
    );
    expect(preflight).not.toContain("legal seed/checker configured");
    const workflow = fs.readFileSync(".github/workflows/release.yml", "utf8");
    expect(workflow.indexOf("check-legal-compliance.ts --report")).toBeLessThan(
      workflow.indexOf("- name: Deploy exact SHA"),
    );
  });
  it("renders unchecked required consent controls and safe Mexico identity links", () => {
    const html = renderToStaticMarkup(
      <LegalConsent locale="es-MX" termsLabel="Terms" privacyLabel="Privacy" />,
    );
    expect(html).toContain('name="acceptTerms"');
    expect(html).toContain('name="acceptPrivacy"');
    expect(html).toContain('href="/es-MX/privacy"');
    expect(html).not.toContain("checked=");
    expect(html.match(/required=""/g)).toHaveLength(2);
    const identity = {
      ...resolveLegalIdentity(legalIdentityFixture),
      website: "javascript:alert(1)",
      legalName: "<script>bad()</script>",
    };
    const footer = renderToStaticMarkup(
      <StatutoryIdentity identity={identity} label="Identity" pending="Pending" />,
    );
    expect(footer).not.toContain("<script>");
    expect(footer).not.toContain('href="javascript:');
    expect(footer).toContain("CME010101AB1");
    expect(footer).toContain("PROFECO");
  });
});
