import { LEGAL_IDENTITY_FIELDS, type LegalIdentityField } from "@/modules/compliance/types";

/** Synthetic test identity, never real merchant data or launch-ready legal copy. */
export const legalIdentityFixture = {
  ...(Object.fromEntries(LEGAL_IDENTITY_FIELDS.map((key) => [key, ""])) as Record<
    LegalIdentityField,
    string
  >),
  legalName: "Coastal Fixture Merchant",
  tradeName: "Coastal Fixture",
  taxId: "CME010101AB1",
  addressLine1: "45 Coastal Road",
  city: "Puerto Peñasco",
  state: "Sonora",
  postalCode: "83550",
  country: "MX",
  phone: "+52 638 123 4567",
  contactEmail: "help@merchant.test",
  privacyEmail: "privacy@merchant.test",
  arcoEmail: "arco@merchant.test",
  website: "https://merchant.test",
  consumerAuthority: "PROFECO",
  consumerAuthorityUrl: "https://www.gob.mx/profeco",
};

export function legalContentFixture(title = "Reviewed fixture policy") {
  return {
    title,
    summary: "Synthetic policy for automated testing only.",
    sections: [
      {
        id: "contact",
        title: "Contact",
        body: "Contact {{legalName}} at {{address}} or {{contactEmail}}.",
      },
    ],
  };
}
