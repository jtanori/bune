import type { ImportFormat, ImportIssue } from "./contract";

export type { ImportCommitResult, ImportFormat, ImportIssue, ImportPreview } from "./contract";

/** Which optional product fields the source actually supplied. */
export interface RawProductPresence {
  description: boolean;
  categorySlug: boolean;
  productType: boolean;
  attributes: boolean;
  metadata: boolean;
  images: boolean;
  options: boolean;
}

/** Which optional variant fields the source actually supplied. */
export interface RawVariantPresence {
  currency: boolean;
  options: boolean;
  stock: boolean;
  stockMode: boolean;
  isActive: boolean;
  compareAtPriceInCents: boolean;
  weightGrams: boolean;
  dimensionsJson: boolean;
}

export interface RawVariant {
  row: number;
  sku: string;
  name: string;
  priceInCents: number;
  currency: string;
  options: Record<string, string>;
  /** Parsed stock value; `stockProvided` says whether a numeric value was supplied. */
  initialStock: number;
  stockProvided: boolean;
  stockMode?: "set" | "delta";
  isActive?: boolean;
  compareAtPriceInCents?: number | null;
  weightGrams?: number | null;
  dimensionsJson?: Record<string, number> | null;
  presence: RawVariantPresence;
}

export interface RawProduct {
  row: number;
  slug: string;
  title: string;
  /** `null` means an explicitly supplied empty value that should clear. */
  description?: string | null;
  categorySlug?: string | null;
  productType?: string;
  attributes: Record<string, string>;
  metadata: Record<string, unknown>;
  images: unknown[];
  options: unknown[];
  presence: RawProductPresence;
  variants: RawVariant[];
}

export interface ParsedCatalog {
  format: ImportFormat | null;
  products: RawProduct[];
  issues: ImportIssue[];
  /** Product records for JSON/NDJSON; variant rows for CSV/TSV. */
  records: number;
}
