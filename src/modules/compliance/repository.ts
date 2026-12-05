import { and, desc, eq, getTableColumns, inArray } from "drizzle-orm";
import { db, type Database, type DrizzleTx } from "@/infrastructure/db/client";
import { legalSettings, legalDocuments, legalDocumentVersions } from "@/infrastructure/db/schema";
import { storeConfig } from "@/config/store.config";
import { buildLegalBundle } from "./bundle";
import { evaluateComplianceReport } from "./report";
import { LEGAL_LOCALES, legalLocale, type LegalBundle } from "./types";

// One generic diagnostic per continuous outage in each server process.
let outageReported = false;

const demoIdentity = {
  legalName: storeConfig.brand.name,
  tradeName: storeConfig.brand.name,
  addressLine1: storeConfig.brand.address,
  phone: storeConfig.brand.phone,
  contactEmail: storeConfig.brand.email,
  privacyEmail: storeConfig.brand.email,
};

/** Uncached server/CLI read; integration tests use the real transactional DB path. */
export async function readLegalBundle(
  locale: string,
  connection: Database | DrizzleTx = db,
): Promise<LegalBundle> {
  const resolvedLocale = legalLocale(locale);
  try {
    const data = await connection.transaction(
      async (tx) => {
        // Public/gate reads intentionally use the 0007 columns. Preflight runs
        // before the additive 0008 settings revision migration has been applied.
        const { revision: _revision, ...settingsColumns } = getTableColumns(legalSettings);
        const [settings] = await tx
          .select(settingsColumns)
          .from(legalSettings)
          .where(eq(legalSettings.id, 1));
        if (settings?.jurisdictionPacks.some((pack) => typeof pack !== "string")) {
          throw new Error("Invalid legal pack configuration");
        }
        const rows = await tx
          .select()
          .from(legalDocuments)
          .where(
            and(
              eq(legalDocuments.locale, resolvedLocale),
              inArray(legalDocuments.pack, ["base", ...(settings?.jurisdictionPacks ?? [])]),
            ),
          );
        // Query history even when documents are empty: a missing history table
        // is schema unavailability, never known-demo readiness. inArray(column, [])
        // compiles to FALSE, but PostgreSQL still verifies the table/columns.
        const versions = await tx
          .selectDistinctOn([legalDocumentVersions.documentId, legalDocumentVersions.status])
          .from(legalDocumentVersions)
          .where(
            and(
              inArray(
                legalDocumentVersions.documentId,
                rows.map((row) => row.id),
              ),
              inArray(legalDocumentVersions.status, ["published", "archived"]),
            ),
          )
          .orderBy(
            legalDocumentVersions.documentId,
            legalDocumentVersions.status,
            desc(legalDocumentVersions.version),
          );
        return { settings, rows, versions };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );

    const bundle = buildLegalBundle({
      locale: resolvedLocale,
      settings: data.settings,
      documents: data.rows,
      publishedVersions: data.versions,
      fallbackIdentity: demoIdentity,
      databaseAvailable: true,
    });
    outageReported = false;
    return bundle;
  } catch {
    // A deployment may render before migrations/seeding, or during an outage.
    // No error details/URLs/document content are logged or exposed to clients.
    if (!outageReported) {
      outageReported = true;
      console.warn("[legal] Database content unavailable; rendering draft defaults");
    }
    return buildLegalBundle({
      locale: resolvedLocale,
      fallbackIdentity: demoIdentity,
      databaseAvailable: false,
    });
  }
}

/** Both supported locales, in one consistent read; no UI/CLI cache. */
export async function readComplianceReport(connection: Database | DrizzleTx = db) {
  try {
    return await connection.transaction(
      async (tx) => {
        const bundles = [];
        for (const locale of LEGAL_LOCALES) bundles.push(await readLegalBundle(locale, tx));
        return evaluateComplianceReport(bundles);
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  } catch {
    return evaluateComplianceReport(
      LEGAL_LOCALES.map((locale) => buildLegalBundle({ locale, databaseAvailable: false })),
    );
  }
}
