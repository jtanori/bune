import {
  LEGAL_IDENTITY_FIELDS,
  type ComplianceMode,
  type LegalBundle,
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
  /** Demo brand fallbacks are display-only; readiness must not certify them. */
  fallbackFields: readonly LegalIdentityField[] = [],
): LegalIdentityField[] {
  return [...new Set(required)].filter((field) => {
    const value = identity[field];
    return !value.trim() || isPlaceholder(value) || fallbackFields.includes(field);
  });
}

/** Fail visible on cold-start/outage: unknown jurisdiction is NOT evidence that
 * MX is disabled. Show a pending identity block without inventing merchant data.
 * This avoids a second env/config authority for owner-managed jurisdiction. */
/** Display fallback values must not masquerade as owner-configured disclosures. */
function configuredStatutoryIdentity(
  identity: LegalIdentity,
  fallbackFields: readonly LegalIdentityField[] = [],
): LegalIdentity {
  if (!fallbackFields.length) return identity;
  const configured = Object.fromEntries(
    LEGAL_IDENTITY_FIELDS.map((field) => [
      field,
      fallbackFields.includes(field) ? "" : identity[field],
    ]),
  ) as LegalIdentityInput;
  return resolveLegalIdentity(configured, {}, "live");
}

export function statutoryIdentityState(bundle: LegalBundle) {
  const unavailable =
    !bundle.databaseAvailable ||
    !bundle.settingsAvailable ||
    (bundle.mode !== "demo" && bundle.mode !== "live");
  return {
    visible: bundle.jurisdictionPacks.includes("mx") || unavailable,
    unavailable,
    identity: unavailable
      ? resolveLegalIdentity(null, {}, "live")
      : configuredStatutoryIdentity(bundle.identity, bundle.fallbackIdentityFields),
  };
}
