export type ImportFormat = "csv" | "tsv" | "json" | "ndjson";

export interface ImportIssue {
  /** 1-based file row/product index; null for file-level problems. */
  row: number | null;
  field?: string;
  message: string;
}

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
  /** Product + variant records, used for the 5,000-record cap. */
  records: number;
}

export interface ImportPreview {
  ok: boolean;
  format: ImportFormat | null;
  fileHash: string;
  summary: { products: number; variants: number; errors: number };
  products: Array<{ row: number; slug: string; title: string; variants: number }>;
  issues: ImportIssue[];
}

export interface ImportCommitResult {
  ok: boolean;
  createdProducts: number;
  createdVariants: number;
  issues: ImportIssue[];
}
