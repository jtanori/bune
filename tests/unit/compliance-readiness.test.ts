import { describe, expect, it } from "vitest";
import { buildLegalBundle } from "@/modules/compliance/bundle";
import { isPlaceholder, missingFields, resolveLegalIdentity } from "@/modules/compliance/identity";
import { interpolateLegalIdentity, interpolateLegalText } from "@/modules/compliance/interpolate";
import { evaluateCompliance } from "@/modules/compliance/readiness";
import { LEGAL_DOCUMENT_KEYS, type LegalBundle } from "@/modules/compliance/types";

const configured = {
  legalName: "Reviewed Merchant",
  addressLine1: "45 Coastal Road",
  city: "Coastal City",
  phone: "+52 638 123 4567",
  contactEmail: "help@merchant.test",
  privacyEmail: "privacy@merchant.test",
};

function readyBundle(): LegalBundle {
  const bundle = buildLegalBundle({
    locale: "en",
    settings: { ...configured, complianceMode: "live", jurisdictionPacks: [] },
    databaseAvailable: true,
  });
  for (const key of LEGAL_DOCUMENT_KEYS) {
    bundle.documents[key] = {
      ...bundle.documents[key],
      status: "published",
      source: "database",
      publishedSnapshot: true,
      reviewedBy: "reviewer",
      lastReviewedAt: "2026-12-01T12:00:00.000Z",
      title: `Reviewed ${key}`,
      summary: "Reviewed policy.",
      sections: [
        {
          id: "contact",
          title: "Contact",
          body: "Contact {{legalName}} at {{address}}, {{phone}}, {{contactEmail}} or {{privacyEmail}}.",
        },
      ],
    };
  }
  return bundle;
}

describe("identity and interpolation (LEG-AC-05/06)", () => {
  it("resolves the documented tokens without raw leftovers", () => {
    const identity = resolveLegalIdentity(configured);
    const result = interpolateLegalText(
      "{{legalName}} | {{address}} | {{phone}} | {{contactEmail}} | {{privacyEmail}}",
      identity,
      "en",
    );
    expect(result.unresolved).toEqual([]);
    expect(result.text).toBe(
      "Reviewed Merchant | 45 Coastal Road, Coastal City | +52 638 123 4567 | help@merchant.test | privacy@merchant.test",
    );
  });

  it.each([
    "TODO",
    "TBD",
    "Lorem ipsum",
    "test@example.com",
    "+1 (555) 000-0000",
    "123 Architecture Ave, Suite 4",
    "{{legalName}}",
    "Commerce Starter",
  ])("detects placeholder %s", (value) => {
    expect(isPlaceholder(value)).toBe(true);
    expect(missingFields(resolveLegalIdentity({ legalName: value }), ["legalName"])).toEqual([
      "legalName",
    ]);
  });

  it("accepts the new brand values when the owner configures them", () => {
    // The brand fallback is display-only; these literals are valid legal data.
    expect(isPlaceholder("Bune.mx")).toBe(false);
    expect(isPlaceholder("México")).toBe(false);
    expect(missingFields(resolveLegalIdentity({ state: "México" }), ["state"])).toEqual([]);
  });

  it("does not certify demo brand fallbacks as owner-configured identity", () => {
    const bundle = buildLegalBundle({
      locale: "en",
      settings: { complianceMode: "demo", jurisdictionPacks: [] },
      fallbackIdentity: {
        legalName: "Bune.mx",
        addressLine1: "México",
        contactEmail: "contacto@bune.mx",
      },
      databaseAvailable: true,
    });
    expect(bundle.fallbackIdentityFields).toEqual(
      expect.arrayContaining(["legalName", "addressLine1", "contactEmail"]),
    );
    expect(evaluateCompliance(bundle).checks.find((check) => check.check === "legal-identity")).toMatchObject(
      { severity: "warn", status: "fail" },
    );
    // The display identity still carries the brand fallback for rendering.
    expect(bundle.identity.legalName).toBe("Bune.mx");
  });

  it("does not silently promote brand fallbacks to a live legal identity", () => {
    expect(resolveLegalIdentity(null, configured, "demo").legalName).toBe(configured.legalName);
    const live = resolveLegalIdentity({ legalName: " " }, configured, "live");
    expect(live.legalName).toBe("");
    expect(missingFields(live, ["legalName", "contactEmail"])).toEqual([
      "legalName",
      "contactEmail",
    ]);
  });

  it.each(["en", "es-MX"] as const)(
    "reports unknown/missing tokens and substitutes a visible %s marker",
    (locale) => {
      const result = interpolateLegalText(
        "{{unknown}} {{privacyEmail}} {{toString}} {{__proto__}}",
        resolveLegalIdentity({}),
        locale,
      );
      expect(result.unresolved).toEqual(["unknown", "privacyEmail", "toString", "__proto__"]);
      expect(result.text).not.toContain("{{");
      expect(result.text).toContain(
        locale === "en" ? "[information pending]" : "[información pendiente]",
      );
    },
  );

  it("surfaces malformed/unclosed tokens instead of leaking raw markup", () => {
    const result = interpolateLegalText(
      "Contact {{legalName",
      resolveLegalIdentity(configured),
      "en",
    );
    expect(result.unresolved).toEqual(["malformed-token"]);
    expect(result.text).toBe("Contact [information pending]");
    expect(isPlaceholder("Merchant {{incomplete")).toBe(true);
    const rawIdentity = resolveLegalIdentity({
      legalName: "{{unknown}}",
      addressLine1: "{{address",
    });
    const publicIdentity = interpolateLegalIdentity(rawIdentity, "en");
    expect(JSON.stringify(publicIdentity)).not.toContain("{{");
    expect(publicIdentity.legalName).toBe("[information pending]");
    // The raw bundle remains available to readiness; display cleanup cannot certify it.
    expect(missingFields(rawIdentity, ["legalName", "addressLine1"])).toEqual([
      "legalName",
      "addressLine1",
    ]);
  });

  it("does not recursively expand identity data containing tokens", () => {
    const result = interpolateLegalText(
      "{{legalName}}",
      resolveLegalIdentity({ legalName: "Merchant {{unknown}}" }),
      "en",
    );
    expect(result.text).not.toContain("{{");
    expect(result.unresolved).toEqual(["legalName"]);
  });
});

