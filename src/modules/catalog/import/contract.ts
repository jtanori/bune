/** Public import contract shared by the server route and the admin client. */
export type ImportFormat = "csv" | "tsv" | "json" | "ndjson";

export interface ImportIssue {
  /** 1-based file row/product index; null for file-level problems. */
  row: number | null;
  field?: string;
  message: string;
  /** Stable machine-readable code for conflicts/limits (optional). */
  code?: string;
}

export interface ImportPreview {
  ok: boolean;
  format: ImportFormat | null;
  fileHash: string;
  /** Signed by the preview route; required by commit for the same actor/file. */
  previewToken: string;
  /** Binds the confirmed create/update/deactivate plan. */
  planHash: string;
  mode: "sync" | "job";
  requiresInventoryCapability: boolean;
  summary: {
    products: number;
    variants: number;
    errors: number;
    create: number;
    update: number;
    skip: number;
    deactivate: number;
  };
  products: Array<{
    row: number;
    slug: string;
    title: string;
    variants: number;
    action: "create" | "update" | "skip";
    deactivates: number;
  }>;
  deactivations: Array<{ row: number; slug: string; sku: string; variantId: string }>;
  issues: ImportIssue[];
}

export interface ImportCommitResult {
  ok: boolean;
  createdProducts: number;
  updatedProducts: number;
  skippedProducts: number;
  createdVariants: number;
  updatedVariants: number;
  deactivatedVariants: number;
  stockChanges: number;
  /** True when an earlier committed run for the same preview was recovered. */
  replayed?: boolean;
  issues: ImportIssue[];
}
