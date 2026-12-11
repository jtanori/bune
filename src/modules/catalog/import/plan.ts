import { createHash } from "node:crypto";
import type { CreateProductInput, UpdateProductInput } from "../types";

export type ImportAction = "create" | "update" | "skip";

export interface StockPlan {
  sku: string;
  /** Null for a new variant; its stock is applied through `initialStock`. */
  variantId: string | null;
  mode: "set" | "delta" | "none";
  value: number | null;
}

export interface ProductPlan {
  row: number;
  slug: string;
  action: ImportAction;
  productId: string | null;
  input: CreateProductInput | UpdateProductInput;
  deactivateVariantIds: string[];
  /** The same deactivations with their SKU, for the preview/UI. */
  deactivateVariants: Array<{ id: string; sku: string }>;
  stock: StockPlan[];
  images: "preserve" | "replace";
  /** Hash of the stored rows this plan will overwrite; empty for a create. */
  existingVersion: string;
}

export interface ImportPlan {
  products: ProductPlan[];
  hasStockChanges: boolean;
  requiresInventoryCapability: boolean;
}

export interface ImportSummary {
  products: number;
  variants: number;
  errors: number;
  create: number;
  update: number;
  skip: number;
  deactivate: number;
}

export interface ClassifiedCatalog {
  plan: ImportPlan;
  issues: import("./contract").ImportIssue[];
  summary: ImportSummary;
}

export class PlanDepthError extends Error {
  constructor() {
    super("Nested import fields exceed the supported depth");
    this.name = "PlanDepthError";
  }
}

function stableStringify(value: unknown, depth = 0): string {
  if (depth > 50) throw new PlanDepthError();
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item, depth + 1)).join(",")}]`;
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key], depth + 1)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Stable plan identity. It covers the action, the rows the plan targets, the
 * values it will write, deactivations, stock intents, and a version of the
 * stored product/variant/option/image rows. Current stock totals are excluded:
 * a delta must apply to the total at commit time.
 */
export function hashPlan(plan: ImportPlan): string {
  const projection = {
    hasStockChanges: plan.hasStockChanges,
    requiresInventoryCapability: plan.requiresInventoryCapability,
    products: plan.products.map((product) => ({
      row: product.row,
      slug: product.slug,
      action: product.action,
      productId: product.productId,
      existingVersion: product.existingVersion,
      images: product.images,
      deactivateVariantIds: [...product.deactivateVariantIds].sort(),
      stock: [...product.stock]
        .map((entry) => ({
          sku: entry.sku,
          variantId: entry.variantId,
          mode: entry.mode,
          value: entry.value,
        }))
        .sort((left, right) => left.sku.localeCompare(right.sku)),
      input: product.input,
    })),
  };
  return createHash("sha256").update(stableStringify(projection)).digest("hex");
}
