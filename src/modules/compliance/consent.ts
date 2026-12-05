import { z } from "zod";
import { evaluateCompliance } from "./readiness";
import { getCurrentLegalVersions } from "./versions";
import type { LegalBundle } from "./types";

export const CheckoutConsentSchema = z.object({
  acceptTerms: z.literal(true),
  acceptPrivacy: z.literal(true),
});

export class LegalConsentError extends Error {
  constructor(readonly code: "consent_required" | "legal_unavailable") {
    super(
      code === "consent_required"
        ? "Terms and privacy acceptance are required"
        : "Reviewed legal documents are unavailable",
    );
    this.name = "LegalConsentError";
  }
}

/** A typed boolean is not validation: validate again at each server boundary. */
export function requireCheckoutConsent(input: unknown) {
  const result = CheckoutConsentSchema.safeParse(input);
  if (!result.success) throw new LegalConsentError("consent_required");
  return result.data;
}

/** The caller supplies an uncached server bundle, never request-supplied versions. */
export function resolveCheckoutConsent(bundle: LegalBundle, now = new Date()) {
  if (
    !bundle.databaseAvailable ||
    !bundle.settingsAvailable ||
    !evaluateCompliance(bundle).canRelease
  ) {
    throw new LegalConsentError("legal_unavailable");
  }
  const versions = getCurrentLegalVersions(bundle);
  // Demo checkout is usable, but cannot be mistaken for acceptance of a reviewed
  // live policy. These records never become live consent when mode changes later.
  const prefix = bundle.mode === "demo" ? "demo:" : "";
  return {
    privacyVersion: `${prefix}${versions.privacy}`,
    termsVersion: `${prefix}${versions.terms}`,
    consentAcceptedAt: now,
  };
}
