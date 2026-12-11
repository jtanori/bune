/** Public import contract shared by the server route and the admin client. */
export type ImportFormat = "csv" | "tsv" | "json" | "ndjson";

export interface ImportIssue {
  /** 1-based file row/product index; null for file-level problems. */
  row: number | null;
  field?: string;
  message: string;
}

export interface ImportPreview {
  ok: boolean;
  format: ImportFormat | null;
  fileHash: string;
  /** Signed by the preview route; required by commit for the same actor/file. */
  previewToken: string;
  summary: { products: number; variants: number; errors: number };
  products: Array<{ row: number; slug: string; title: string; variants: number }>;
  issues: ImportIssue[];
}

export interface ImportCommitResult {
  ok: boolean;
  createdProducts: number;
  createdVariants: number;
  /** True when an earlier committed run for the same preview was recovered. */
  replayed?: boolean;
  issues: ImportIssue[];
}
