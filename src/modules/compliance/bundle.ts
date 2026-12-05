import { resolveLegalIdentity } from "./identity";
import { getDefaultLegalDocuments } from "./registry";
import {
  LEGAL_DOCUMENT_KEYS,
  LegalContentSchema,
  legalLocale,
  type LegalBundle,
  type LegalDocument,
  type LegalIdentityInput,
  type LegalSettings,
} from "./types";

/** Structural DB boundary: date objects are converted to serializable ISO strings. */
export interface StoredLegalDocument {
  id: string;
  documentKey: string;
  pack: string;
  locale: string;
  version: number;
  status: LegalDocument["status"];
  title: string;
  summary: string;
  sections: unknown;
  requiredIdentityFields: unknown;
  updatedAt: Date;
  lastReviewedAt: Date | null;
  reviewedBy: string | null;
}
export interface StoredLegalVersion {
  documentId: string;
  version: number;
  status: LegalDocument["status"];
  title: string;
  summary: string;
  sections: unknown;
  createdAt: Date;
  reviewedAt: Date | null;
  reviewedBy: string | null;
}

export function buildLegalBundle(input: {
  locale: string;
  settings?: LegalSettings | null;
  documents?: StoredLegalDocument[];
  publishedVersions?: StoredLegalVersion[];
  fallbackIdentity?: LegalIdentityInput;
  databaseAvailable: boolean;
}): LegalBundle {
  const locale = legalLocale(input.locale);
  // Missing settings renders a fallback (and blocks readiness via settingsAvailable).
  // Never coerce an invalid mode on a present row into known demo authorization.
  const mode = input.settings ? input.settings.complianceMode : "demo";
  const jurisdictionPacks = input.settings?.jurisdictionPacks ?? [];
  const documents = getDefaultLegalDocuments(locale, jurisdictionPacks);

  for (const key of LEGAL_DOCUMENT_KEYS) {
    const fallback = documents[key];
    const row = input.documents?.find(
      (candidate) =>
        candidate.documentKey === key &&
        candidate.pack === fallback.pack &&
        candidate.locale === locale,
    );
    if (!row || row.status === "archived") continue;

    // Live pages retain the last published snapshot while the current row is
    // being edited. A draft without published history never leaks into live UI.
    const snapshot =
      mode === "live" && row.status === "draft"
        ? input.publishedVersions
            ?.filter((version) => version.documentId === row.id && version.status === "published")
            .sort((a, b) => b.version - a.version)[0]
        : undefined;
    if (mode === "live" && row.status !== "published" && !snapshot) continue;
    const candidate = snapshot ?? row;
    const content = LegalContentSchema.safeParse({
      ...candidate,
      requiredIdentityFields: row.requiredIdentityFields,
    });
    if (!content.success) continue; // Invalid stored JSON is never treated as published content.
    const publication = input.publishedVersions?.find(
      (version) =>
        version.documentId === row.id &&
        version.version === candidate.version &&
        version.status === "published" &&
        !!version.reviewedAt &&
        !!version.reviewedBy,
    );
    documents[key] = {
      ...fallback,
      ...content.data,
      version: candidate.version,
      status: candidate.status,
      source: "database",
      publishedSnapshot:
        !!publication &&
        publication.title === candidate.title &&
        publication.summary === candidate.summary &&
        JSON.stringify(publication.sections) === JSON.stringify(candidate.sections),
      updatedAt: (snapshot
        ? (snapshot.reviewedAt ?? snapshot.createdAt)
        : row.updatedAt
      ).toISOString(),
      lastReviewedAt: (snapshot ? snapshot.reviewedAt : row.lastReviewedAt)?.toISOString() ?? null,
      reviewedBy: candidate.reviewedBy,
    };
  }

  return {
    locale,
    mode,
    jurisdictionPacks,
    documents,
    identity: resolveLegalIdentity(input.settings ?? null, input.fallbackIdentity, mode),
    databaseAvailable: input.databaseAvailable,
    settingsAvailable: !!input.settings,
  };
}

export function needsDraftBanner(bundle: LegalBundle, document: LegalDocument): boolean {
  return (
    bundle.mode === "demo" || document.source === "fallback" || document.status !== "published"
  );
}
