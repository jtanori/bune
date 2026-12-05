import {
  LEGAL_IDENTITY_FIELDS,
  type ComplianceMode,
  type LegalIdentity,
  type LegalIdentityField,
  type LegalIdentityInput,
} from "./types";

/** Starter/demo data must never make a live identity appear configured. */
export function isPlaceholder(value: string): boolean {
  return /\b(?:TODO|TBD|Lorem)\b|example\.(?:com|org|net)|\+1\s*\(555\)|123 Architecture Ave|commerce-starter\.dev|^Commerce Starter$|\{\{|\}\}/i.test(
    value,
  );
}

export function resolveLegalIdentity(
  settings: LegalIdentityInput | null,
  fallback: LegalIdentityInput = {},
  mode: ComplianceMode = "demo",
): LegalIdentity {
  const fields = Object.fromEntries(
    LEGAL_IDENTITY_FIELDS.map((field) => {
      const configured = settings?.[field]?.trim() ?? "";
      return [field, configured || (mode === "demo" ? (fallback[field]?.trim() ?? "") : "")];
    }),
  ) as Record<LegalIdentityField, string>;
  return {
    ...fields,
    address: [
      fields.addressLine1,
      fields.addressLine2,
      fields.city,
      fields.state,
      fields.postalCode,
      fields.country,
    ]
      .filter(Boolean)
      .join(", "),
  };
}

export function missingFields(
  identity: LegalIdentity,
  required: readonly LegalIdentityField[],
): LegalIdentityField[] {
  return [...new Set(required)].filter((field) => {
    const value = identity[field];
    return !value.trim() || isPlaceholder(value);
  });
}
