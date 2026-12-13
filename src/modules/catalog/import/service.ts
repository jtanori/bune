import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog } from "@/infrastructure/db/schema";
import { isUniqueViolation } from "../errors";
import { StockBelowReservedError, StockOutOfRangeError } from "@/modules/inventory/types";
import { parseImportFile } from "./parser";
import { classifyCatalog, planHash } from "./validation";
import { PlanDepthError } from "./plan";
import {
  addAppliedCounts,
  applyProductPlan,
  emptyAppliedCounts,
  type AppliedProductCounts,
} from "./apply";
import type { ImportCommitResult, ImportFormat, ImportPreview } from "./types";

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
  const classified = await classifyCatalog(parsed);
  let hash = "";
  try {
    hash = planHash(classified.plan);
  } catch (error) {
    if (!(error instanceof PlanDepthError)) throw error;
    classified.issues.push({
      row: null,
      message: "Nested fields exceed the supported depth",
      code: "metadata_too_deep",
    });
  }

  return {
    ok: classified.issues.length === 0,
    format: parsed.format,
    fileHash,
    previewToken: "",
    planHash: hash,
    mode: "sync",
    requiresInventoryCapability: classified.plan.requiresInventoryCapability,
    summary: classified.summary,
    products: classified.plan.products.map((product) => ({
      row: product.row,
      slug: product.slug,
      title: (product.input as { title: string }).title,
      variants: product.input.variants.length,
      action: product.action,
      deactivates: product.deactivateVariantIds.length,
    })),
    deactivations: classified.plan.products.flatMap((product) =>
      product.deactivateVariants.map((variant) => ({
        row: product.row,
        slug: product.slug,
        sku: variant.sku,
        variantId: variant.id,
      })),
    ),
    issues: classified.issues,
  };
}

export async function findCommittedImport(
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

  const after = prior.after as Record<string, unknown>;
  const count = (key: string, fallback = 0): number => Number(after[key] ?? fallback);
  return {
    ok: true,
    createdProducts: count("createdProducts", count("products")),
    updatedProducts: count("updatedProducts"),
    skippedProducts: count("skippedProducts"),
    createdVariants: count("createdVariants", count("variants")),
    updatedVariants: count("updatedVariants"),
    deactivatedVariants: count("deactivatedVariants"),
    stockChanges: count("stockChanges"),
    replayed: true,
    issues: [],
  };
}

export function recoverCommittedImport(input: {
  actorId: string;
  fileHash: string;
  format: ImportFormat | null;
  previewId: string;
}): Promise<ImportCommitResult | null> {
  return findCommittedImport(db, input);
}

/**
 * Commits a classified catalog in one transaction. A same-preview retry
 * recovers the audit counts instead of writing twice; the plan hash rejects a
 * database state that changed after the preview.
 */
export async function commitCatalogImport(input: {
  text: string;
  filename: string;
  contentType?: string;
  actorId: string;
  /** The `jti` of the preview token; a fresh preview starts a new import. */
  previewId: string;
  /** The plan hash signed into the preview token. */
  expectedPlanHash?: string;
  /** Required when the plan deactivates variants. */
  confirmDeactivations?: boolean;
  /** Transport metadata recorded in the audit row. */
  transport?: "presigned" | "multipart";
  /** SHA-256 hash of the presigned object key (never the raw key). */
  objectKeyHash?: string;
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

      const classified = await classifyCatalog(parsed, { lock: true, database: tx });
      let currentPlanHash: string;
      try {
        currentPlanHash = planHash(classified.plan);
      } catch (error) {
        if (!(error instanceof PlanDepthError)) throw error;
        result = {
          ...emptyCommit(),
          issues: [
            {
              row: null,
              message: "Nested fields exceed the supported depth",
              code: "metadata_too_deep",
            },
          ],
        };
        return;
      }
      if (input.expectedPlanHash && currentPlanHash !== input.expectedPlanHash) {
        result = {
          ...emptyCommit(),
          issues: [
            {
              row: null,
              message: "The catalog changed after this preview; preview the file again.",
              code: "preview_stale",
            },
          ],
        };
        return;
      }

      if (classified.issues.length > 0 || classified.plan.products.length === 0) {
        result = {
          ...emptyCommit(),
          issues:
            classified.issues.length > 0
              ? classified.issues
              : [{ row: null, message: "No products to import" }],
        };
        return;
      }

      if (classified.summary.deactivate > 0 && input.confirmDeactivations !== true) {
        result = {
          ...emptyCommit(),
          issues: [
            {
              row: null,
              message:
                "This import deactivates variants. Confirm the deactivation list before committing.",
              code: "deactivations_unconfirmed",
            },
          ],
        };
        return;
      }

      let counts: AppliedProductCounts = emptyAppliedCounts();
      const ordered = [...classified.plan.products].sort((left, right) =>
        left.slug.localeCompare(right.slug),
      );
      for (const product of ordered) {
        counts = addAppliedCounts(counts, await applyProductPlan(product, tx));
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
          planHash: currentPlanHash,
          ...(input.transport ? { transport: input.transport } : {}),
          ...(input.objectKeyHash ? { objectKeyHash: input.objectKeyHash } : {}),
          ...counts,
        },
      });
      result = { ok: true, ...counts, issues: [] };
    });
  } catch (error) {
    const committed = await findCommittedImport(db, {
      actorId: input.actorId,
      fileHash,
      format,
      previewId: input.previewId,
    });
    if (committed) return committed;
    if (error instanceof StockOutOfRangeError) {
      return {
        ...emptyCommit(),
        issues: [
          {
            row: null,
            message: "Stock would exceed the supported inventory range; review the file.",
            code: "stock_out_of_range",
          },
        ],
      };
    }
    if (error instanceof StockBelowReservedError) {
      return {
        ...emptyCommit(),
        issues: [
          {
            row: null,
            message:
              "Stock changed and would drop below the reserved quantity; preview the file again.",
            code: "stock_below_reserved",
          },
        ],
      };
    }
    return {
      ...emptyCommit(),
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
      ...emptyCommit(),
      issues: [{ row: null, message: "The import did not produce a result" }],
    };
  }
  return result;
}

function emptyCommit(): ImportCommitResult {
  return {
    ok: false,
    createdProducts: 0,
    updatedProducts: 0,
    skippedProducts: 0,
    createdVariants: 0,
    updatedVariants: 0,
    deactivatedVariants: 0,
    stockChanges: 0,
    issues: [],
  };
}
