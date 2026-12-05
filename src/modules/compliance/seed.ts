import type { Database, DrizzleTx } from "@/infrastructure/db/client";
import { legalDocuments, legalSettings } from "@/infrastructure/db/schema";
import { getDefaultLegalDocument, LEGAL_PACKS } from "./registry";
import { LEGAL_DOCUMENT_KEYS, LEGAL_LOCALES } from "./types";

/** Insert-only, production-safe: no users/commerce fixtures, updates, or publication. */
export async function seedLegalDefaults(
  connection: Database | DrizzleTx,
  packs: readonly string[] = ["base"],
) {
  const documents = LEGAL_PACKS.filter((pack) => packs.includes(pack.id)).flatMap((pack) =>
    LEGAL_LOCALES.flatMap((locale) =>
      LEGAL_DOCUMENT_KEYS.filter((key) => pack.documents[locale][key]).map((key) => {
        const document = getDefaultLegalDocument(key, locale, [pack.id]);
        return {
          documentKey: key,
          pack: pack.id,
          locale,
          version: document.version,
          status: "draft" as const,
          title: document.title,
          summary: document.summary,
          sections: document.sections,
          requiredIdentityFields: document.requiredIdentityFields,
          updatedAt: new Date(document.updatedAt),
        };
      }),
    ),
  );
  return connection.transaction(async (tx) => {
    const settings = await tx
      .insert(legalSettings)
      .values({ id: 1 })
      .onConflictDoNothing()
      .returning({ id: legalSettings.id });
    const inserted = await tx
      .insert(legalDocuments)
      .values(documents)
      .onConflictDoNothing()
      .returning({ id: legalDocuments.id });
    return { settingsInserted: settings.length, documentsInserted: inserted.length };
  });
}
