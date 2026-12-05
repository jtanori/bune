import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { buildLegalBundle } from "@/modules/compliance/bundle";
import { getDefaultLegalDocument } from "@/modules/compliance/registry";
import { LegalDocumentView, type LegalLabels } from "@/components/sections/legal-document-view";
import { clearCommerceScreens, registerCommerceScreen } from "@/themes/screen-registry";

const labels: LegalLabels = {
  lastUpdated: "Last updated",
  onThisPage: "On this page",
  version: "Version",
  draftNotice: "DRAFT — REQUIRES LEGAL REVIEW",
  draftExplanation: "Review before publishing.",
};

afterEach(clearCommerceScreens);

describe("safe public legal rendering (LEG-AC-04/05/07/11)", () => {
  it.each(["demo", "live"] as const)("shows the banner for code fallback in %s mode", (mode) => {
    const bundle = buildLegalBundle({
      locale: "en",
      settings: { complianceMode: mode, jurisdictionPacks: [] },
      databaseAvailable: false,
    });
    const html = renderToStaticMarkup(
      <LegalDocumentView bundle={bundle} documentKey="privacy" labels={labels} />,
    );
    expect(html).toContain('data-testid="legal-draft-banner"');
    expect(html).toContain("DRAFT — REQUIRES LEGAL REVIEW");
    expect(html).not.toContain("{{");
    expect(html).toContain('dateTime="2026-12-03T00:00:00.000Z"');
  });

  it("hides the banner only for a live published database version", () => {
    const reviewedAt = new Date("2026-11-21T15:25:00.000Z");
    const document = {
      ...getDefaultLegalDocument("privacy", "en"),
      id: "rendering-publication",
      status: "published" as const,
      version: 8,
      updatedAt: reviewedAt,
      lastReviewedAt: reviewedAt,
      reviewedBy: "reviewed-owner",
      sections: [{ id: "notice", title: "Reviewed", body: "Reviewed policy." }],
    };
    const bundle = buildLegalBundle({
      locale: "en",
      settings: { complianceMode: "live", jurisdictionPacks: [] },
      databaseAvailable: true,
      documents: [document],
      publishedVersions: [
        { ...document, documentId: document.id, createdAt: reviewedAt, reviewedAt },
      ],
    });
    const render = () =>
      renderToStaticMarkup(
        <LegalDocumentView bundle={bundle} documentKey="privacy" labels={labels} />,
      );
    expect(render()).not.toContain('data-testid="legal-draft-banner"');
    expect(render()).toContain('dateTime="2026-11-21T15:25:00.000Z"');
    expect(render()).toContain("base/privacy/en@8");
    bundle.mode = "demo";
    expect(render()).toContain('data-testid="legal-draft-banner"');
  });

  it("escapes stored markup and identity instead of evaluating HTML", () => {
    const bundle = buildLegalBundle({ locale: "en", databaseAvailable: true });
    bundle.identity.legalName = '<img src=x onerror="alert(1)">';
    bundle.documents.privacy.sections = [
      {
        id: "safe",
        title: "<script>alert(1)</script>",
        body: "Merchant: {{legalName}} <script>alert(2)</script>",
      },
    ];
    const html = renderToStaticMarkup(
      <LegalDocumentView bundle={bundle} documentKey="privacy" labels={labels} />,
    );
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
  });

  it("keeps the warning even when a screen pack replaces the document layout", () => {
    registerCommerceScreen("PrivacyScreen", () => <h1>Custom privacy screen</h1>);
    const bundle = buildLegalBundle({ locale: "en", databaseAvailable: true });
    const html = renderToStaticMarkup(
      <LegalDocumentView bundle={bundle} documentKey="privacy" labels={labels} />,
    );
    expect(html).toContain("Custom privacy screen");
    expect(html).toContain('data-testid="legal-draft-banner"');
  });
});
