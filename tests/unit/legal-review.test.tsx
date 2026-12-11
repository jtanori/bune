import React from "react";
import fs from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildLegalBundle,
  needsDraftBanner,
  type StoredLegalDocument,
  type StoredLegalVersion,
} from "@/modules/compliance/bundle";
import { getDefaultLegalDocument } from "@/modules/compliance/registry";
import { evaluateCompliance } from "@/modules/compliance/readiness";
import { statutoryIdentityState } from "@/modules/compliance/identity";
import { LegalConsent } from "@/components/consent/legal-consent";
import { LegalDocumentView } from "@/components/sections/legal-document-view";
import { LEGAL_SMOKE_PATHS } from "../../scripts/deploy/smoke";
import { legalContentFixture, legalIdentityFixture } from "../helpers/legal-fixtures";

const date = new Date("2026-12-03T12:00:00Z");
const row: StoredLegalDocument = {
  ...getDefaultLegalDocument("privacy", "en"),
  ...legalContentFixture("Reviewed policy"),
  id: "review-fixture",
  version: 3,
  status: "published",
  updatedAt: date,
  lastReviewedAt: date,
  reviewedBy: "owner",
};
const publication: StoredLegalVersion = {
  ...row,
  documentId: row.id,
  createdAt: date,
  reviewedAt: date,
};
const input = {
  locale: "en",
  settings: { ...legalIdentityFixture, complianceMode: "live" as const, jurisdictionPacks: [] },
  databaseAvailable: true,
};

describe("PR72 live publication integrity", () => {
  it("shows a marked draft instead of an unproven published row", () => {
    const bundle = buildLegalBundle({ ...input, documents: [row] });
    expect(bundle.documents.privacy).toMatchObject({
      source: "fallback",
      status: "draft",
      publicationMismatch: true,
    });
    expect(needsDraftBanner(bundle, bundle.documents.privacy)).toBe(true);
    expect(evaluateCompliance(bundle).canRelease).toBe(false);
  });
  it.each(["copy", "reviewer", "date"])(
    "uses immutable history, warns and blocks when published row %s is changed",
    (field) => {
      const tampered = { ...row };
      if (field === "copy") tampered.title = "UNREVIEWED DATABASE EDIT";
      if (field === "reviewer") tampered.reviewedBy = null;
      if (field === "date") tampered.lastReviewedAt = new Date(0);
      const bundle = buildLegalBundle({
        ...input,
        documents: [tampered],
        publishedVersions: [publication],
      });
      expect(bundle.documents.privacy).toMatchObject({
        title: "Reviewed policy",
        publishedSnapshot: true,
        publicationMismatch: true,
      });
      expect(
        evaluateCompliance(bundle).checks.find(
          (check) => check.check === "legal-privacy-publication",
        )?.status,
      ).toBe("fail");
      const html = renderToStaticMarkup(
        <LegalDocumentView
          bundle={bundle}
          documentKey="privacy"
          labels={{
            lastUpdated: "Updated",
            onThisPage: "Contents",
            version: "Version",
            draftNotice: "Draft",
            draftExplanation: "Review required",
            integrityNotice: "Publication integrity warning",
            integrityExplanation: "New checkout blocked",
          }}
        />,
      );
      expect(html).not.toContain("UNREVIEWED DATABASE EDIT");
      expect(html).toContain("Publication integrity warning");
      expect(html).toContain('data-testid="legal-draft-banner"');
    },
  );
  it("never treats unreviewed history as the safe live fallback", () => {
    const bundle = buildLegalBundle({
      ...input,
      documents: [{ ...row, status: "draft" }],
      publishedVersions: [{ ...publication, reviewedBy: null }],
    });
    expect(bundle.documents.privacy.source).toBe("fallback");
  });
  it("keeps archive boundaries effective through restore/draft edits until a newer reviewed publication", () => {
    const archived: StoredLegalVersion = {
      ...publication,
      status: "archived",
      version: 4,
      reviewedBy: null,
      reviewedAt: null,
    };
    const draft = buildLegalBundle({
      ...input,
      documents: [{ ...row, status: "draft", version: 5 }],
      publishedVersions: [publication, archived],
    });
    expect(draft.documents.privacy.source).toBe("fallback");
    const restored = buildLegalBundle({
      ...input,
      documents: [{ ...row, version: 6 }],
      publishedVersions: [publication, archived, { ...publication, version: 6 }],
    });
    expect(restored.documents.privacy).toMatchObject({
      version: 6,
      publishedSnapshot: true,
      publicationMismatch: false,
    });
    expect(needsDraftBanner(restored, restored.documents.privacy)).toBe(false);
  });
});

