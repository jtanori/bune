import { isPlaceholder, missingFields } from "./identity";
import { interpolateLegalDocument } from "./interpolate";
import { enabledLegalPacks, LEGAL_PACKS } from "./registry";
import { LEGAL_DOCUMENT_KEYS, type LegalBundle } from "./types";

export interface ComplianceCheck {
  check: string;
  severity: "block" | "warn";
  status: "pass" | "fail";
  /** Field/token identifiers only, never full identity values or document bodies. */
  detail: string;
}

/** One pure evaluator for the future owner dashboard and release checker (ISS-126). */
export function evaluateCompliance(bundle: LegalBundle) {
  const checks: ComplianceCheck[] = [];
  const add = (check: string, passed: boolean, detail: string) =>
    checks.push({
      check,
      severity: bundle.mode === "live" ? "block" : "warn",
      status: passed ? "pass" : "fail",
      detail,
    });
  add(
    "legal-database",
    bundle.databaseAvailable,
    bundle.databaseAvailable ? "Database available" : "Draft fallback: database unavailable",
  );
  // If settings cannot be read, we cannot establish that demo mode was chosen.
  // Public rendering stays available, but release readiness must fail closed.
  if (!bundle.databaseAvailable) checks[0]!.severity = "block";
  const unknownPacks = bundle.jurisdictionPacks.filter(
    (id) => !LEGAL_PACKS.some((pack) => pack.id === id),
  );
  add(
    "legal-packs",
    unknownPacks.length === 0,
    unknownPacks.length
      ? `Unknown packs: ${unknownPacks.join(", ")}`
      : "All enabled packs registered",
  );
  const required = enabledLegalPacks(bundle.jurisdictionPacks).flatMap(
    (pack) => pack.requiredIdentityFields,
  );
  const missing = missingFields(bundle.identity, required);
  add(
    "legal-identity",
    missing.length === 0,
    missing.length
      ? `Missing/placeholder fields: ${missing.join(", ")}`
      : "Required identity present",
  );

  for (const key of LEGAL_DOCUMENT_KEYS) {
    const document = bundle.documents[key];
    add(
      `legal-${key}-publication`,
      document.source === "database" &&
        document.status === "published" &&
        !!document.lastReviewedAt &&
        !!document.reviewedBy,
      "Requires a published, reviewed database version",
    );
    const fields = missingFields(bundle.identity, document.requiredIdentityFields);
    add(
      `legal-${key}-identity`,
      fields.length === 0,
      fields.length
        ? `Missing/placeholder fields: ${fields.join(", ")}`
        : "Required identity present",
    );
    const { unresolved } = interpolateLegalDocument(document, bundle.identity);
    add(
      `legal-${key}-tokens`,
      unresolved.length === 0,
      unresolved.length ? `Unresolved tokens: ${unresolved.join(", ")}` : "All tokens resolved",
    );
    const copy = [
      document.title,
      document.summary,
      ...document.sections.flatMap((section) => [section.title, section.body]),
    ];
    // Token placeholders are handled above; configured interpolation is not a failure.
    const draftCopy = copy.some(
      (text) =>
        isPlaceholder(text.replace(/\{\{[\s\S]*?\}\}/g, "")) ||
        /DRAFT\s*—\s*REQUIRES LEGAL REVIEW|BORRADOR\s*—\s*REQUIERE REVISIÓN LEGAL/i.test(text),
    );
    add(
      `legal-${key}-copy`,
      !draftCopy,
      draftCopy ? "Draft/placeholder text remains" : "No draft/placeholder text",
    );
  }
  return {
    checks,
    ready: checks.every((check) => check.status === "pass"),
    canRelease: !checks.some((check) => check.severity === "block" && check.status === "fail"),
  };
}
