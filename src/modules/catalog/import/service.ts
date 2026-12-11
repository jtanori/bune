import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog } from "@/infrastructure/db/schema";
import { catalogService } from "../service";
import { isUniqueViolation } from "../errors";
import { parseImportFile } from "./parser";
import { validateParsedCatalog } from "./validation";
import type {
  ImportCommitResult,
  ImportFormat,
  ImportPreview,
} from "./types";

type CatalogDb = typeof db;
type CatalogTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function hashImportFile(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

export async function previewCatalogImport(input: {
  text: string;
  filename: string;
  contentType?: string;
}): Promise<ImportPreview> {
  const fileHash = hashImportFile(input.text);
  const parsed = parseImportFile(input);
  const validated = await validateParsedCatalog(parsed);

  return {
    ok: validated.issues.length === 0,
    format: parsed.format,
    fileHash,
    previewToken: "",
    summary: validated.summary,
    products: validated.valid.map((entry) => ({
      row: entry.row,
      slug: entry.input.slug,
      title: entry.input.title,
      variants: entry.input.variants.length,
    })),
    issues: validated.issues,
  };
}

async function findCommittedImport(
  database: CatalogDb | CatalogTx,
  input: {
    actorId: string;
    fileHash: string;
    format: ImportFormat | null;
    previewId: string;
  },
): Promise<ImportCommitResult | null> {
  const [prior] = await database
    .select({ after: adminAuditLog.after })
    .from(adminAuditLog)
    .where(
      and(
        eq(adminAuditLog.action, "catalog.import.commit"),
        eq(adminAuditLog.actorUserId, input.actorId),
        sql`${adminAuditLog.after}->>'fileHash' = ${input.fileHash}`,
        sql`coalesce(${adminAuditLog.after}->>'format', '') = ${input.format ?? ""}`,
        sql`${adminAuditLog.after}->>'previewId' = ${input.previewId}`,
      ),
    )
    .limit(1);
  if (!prior?.after || typeof prior.after !== "object") return null;
  const after = prior.after as { products?: unknown; variants?: unknown };
  return {
    ok: true,
    createdProducts: Number(after.products ?? 0),
    createdVariants: Number(after.variants ?? 0),
    replayed: true,
    issues: [],
  };
}

/**
 * Create-only v1: all products are written in one transaction; an existing
 * slug/SKU is a validation error. Update/upsert and the presigned upload path
 * remain tracked on #213.
 *
 * Same-operation commits serialize on an advisory lock keyed by actor, file
 * hash, and detected format, then re-check the durable audit row. A concurrent
 * or lost-response retry therefore returns the committed counts instead of a
 * duplicate-key error; different files/formats are independent.
 */
export async function commitCatalogImport(input: {
  text: string;
  filename: string;
  contentType?: string;
  actorId: string;
  /** The `jti` of the preview token; a fresh preview starts a new import. */
  previewId: string;
}): Promise<ImportCommitResult> {
  const fileHash = hashImportFile(input.text);
  const parsed = parseImportFile(input);
  const format = parsed.format;

  const alreadyCommitted = await findCommittedImport(db, {
    actorId: input.actorId,
    fileHash,
    format,
    previewId: input.previewId,
  });
  if (alreadyCommitted) return alreadyCommitted;

  const validated = await validateParsedCatalog(parsed);
  let result: ImportCommitResult | undefined;

  try {
    await db.transaction(async (tx) => {
      const lockKey = `catalog-import:${input.actorId}:${fileHash}:${format ?? "none"}`;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey})::bigint)`);

      const committed = await findCommittedImport(tx, {
        actorId: input.actorId,
        fileHash,
        format,
        previewId: input.previewId,
      });
      if (committed) {
        result = committed;
        return;
      }

      if (validated.issues.length > 0 || validated.valid.length === 0) {
        result = {
          ok: false,
          createdProducts: 0,
          createdVariants: 0,
          issues:
            validated.issues.length > 0
              ? validated.issues
              : [{ row: null, message: "No products to import" }],
        };
        return;
      }

      let createdProducts = 0;
      let createdVariants = 0;
      for (const entry of validated.valid) {
        await catalogService.createProduct(entry.input, tx);
        createdProducts += 1;
        createdVariants += entry.input.variants.length;
      }
      await tx.insert(adminAuditLog).values({
        actorUserId: input.actorId,
        action: "catalog.import.commit",
        entityType: "catalog_import",
        entityId: null,
        before: null,
        after: {
          fileHash,
          format,
          previewId: input.previewId,
          products: createdProducts,
          variants: createdVariants,
        },
      });
      result = {
        ok: true,
        createdProducts,
        createdVariants,
        issues: [],
      };
    });
  } catch (error) {
    const committed = await findCommittedImport(db, {
      actorId: input.actorId,
      fileHash,
      format,
      previewId: input.previewId,
    });
    if (committed) return committed;
    return {
      ok: false,
      createdProducts: 0,
      createdVariants: 0,
      issues: [
        {
          row: null,
          message: isUniqueViolation(error)
            ? "A slug or SKU was created concurrently; retry after reviewing the file."
            : "The import could not be committed; no products were written.",
        },
      ],
    };
  }

  if (!result) {
    return {
      ok: false,
      createdProducts: 0,
      createdVariants: 0,
      issues: [{ row: null, message: "The import did not produce a result" }],
    };
  }
  return result;
}
