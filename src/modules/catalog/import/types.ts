import type { ImportFormat, ImportIssue } from "./contract";

export type {
  ImportCommitResult,
  ImportFormat,
  ImportIssue,
  ImportPreview,
} from "./contract";

export interface RawVariant {
  row: number;
  sku: string;
  name: string;
  priceInCents: number;
  currency: string;
  options: Record<string, string>;
  initialStock: number;
  compareAtPriceInCents?: number | null;
  weightGrams?: number | null;
  dimensionsJson?: Record<string, number> | null;
}

export interface RawProduct {
  row: number;
  slug: string;
  title: string;
  description?: string;
  categorySlug?: string;
  productType?: string;
  attributes: Record<string, string>;
  metadata: Record<string, unknown>;
  images: unknown[];
  options: unknown[];
  variants: RawVariant[];
}

export interface ParsedCatalog {
  format: ImportFormat | null;
  products: RawProduct[];
  issues: ImportIssue[];
  /** Product records for JSON/NDJSON; variant rows for CSV/TSV. */
  records: number;
}
