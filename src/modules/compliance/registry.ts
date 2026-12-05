import { legalOverrides } from "@/config/legal-overrides";
import { basePack } from "./packs/base";
import { mxPack } from "./packs/mx";
import {
  LEGAL_DOCUMENT_KEYS,
  LegalContentSchema,
  legalLocale,
  type LegalDocument,
  type LegalDocumentKey,
  type LegalOverrides,
  type LegalPack,
} from "./types";

/** Add a pack here; the resolution/rendering engine is jurisdiction-independent. */
export const LEGAL_PACKS: readonly LegalPack[] = [basePack, mxPack];

/** Base is mandatory; later explicitly enabled packs take precedence per key. */
export function enabledLegalPacks(ids: readonly string[], packs = LEGAL_PACKS): LegalPack[] {
  return [...new Set(["base", ...ids.filter((id) => id !== "base")])].flatMap(
    (id) => packs.find((pack) => pack.id === id) ?? [],
  );
}

export function getDefaultLegalDocument(
  key: LegalDocumentKey,
  locale: string,
  enabled: readonly string[] = [],
  overrides: LegalOverrides = legalOverrides,
  packs: readonly LegalPack[] = LEGAL_PACKS,
): LegalDocument {
  const resolvedLocale = legalLocale(locale);
  const pack = enabledLegalPacks(enabled, packs).findLast(
    (candidate) => candidate.documents[resolvedLocale][key],
  );
  if (!pack) throw new Error(`No legal template for ${key}/${resolvedLocale}`);
  const content = LegalContentSchema.parse({
    ...pack.documents[resolvedLocale][key],
    ...overrides[key]?.[pack.id]?.[resolvedLocale],
  });
  // Clone nested content so a consumer can never mutate the registry for others.
  return {
    ...content,
    documentKey: key,
    pack: pack.id,
    locale: resolvedLocale,
    version: pack.version,
    updatedAt: pack.updatedAt,
    status: "draft",
    source: "fallback",
    publishedSnapshot: false,
    publicationMismatch: false,
    lastReviewedAt: null,
    reviewedBy: null,
  };
}

export function getDefaultLegalDocuments(locale: string, enabled: readonly string[] = []) {
  return Object.fromEntries(
    LEGAL_DOCUMENT_KEYS.map((key) => [key, getDefaultLegalDocument(key, locale, enabled)]),
  ) as Record<LegalDocumentKey, LegalDocument>;
}
