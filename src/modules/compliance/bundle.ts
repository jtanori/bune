import { resolveLegalIdentity } from "./identity";
import { getDefaultLegalDocuments } from "./registry";
import {
  LEGAL_DOCUMENT_KEYS,
  LEGAL_IDENTITY_FIELDS,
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

    const versions = (input.publishedVersions ?? [])
      .filter((version) => version.documentId === row.id)
      .sort((a, b) => b.version - a.version);
    const archiveVersion = versions.find((version) => version.status === "archived")?.version ?? 0;
    const contentOf = (candidate: StoredLegalDocument | StoredLegalVersion) =>
      LegalContentSchema.safeParse({
        ...candidate,
        requiredIdentityFields: row.requiredIdentityFields,
      });
    const publications = versions.filter(
      (version) =>
        version.status === "published" &&
        version.version > archiveVersion &&
        !!version.reviewedAt &&
        !!version.reviewedBy &&
        contentOf(version).success,
    );
    const matches = (version: StoredLegalVersion, candidate: StoredLegalDocument) =>
      version.version === candidate.version &&
      version.title === candidate.title &&
      version.summary === candidate.summary &&
      JSON.stringify(version.sections) === JSON.stringify(candidate.sections) &&
      version.reviewedBy === candidate.reviewedBy &&
      version.reviewedAt?.getTime() === candidate.lastReviewedAt?.getTime();
    const rowPublication = publications.find((version) => matches(version, row));
    const publicationMismatch = mode === "live" && row.status === "published" && !rowPublication;

    // Never expose an unproven published row. A valid immutable snapshot is the
    // public authority; an integrity warning still blocks readiness until repaired.
    // An archive boundary prevents restore-to-draft from re-publishing withdrawn copy.
    const snapshot =
      mode === "live" && (row.status === "draft" || publicationMismatch)
        ? publications[0]
        : undefined;
    if (mode === "live" && (row.status !== "published" || publicationMismatch) && !snapshot) {
      documents[key].publicationMismatch = publicationMismatch;
      continue;
    }
    const candidate = snapshot ?? row;
    const content = contentOf(candidate);
    if (!content.success) continue;
    const publication = snapshot ?? rowPublication;
    documents[key] = {
      ...fallback,
      ...content.data,
      version: candidate.version,
      status: candidate.status,
      source: "database",
      publishedSnapshot: !!publication,
      publicationMismatch,
      updatedAt: (snapshot
        ? (snapshot.reviewedAt ?? snapshot.createdAt)
        : row.updatedAt
      ).toISOString(),
      lastReviewedAt: (snapshot ? snapshot.reviewedAt : row.lastReviewedAt)?.toISOString() ?? null,
      reviewedBy: candidate.reviewedBy,
    };
  }

  const configuredIdentity = resolveLegalIdentity(input.settings ?? null, {}, mode);
  const identity = resolveLegalIdentity(input.settings ?? null, input.fallbackIdentity, mode);

  return {
    locale,
    mode,
    jurisdictionPacks,
    documents,
    identity,
    fallbackIdentityFields: LEGAL_IDENTITY_FIELDS.filter(
      (field) => !configuredIdentity[field] && !!identity[field],
    ),
    databaseAvailable: input.databaseAvailable,
    settingsAvailable: !!input.settings,
  };
}

export function needsDraftBanner(bundle: LegalBundle, document: LegalDocument): boolean {
  return (
    bundle.mode !== "live" ||
    document.source === "fallback" ||
    document.status !== "published" ||
    document.publicationMismatch ||
    !document.publishedSnapshot
  );
}
