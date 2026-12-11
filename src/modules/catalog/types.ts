import { z } from "zod";

// ---------------------------------------------------------------------------
// Purchase-time customizations (ISS-115)
// ---------------------------------------------------------------------------

export const ProductOptionTypeSchema = z.enum(["select", "text", "checkbox"]);
export type ProductOptionType = z.infer<typeof ProductOptionTypeSchema>;

export const MAX_PRODUCT_IMAGES = 10;

export const ProductImageSchema = z.object({
  url: z
    .string()
    .url()
    .refine((value) => /^https?:\/\//i.test(value), "Image URL must be HTTP(S)"),
  altText: z.string().max(255).optional(),
  sortOrder: z.number().int().default(0),
});

/** Max length for free-text customizations (type "text"). */
export const OPTION_TEXT_MAX_LENGTH = 200;

export const CreateProductSchema = z.object({
  title: z.string().min(1, "Title is required").max(255),
  slug: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be kebab-case"),
  description: z.string().max(10000).optional(),
  categoryId: z.string().uuid().optional(),
  /** `physical` | `digital` | `booking` | `service` (ISS-113/117). */
  productType: z.enum(["physical", "digital", "booking", "service"]).default("physical"),
  /** Public, filterable product specs (ISS-113). */
  attributes: z.record(z.string(), z.string()).default({}),
  variants: z
    .array(
      z.object({
        name: z.string().min(1),
        sku: z.string().trim().min(1).max(100),
        priceInCents: z.number().int().nonnegative(),
        currency: z.enum(["USD", "MXN", "EUR", "CAD"]).default("USD"),
        options: z.record(z.string(), z.string()).default({}),
        isActive: z.boolean().default(true),
        initialStock: z.number().int().nonnegative().default(0),
        compareAtPriceInCents: z.number().int().nonnegative().nullable().optional(),
        weightGrams: z.number().int().nonnegative().nullable().optional(),
        dimensionsJson: z.record(z.string(), z.number()).nullable().optional(),
      }),
    )
    .min(1, "At least one variant is required"),
  images: z.array(ProductImageSchema).max(MAX_PRODUCT_IMAGES).optional(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  // Purchase-time customizations (ISS-115). Shape rules per type:
  // - "select": at least one value (pick one at purchase time)
  // - "checkbox": exactly one value (the add-on label + optional price delta)
  // - "text": no values (free text captured per line item)
  options: z
    .array(
      z
        .object({
          name: z.string().min(1).max(255),
          type: ProductOptionTypeSchema,
          required: z.boolean().default(false),
          sortOrder: z.number().int().default(0),
          values: z
            .array(
              z.object({
                value: z.string().min(1).max(255),
                priceDeltaInCents: z.number().int().default(0),
                sortOrder: z.number().int().default(0),
              }),
            )
            .default([]),
        })
        .superRefine((option, ctx) => {
          if (option.type === "select" && option.values.length < 1) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Select options require at least one value",
            });
          }
          if (option.type === "checkbox" && option.values.length !== 1) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Checkbox options require exactly one value",
            });
          }
          if (option.type === "text" && option.values.length > 0) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Text options cannot have values",
            });
          }
        }),
    )
    .default([]),
});

export type CreateProductInput = z.input<typeof CreateProductSchema>;

/** Known product types (the DB column is plain text; this guides the edit UI). */
export const ProductTypeSchema = z.enum(["physical", "digital", "booking", "service"]);
export type ProductType = z.infer<typeof ProductTypeSchema>;

/**
 * Admin product edit input (ISS-117 DASH-P1-AC-03). Reconciles child rows by
 * id: a row with an `id` is updated, one without is inserted. Existing rows are
 * never deleted — variants are deactivated via `isActive` instead (order_items
 * / cart_items / bookings hold references), and options are left intact so
 * in-flight carts keep resolving. Covers the ISS-113 sale/logistics fields and
 * the ISS-115 customization options.
 */
export const UpdateProductSchema = z.object({
  title: z.string().min(1).max(255),
  slug: z
    .string()
    .min(1)
    .max(255)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be kebab-case"),
  description: z.string().max(10000).optional().nullable(),
  productType: ProductTypeSchema.default("physical"),
  /** Absent preserves the stored archive state. */
  isArchived: z.boolean().optional(),
  attributes: z.record(z.string(), z.string()).default({}),
  categoryId: z.string().uuid().nullable().optional(),
  images: z.array(ProductImageSchema).max(MAX_PRODUCT_IMAGES).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  variants: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        name: z.string().min(1).max(255),
        sku: z.string().trim().min(1).max(100),
        priceInCents: z.number().int().nonnegative(),
        currency: z.enum(["USD", "MXN", "EUR", "CAD"]).default("USD"),
        compareAtPriceInCents: z.number().int().nonnegative().nullable().optional(),
        weightGrams: z.number().int().nonnegative().nullable().optional(),
        dimensionsJson: z.record(z.string(), z.number()).nullable().optional(),
        /** SKU-defining axes; absent preserves the stored object. */
        options: z.record(z.string(), z.string()).optional(),
        isActive: z.boolean().default(true),
        /** Only used when inserting a new variant (no id). */
        initialStock: z.number().int().nonnegative().default(0),
      }),
    )
    .min(1, "At least one variant is required"),
  options: z
    .array(
      z
        .object({
          id: z.string().uuid().optional(),
          name: z.string().min(1).max(255),
          type: ProductOptionTypeSchema,
          required: z.boolean().default(false),
          sortOrder: z.number().int().default(0),
          values: z
            .array(
              z.object({
                id: z.string().uuid().optional(),
                value: z.string().min(1).max(255),
                priceDeltaInCents: z.number().int().default(0),
                sortOrder: z.number().int().default(0),
              }),
            )
            .default([]),
        })
        .superRefine((option, ctx) => {
          if (option.type === "select" && option.values.length < 1) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Select options require at least one value",
            });
          }
          if (option.type === "checkbox" && option.values.length !== 1) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Checkbox options require exactly one value",
            });
          }
          if (option.type === "text" && option.values.length > 0) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Text options cannot have values",
            });
          }
        }),
    )
    .default([]),
});

export type UpdateProductInput = z.input<typeof UpdateProductSchema>;

/**
 * Client-supplied selection for one option. Only references are accepted —
 * value labels and price deltas are always resolved server-side from
 * product_option_values, never from client input.
 */
export const OptionSelectionSchema = z.union([
  z.object({ valueId: z.string().uuid() }),
  z.object({ text: z.string().min(1).max(OPTION_TEXT_MAX_LENGTH) }),
]);

/** Selections keyed by option id: `{ "<optionId>": { valueId } | { text } }`. */
export const SelectedOptionsInputSchema = z.record(z.string(), OptionSelectionSchema);
export type SelectedOptionsInput = z.infer<typeof SelectedOptionsInputSchema>;

/** Definition shape used by the pure validation/resolution helpers. */
export interface OptionValueDefinition {
  id: string;
  value: string;
  priceDeltaInCents: number;
}

export interface OptionDefinition {
  id: string;
  name: string;
  type: ProductOptionType;
  required: boolean;
  values: OptionValueDefinition[];
}

/** Server-resolved selection, ordered by option sort order. */
export interface ResolvedSelectedOption {
  optionId: string;
  optionName: string;
  valueType: ProductOptionType;
  /** Purchased label for select/checkbox values. */
  valueLabel?: string;
  /** Purchased free text for text options. */
  text?: string;
  priceDeltaInCents: number;
}
