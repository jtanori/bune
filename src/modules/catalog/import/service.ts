import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog } from "@/infrastructure/db/schema";
import { catalogService } from "../service";
import { isUniqueViolation } from "../errors";
import { parseImportFile } from "./parser";
import { validateParsedCatalog } from "./validation";
import type { ImportCommitResult, ImportPreview } from "./types";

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

/**
 * Create-only v1: all products are written in one transaction; an existing
 * slug/SKU is a validation error. Update/upsert and the presigned upload path
 * remain tracked on #213.
 */
export async function commitCatalogImport(input: {
  text: string;
  filename: string;
  contentType?: string;
  actorId: string;
}): Promise<ImportCommitResult> {
  const fileHash = hashImportFile(input.text);

  // Recover a committed run whose HTTP response was lost. The audit row is the
  // durable replay record; a failed/rolled-back run has no row and can retry.
  const [prior] = await db
    .select({ after: adminAuditLog.after })
    .from(adminAuditLog)
    .where(
      and(
        eq(adminAuditLog.action, "catalog.import.commit"),
        eq(adminAuditLog.actorUserId, input.actorId),
        sql`${adminAuditLog.after}->>'fileHash' = ${fileHash}`,
      ),
    )
    .limit(1);
  if (prior?.after && typeof prior.after === "object") {
    const after = prior.after as { products?: unknown; variants?: unknown };
    return {
      ok: true,
      createdProducts: Number(after.products ?? 0),
      createdVariants: Number(after.variants ?? 0),
      replayed: true,
      issues: [],
    };
  }

  const parsed = parseImportFile(input);
  const validated = await validateParsedCatalog(parsed);
  if (validated.issues.length > 0 || validated.valid.length === 0) {
    return {
      ok: false,
      createdProducts: 0,
      createdVariants: 0,
      issues: validated.issues.length > 0 ? validated.issues : [{ row: null, message: "No products to import" }],
    };
  }

  let createdProducts = 0;
  let createdVariants = 0;

  try {
    await db.transaction(async (tx) => {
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
        after: { fileHash, products: createdProducts, variants: createdVariants },
      });
    });
  } catch (error) {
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

  return { ok: true, createdProducts, createdVariants, issues: [] };
}
