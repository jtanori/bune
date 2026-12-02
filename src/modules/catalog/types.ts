import { z } from "zod";

export const CreateProductSchema = z.object({
  title: z.string().min(1, "Title is required").max(255),
  slug: z.string().min(1).max(255).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be kebab-case"),
  description: z.string().optional(),
  categoryId: z.string().uuid().optional(),
  variants: z
    .array(
      z.object({
        name: z.string().min(1),
        sku: z.string().min(1).max(100),
        priceInCents: z.number().int().nonnegative(),
        currency: z.enum(["USD", "MXN", "EUR", "CAD"]).default("USD"),
        options: z.record(z.string()).default({}),
        initialStock: z.number().int().nonnegative().default(0),
      })
    )
    .min(1, "At least one variant is required"),
  images: z
    .array(
      z.object({
        url: z.string().url(),
        altText: z.string().optional(),
        sortOrder: z.number().int().default(0),
      })
    )
    .optional(),
  metadata: z.record(z.unknown()).default({}),
});

export type CreateProductInput = z.input<typeof CreateProductSchema>;
