import { inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { categories, productVariants, products } from "@/infrastructure/db/schema";
import { CreateProductSchema, type CreateProductInput } from "../types";
import type { ImportIssue, ParsedCatalog } from "./types";

export const MAX_IMPORT_RECORDS = 5_000;
export const MAX_IMPORT_VARIANTS = 5_000;

export interface ValidatedProduct {
  /** Source row/index to preserve when validation filters other products. */
  row: number;
  input: CreateProductInput;
}

export interface ValidatedCatalog {
  valid: ValidatedProduct[];
  issues: ImportIssue[];
  summary: { products: number; variants: number; errors: number };
}

/**
 * Resolve categories, enforce duplicate rules, and validate every product with
 * the same schema the product form uses. No writes.
 */
export async function validateParsedCatalog(
  parsed: ParsedCatalog,
  options: { createOnly: boolean } = { createOnly: true },
): Promise<ValidatedCatalog> {
  const issues: ImportIssue[] = [...parsed.issues];
  const variantCount = parsed.products.reduce((sum, product) => sum + product.variants.length, 0);
  if (parsed.records > MAX_IMPORT_RECORDS || variantCount > MAX_IMPORT_VARIANTS) {
    // Reject before any duplicate/category lookups so an over-limit batch does
    // not consume database work beyond the record cap.
    issues.push({
      row: null,
      message:
        variantCount > MAX_IMPORT_VARIANTS
          ? `The file has ${variantCount} variants; the limit is ${MAX_IMPORT_VARIANTS}`
          : `The file has ${parsed.records} records; the limit is ${MAX_IMPORT_RECORDS}`,
    });
    return {
      valid: [],
      issues,
      summary: { products: 0, variants: 0, errors: issues.length },
    };
  }

  const slugRows = new Map<string, number>();
  const skuRows = new Map<string, number>();
  for (const product of parsed.products) {
    const slug = product.slug.trim().toLowerCase();
    const previousSlug = slugRows.get(slug);
    if (previousSlug !== undefined) {
      issues.push({
        row: product.row,
        field: "slug",
        message: `Duplicate slug "${slug}" (first on row ${previousSlug})`,
      });
    } else {
      slugRows.set(slug, product.row);
    }
    for (const variant of product.variants) {
      const previousSku = skuRows.get(variant.sku);
      if (previousSku !== undefined) {
        issues.push({
          row: variant.row,
          field: "sku",
          message: `Duplicate SKU "${variant.sku}" (first on row ${previousSku})`,
        });
      } else {
        skuRows.set(variant.sku, variant.row);
      }
    }
  }

  const slugs = [...slugRows.keys()];
  const skus = [...skuRows.keys()];
  if (slugs.length > 0) {
    const existing = await db
      .select({ slug: products.slug })
      .from(products)
      .where(inArray(products.slug, slugs));
    for (const row of existing) {
      issues.push({
        row: slugRows.get(row.slug) ?? null,
        field: "slug",
        message: `Product slug "${row.slug}" already exists (create-only import)`,
      });
    }
  }
  if (skus.length > 0) {
    const existing = await db
      .select({ sku: productVariants.sku })
      .from(productVariants)
      .where(inArray(productVariants.sku, skus));
    for (const row of existing) {
      issues.push({
        row: skuRows.get(row.sku) ?? null,
        field: "sku",
        message: `Variant SKU "${row.sku}" already exists (create-only import)`,
      });
    }
  }

  const categorySlugs = Array.from(
    new Set(
      parsed.products
        .map((product) => product.categorySlug?.trim())
        .filter((slug): slug is string => Boolean(slug)),
    ),
  );
  const categoryRows =
    categorySlugs.length > 0
      ? await db
          .select({ id: categories.id, slug: categories.slug })
          .from(categories)
          .where(inArray(categories.slug, categorySlugs))
      : [];
  const categoryBySlug = new Map(categoryRows.map((row) => [row.slug, row.id]));

  const valid: ValidatedProduct[] = [];
  for (const product of parsed.products) {
    const categorySlug = product.categorySlug?.trim();
    if (categorySlug && !categoryBySlug.has(categorySlug)) {
      issues.push({
        row: product.row,
        field: "categorySlug",
        message: `Unknown category slug "${categorySlug}"`,
      });
      continue;
    }

    const candidate = {
      title: product.title,
      slug: product.slug.trim().toLowerCase(),
      description: product.description,
      categoryId: categorySlug ? categoryBySlug.get(categorySlug) : undefined,
      productType: product.productType,
      attributes: product.attributes,
      metadata: product.metadata,
      variants: product.variants.map((variant) => ({
        name: variant.name,
        sku: variant.sku,
        priceInCents: variant.priceInCents,
        currency: variant.currency,
        options: variant.options,
        initialStock: variant.initialStock,
        compareAtPriceInCents: variant.compareAtPriceInCents ?? undefined,
        weightGrams: variant.weightGrams ?? undefined,
        dimensionsJson: variant.dimensionsJson ?? undefined,
      })),
      images: product.images,
      options: product.options,
    };

    const parsedProduct = CreateProductSchema.safeParse(candidate);
    if (!parsedProduct.success) {
      for (const issue of parsedProduct.error.issues) {
        issues.push({
          row: product.row,
          field: issue.path.join(".") || undefined,
          message: issue.message,
        });
      }
      continue;
    }
    valid.push({ row: product.row, input: parsedProduct.data });
  }

  const variants = valid.reduce((sum, entry) => sum + entry.input.variants.length, 0);
  return {
    valid,
    issues,
    summary: { products: valid.length, variants, errors: issues.length },
  };
}
