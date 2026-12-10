import { z } from "zod";

export const LEGAL_LOCALES = ["en", "es-MX"] as const;
export type LegalLocale = (typeof LEGAL_LOCALES)[number];
export const LEGAL_DOCUMENT_KEYS = [
  "privacy",
  "privacy-simplified",
  "terms",
  "cookies",
  "shipping",
  "refunds",
  "accessibility",
] as const;
export type LegalDocumentKey = (typeof LEGAL_DOCUMENT_KEYS)[number];
export type ComplianceMode = "demo" | "live";
export type LegalStatus = "draft" | "published" | "archived";

export const LEGAL_IDENTITY_FIELDS = [
  "legalName",
  "tradeName",
  "taxId",
  "addressLine1",
  "addressLine2",
  "city",
  "state",
  "postalCode",
  "country",
  "phone",
  "contactEmail",
  "privacyEmail",
  "arcoEmail",
  "website",
  "consumerAuthority",
  "consumerAuthorityUrl",
] as const;
export type LegalIdentityField = (typeof LEGAL_IDENTITY_FIELDS)[number];
/** Public strings only: safe to pass from server layouts to client/slot consumers. */
export type LegalIdentity = Record<LegalIdentityField, string> & { address: string };
export type LegalIdentityInput = Partial<Record<LegalIdentityField, string | null>>;

export const LegalSectionSchema = z.object({
  id: z
    .string()
    .max(80)
    .regex(/^[a-z][a-z0-9-]*$/),
  title: z.string().trim().min(1).max(255),
  body: z.string().trim().min(1).max(20000),
});
export const LegalContentSchema = z.object({
  title: z.string().trim().min(1).max(255),
  summary: z.string().trim().min(1).max(2000),
  sections: z
    .array(LegalSectionSchema)
    .min(1)
    .max(40)
    .refine(
      (sections) => new Set(sections.map((section) => section.id)).size === sections.length,
      "Section IDs must be unique",
    ),
  requiredIdentityFields: z.array(z.enum(LEGAL_IDENTITY_FIELDS)),
});
export type LegalSection = z.infer<typeof LegalSectionSchema>;
export type LegalContent = z.infer<typeof LegalContentSchema>;

export interface LegalDocument extends LegalContent {
  documentKey: LegalDocumentKey;
  pack: string;
  locale: LegalLocale;
  version: number;
  status: LegalStatus;
  updatedAt: string;
  lastReviewedAt: string | null;
  reviewedBy: string | null;
  source: "database" | "fallback";
  /** True only when a matching immutable reviewed publication exists. */
  publishedSnapshot: boolean;
  /** Published row disagrees with immutable proof; warn publicly and block readiness. */
  publicationMismatch: boolean;
}

export interface LegalPack {
  id: string;
  requiredIdentityFields: readonly LegalIdentityField[];
  documents: Record<LegalLocale, Partial<Record<LegalDocumentKey, LegalContent>>>;
  version: number;
  updatedAt: string;
}

/** Only copy/requirements can be overridden; a code override cannot self-publish. */
export type LegalOverrides = Partial<
  Record<LegalDocumentKey, Record<string, Partial<Record<LegalLocale, Partial<LegalContent>>>>>
>;

export interface LegalSettings extends LegalIdentityInput {
  complianceMode: ComplianceMode;
  jurisdictionPacks: string[];
}

export interface LegalBundle {
  locale: LegalLocale;
  mode: ComplianceMode;
  jurisdictionPacks: string[];
  identity: LegalIdentity;
  /** Fields supplied by the demo brand fallback, never owner-configured. */
  fallbackIdentityFields?: LegalIdentityField[];
  documents: Record<LegalDocumentKey, LegalDocument>;
  databaseAvailable: boolean;
  /** Missing settings is unknown mode, not an implicit demo authorization. */
  settingsAvailable: boolean;
}

export function legalLocale(locale: string): LegalLocale {
  if (locale === "en" || locale === "es-MX") return locale;
  throw new Error("Unsupported legal locale");
}