describe("shared compliance evaluator", () => {
  it("passes a complete, reviewed live bundle", () => {
    expect(evaluateCompliance(readyBundle())).toMatchObject({ ready: true, canRelease: true });
  });

  it("reports defaults as warnings in known demo mode, never as ready", () => {
    const result = evaluateCompliance(
      buildLegalBundle({
        locale: "en",
        settings: { complianceMode: "demo", jurisdictionPacks: [] },
        databaseAvailable: true,
      }),
    );
    expect(result).toMatchObject({ ready: false, canRelease: true });
    expect(
      result.checks
        .filter((check) => check.status === "fail")
        .every((check) => check.severity === "warn"),
    ).toBe(true);
  });

  it("fails closed when the database/settings cannot be read", () => {
    const result = evaluateCompliance(buildLegalBundle({ locale: "en", databaseAvailable: false }));
    expect(result.canRelease).toBe(false);
    expect(result.checks.find((check) => check.check === "legal-database")).toMatchObject({
      severity: "block",
      status: "fail",
    });
  });

  it.each(["draft", "unreviewed", "placeholder", "identity", "token", "pack", "fallback"])(
    "blocks live release for %s regression",
    (scenario) => {
      const bundle = readyBundle();
      if (scenario === "draft") bundle.documents.privacy.status = "draft";
      if (scenario === "unreviewed") bundle.documents.privacy.reviewedBy = null;
      if (scenario === "placeholder") bundle.documents.privacy.sections[0]!.body = "TODO: finish";
      if (scenario === "identity") bundle.identity.contactEmail = "test@example.com";
      if (scenario === "token")
        bundle.documents.privacy.sections[0]!.body = "Unknown: {{typoToken}}";
      if (scenario === "pack") bundle.jurisdictionPacks = ["unregistered"];
      if (scenario === "fallback") bundle.documents.privacy.source = "fallback";
      const result = evaluateCompliance(bundle);
      expect(result).toMatchObject({ ready: false, canRelease: false });
      expect(
        result.checks.some((check) => check.status === "fail" && check.severity === "block"),
      ).toBe(true);
    },
  );

  it("reports field identifiers without disclosing identity values or document bodies", () => {
    const bundle = readyBundle();
    bundle.identity.contactEmail = "private-person@example.com";
    bundle.documents.privacy.sections[0]!.body = "TODO: unreleased internal policy";
    const report = JSON.stringify(evaluateCompliance(bundle));
    expect(report).toContain("contactEmail");
    expect(report).not.toContain("private-person");
    expect(report).not.toContain("unreleased internal policy");
  });
});
