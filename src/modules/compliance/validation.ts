import { z } from "zod";
import { enabledLegalPacks } from "./registry";
import { isPlaceholder, missingFields } from "./identity";
import {
  LEGAL_IDENTITY_FIELDS,
  LegalContentSchema,
  type LegalIdentity,
  type LegalIdentityField,
} from "./types";

const text = z.string().trim().max(500);
const email = z.union([z.literal(""), z.string().trim().max(255).email()]);
export const publicUrl = z.union([
  z.literal(""),
  z
    .string()
    .trim()
    .max(2048)
    .url()
    .refine((value) => /^https?:\/\//i.test(value), "Use an HTTP(S) URL"),
]);
const identityShape = Object.fromEntries(LEGAL_IDENTITY_FIELDS.map((key) => [key, text])) as Record<
  LegalIdentityField,
  typeof text
>;

export const LegalIdentitySchema = z.object({
  ...identityShape,
  taxId: text.transform((value) => value.toUpperCase()),
  country: z
    .union([z.literal(""), z.string().trim().length(2)])
    .transform((value) => value.toUpperCase()),
  contactEmail: email,
  privacyEmail: email,
  arcoEmail: email,
  website: publicUrl,
  consumerAuthorityUrl: publicUrl,
});
export const IdentityEditSchema = z.object({
  expectedRevision: z.number().int().positive(),
  identity: LegalIdentitySchema,
});
export const JurisdictionEditSchema = z.object({
  expectedRevision: z.number().int().positive(),
  complianceMode: z.enum(["demo", "live"]),
  jurisdictionPacks: z.array(z.literal("mx")).max(1),
});
export const DocumentDraftSchema = z.object({
  documentId: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
  content: LegalContentSchema.omit({ requiredIdentityFields: true }),
});
export const DocumentTransitionSchema = z.object({
  documentId: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
});
export const DocumentPublishSchema = DocumentTransitionSchema.extend({ reviewed: z.literal(true) });

/** Shared by owner input validation and readiness; returns field IDs, never values. */
export function invalidIdentityFields(
  identity: LegalIdentity,
  packs: readonly string[],
  fallbackFields: readonly LegalIdentityField[] = [],
): LegalIdentityField[] {
  const required = enabledLegalPacks(packs).flatMap((pack) => pack.requiredIdentityFields);
  const invalid = new Set<LegalIdentityField>(missingFields(identity, required, fallbackFields));
  const parsed = LegalIdentitySchema.safeParse(identity);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as LegalIdentityField;
      if (LEGAL_IDENTITY_FIELDS.includes(field)) invalid.add(field);
    }
  }
  for (const key of LEGAL_IDENTITY_FIELDS) {
    if (identity[key] && isPlaceholder(identity[key])) invalid.add(key);
  }
  if (identity.phone && !/^\+?[\d ()-]{7,30}$/.test(identity.phone)) invalid.add("phone");
  if (packs.includes("mx")) {
    if (identity.country !== "MX") invalid.add("country");
    if (!/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(identity.taxId)) invalid.add("taxId");
    if (!/^\d{5}$/.test(identity.postalCode)) invalid.add("postalCode");
    if (!/PROFECO|Procuraduría Federal del Consumidor/i.test(identity.consumerAuthority))
      invalid.add("consumerAuthority");
  }
  return [...invalid];
}

export class LegalEditError extends Error {
  constructor(
    readonly code: "conflict" | "invalid" | "not_found" | "review_required",
    readonly fields: string[] = [],
  ) {
    super(`Legal edit ${code}${fields.length ? `: ${fields.join(", ")}` : ""}`);
    this.name = "LegalEditError";
  }
}
