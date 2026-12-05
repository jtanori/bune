import { describe, expect, it } from "vitest";
import { getDefaultLegalDocument, getDefaultLegalDocuments } from "@/modules/compliance/registry";
import { basePack } from "@/modules/compliance/packs/base";
import { LEGAL_DOCUMENT_KEYS, LEGAL_LOCALES, type LegalPack } from "@/modules/compliance/types";
import {
  buildLegalBundle,
  needsDraftBanner,
  type StoredLegalDocument,
} from "@/modules/compliance/bundle";
import { getCurrentLegalVersions } from "@/modules/compliance/versions";

function stored(overrides: Partial<StoredLegalDocument> = {}): StoredLegalDocument {
  return {
    ...getDefaultLegalDocument("privacy", "en"),
    id: "test-document",
    updatedAt: new Date("2026-12-01T12:00:00Z"),
    lastReviewedAt: null,
    reviewedBy: null,
    title: "Owner-edited privacy notice",
    ...overrides,
  };
}

describe("legal registry (LEG-AC-02/07)", () => {
  it.each(LEGAL_LOCALES)("contains seven draft templates in %s", (locale) => {
    const documents = getDefaultLegalDocuments(locale);
    expect(Object.keys(documents)).toEqual([...LEGAL_DOCUMENT_KEYS]);
    for (const document of Object.values(documents)) {
      expect(document.locale).toBe(locale);
      expect(document.pack).toBe("base");
      expect(document.status).toBe("draft");
      expect(document.sections[0]?.title).toContain("DRAFT — REQUIRES LEGAL REVIEW");
    }
  });

  it("uses localized, not English fallback, copy for es-MX", () => {
    expect(getDefaultLegalDocument("refunds", "es-MX").title).toContain("Reembolsos");
    expect(getDefaultLegalDocument("privacy-simplified", "es-MX").title).toContain("Simplificado");
  });

  it("applies a keyed copy override only to the specified document/pack/locale", () => {
    const overrides = { refunds: { base: { en: { title: "Custom returns" } } } };
    expect(getDefaultLegalDocument("refunds", "en", [], overrides).title).toBe("Custom returns");
    expect(getDefaultLegalDocument("refunds", "es-MX", [], overrides).title).not.toBe(
      "Custom returns",
    );
    expect(getDefaultLegalDocument("privacy", "en", [], overrides).title).toBe("Privacy Policy");
    expect(getDefaultLegalDocument("refunds", "en", [], overrides).status).toBe("draft");
  });

  it("layers an enabled pack per key while base remains available", () => {
    const pack: LegalPack = {
      ...basePack,
      id: "test-pack",
      documents: {
        en: { privacy: { ...basePack.documents.en.privacy!, title: "Pack privacy" } },
        "es-MX": {},
      },
    };
    expect(getDefaultLegalDocument("privacy", "en", [pack.id], {}, [basePack, pack]).pack).toBe(
      pack.id,
    );
    expect(getDefaultLegalDocument("terms", "en", [pack.id], {}, [basePack, pack]).pack).toBe(
      "base",
    );
    expect(getDefaultLegalDocument("privacy", "en", [], {}, [basePack, pack]).pack).toBe("base");
  });

  it("does not let consumers mutate shared templates", () => {
    const document = getDefaultLegalDocument("privacy", "en");
    document.sections[0]!.body = "mutated";
    expect(getDefaultLegalDocument("privacy", "en").sections[0]!.body).not.toBe("mutated");
  });

  it("rejects unsupported locales and malformed copy overrides", () => {
    expect(() => getDefaultLegalDocument("privacy", "fr")).toThrow("Unsupported legal locale");
    expect(() =>
      getDefaultLegalDocument("privacy", "en", [], { privacy: { base: { en: { sections: [] } } } }),
    ).toThrow();
  });
});

describe("active legal document selection", () => {
  it("uses DB content in demo mode, with a banner even when published", () => {
    const bundle = buildLegalBundle({
      locale: "en",
      documents: [stored({ status: "published" })],
      databaseAvailable: true,
    });
    expect(bundle.documents.privacy.title).toBe("Owner-edited privacy notice");
    expect(bundle.documents.privacy.source).toBe("database");
    expect(needsDraftBanner(bundle, bundle.documents.privacy)).toBe(true);
  });

  it("does not expose a live draft without published history", () => {
    const bundle = buildLegalBundle({
      locale: "en",
      settings: { complianceMode: "live", jurisdictionPacks: [] },
      documents: [stored()],
      databaseAvailable: true,
    });
    expect(bundle.documents.privacy.title).toBe("Privacy Policy");
    expect(bundle.documents.privacy.source).toBe("fallback");
    expect(needsDraftBanner(bundle, bundle.documents.privacy)).toBe(true);
  });

  it("serves the latest published snapshot while a newer draft is being edited", () => {
    const row = stored({ version: 4 });
    const snapshot = {
      ...row,
      documentId: row.id,
      status: "published" as const,
      version: 2,
      title: "Published v2",
      createdAt: new Date("2026-11-20T10:00:00Z"),
      reviewedAt: new Date("2026-11-20T11:00:00Z"),
      reviewedBy: "reviewed-owner",
    };
    const bundle = buildLegalBundle({
      locale: "en",
      settings: { complianceMode: "live", jurisdictionPacks: [] },
      documents: [row],
      publishedVersions: [snapshot, { ...snapshot, version: 1, title: "Old publication" }],
      databaseAvailable: true,
    });
    expect(bundle.documents.privacy.title).toBe("Published v2");
    expect(bundle.documents.privacy.updatedAt).toBe("2026-11-20T11:00:00.000Z");
    expect(needsDraftBanner(bundle, bundle.documents.privacy)).toBe(false);
    expect(getCurrentLegalVersions(bundle).privacy).toBe("base/privacy/en@2");
  });

  it.each(["archived", "malformed"])(
    "uses visible draft fallback for %s stored content",
    (scenario) => {
      const row = stored(scenario === "archived" ? { status: "archived" } : { sections: {} });
      const bundle = buildLegalBundle({ locale: "en", documents: [row], databaseAvailable: true });
      expect(bundle.documents.privacy.source).toBe("fallback");
      expect(needsDraftBanner(bundle, bundle.documents.privacy)).toBe(true);
    },
  );

  it("never selects a row from another locale or an inactive pack", () => {
    const bundle = buildLegalBundle({
      locale: "en",
      documents: [stored({ locale: "es-MX" }), stored({ pack: "disabled-pack" })],
      databaseAvailable: true,
    });
    expect(bundle.documents.privacy.source).toBe("fallback");
  });

  it("derives consent IDs from active versions, including the default fallback", () => {
    const fallback = buildLegalBundle({ locale: "es-MX", databaseAvailable: false });
    expect(getCurrentLegalVersions(fallback).terms).toBe("base/terms/es-MX@1");
    const bundle = buildLegalBundle({
      locale: "en",
      documents: [stored({ status: "published", version: 7 })],
      databaseAvailable: true,
    });
    expect(getCurrentLegalVersions(bundle).privacy).toBe("base/privacy/en@7");
  });
});