describe("PR72 operability and consent presentation", () => {
  it("keeps statutory disclosure visible with pending values on a cold-start outage or missing settings", () => {
    for (const databaseAvailable of [true, false]) {
      const bundle = buildLegalBundle({
        locale: "en",
        databaseAvailable,
        fallbackIdentity: legalIdentityFixture,
      });
      const state = statutoryIdentityState(bundle);
      expect(state).toMatchObject({ visible: true, unavailable: true });
      expect(Object.values(state.identity).every((value) => value === "")).toBe(true);
    }
    const base = buildLegalBundle(input);
    expect(statutoryIdentityState(base).visible).toBe(false);
    base.jurisdictionPacks = ["mx"];
    expect(statutoryIdentityState(base)).toMatchObject({ visible: true, unavailable: false });
  });
  it("does not present demo brand fallbacks as statutory identity", () => {
    const fallbackIdentity = {
      legalName: "Bune.mx",
      tradeName: "Bune.mx",
      addressLine1: "México",
      contactEmail: "contacto@bune.mx",
      phone: "+526381281004",
    };
    const demoEnabled = buildLegalBundle({
      locale: "en",
      settings: { complianceMode: "demo", jurisdictionPacks: ["mx"] },
      fallbackIdentity,
      databaseAvailable: true,
    });
    const state = statutoryIdentityState(demoEnabled);
    // Incomplete demo identity is not an outage, and MX is enabled.
    expect(state).toMatchObject({ visible: true, unavailable: false });
    expect(state.identity.legalName).toBe("");
    expect(state.identity.addressLine1).toBe("");
    expect(state.identity.contactEmail).toBe("");
    expect(state.identity.phone).toBe("");

    // A known jurisdiction selection still hides the block when MX is disabled.
    const demoDisabled = buildLegalBundle({
      locale: "en",
      settings: { complianceMode: "demo", jurisdictionPacks: [] },
      fallbackIdentity,
      databaseAvailable: true,
    });
    expect(statutoryIdentityState(demoDisabled).visible).toBe(false);
  });
  it("keeps owner-configured statutory fields while suppressing only fallbacks", () => {
    const bundle = buildLegalBundle({
      locale: "en",
      settings: {
        complianceMode: "demo",
        jurisdictionPacks: ["mx"],
        legalName: "Bune Technologies SA de CV",
        addressLine1: "Av. Reforma 1",
        contactEmail: "legal@bune.mx",
      },
      fallbackIdentity: {
        legalName: "Bune.mx",
        tradeName: "Bune.mx",
        addressLine1: "México",
        contactEmail: "contacto@bune.mx",
      },
      databaseAvailable: true,
    });
    const state = statutoryIdentityState(bundle);
    expect(state.unavailable).toBe(false);
    expect(state.identity.legalName).toBe("Bune Technologies SA de CV");
    expect(state.identity.address).toBe("Av. Reforma 1");
    expect(state.identity.contactEmail).toBe("legal@bune.mx");
    // Trade name was never configured; the brand fallback must not leak.
    expect(state.identity.tradeName).toBe("");
  });
  it("renders policy links outside labels with associated checkbox descriptions", () => {
    const html = renderToStaticMarkup(
      <LegalConsent
        locale="en"
        termsLabel="Accept terms"
        privacyLabel="Accept privacy"
        termsLinkLabel="Read terms"
        privacyLinkLabel="Read privacy"
      />,
    );
    const labels = html.match(/<label\b[^>]*>[\s\S]*?<\/label>/g)!;
    expect(labels).toHaveLength(2);
    expect(labels.every((label) => !label.includes("<a "))).toBe(true);
    expect(html).toContain('aria-describedby="checkout-legal-terms-link"');
    expect(html).toContain('id="checkout-legal-terms-link"');
    expect(html).not.toContain("checked=");
  });
  it("always smoke-tests all six public legal routes in both locales and preserves backup ordering", () => {
    expect(LEGAL_SMOKE_PATHS).toHaveLength(12);
    for (const locale of ["en", "es-MX"])
      for (const key of ["privacy", "terms", "cookies", "shipping", "refunds", "accessibility"]) {
        expect(LEGAL_SMOKE_PATHS).toContain(`/${locale}/${key}`);
      }
    const workflow = fs.readFileSync(".github/workflows/release.yml", "utf8");
    expect(workflow).not.toContain("LEGAL_ROUTES_ENABLED");
    expect(fs.readFileSync("scripts/deploy/smoke.ts", "utf8")).not.toContain(
      "LEGAL_ROUTES_ENABLED",
    );
    const stages = [
      "- name: Preflight",
      "- name: Backup before migration or app-first release",
      "- name: Apply pending migrations",
      "- name: Legal seed",
      "- name: Legal compliance gate (post-migration)",
      "- name: Deploy exact SHA to Vercel",
    ];
    const positions = stages.map((stage) => workflow.indexOf(stage));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });
});
