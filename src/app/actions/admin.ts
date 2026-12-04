"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/infrastructure/db/client";
import { products, productVariants, inventoryLevels } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { catalogService } from "@/modules/catalog/service";
import type { UpdateProductInput } from "@/modules/catalog/types";

/** Parse a JSON hidden field into an array, tolerating empty/invalid input. */
function parseJsonArray<T>(raw: FormDataEntryValue | null): T[] {
  if (typeof raw !== "string" || raw.trim() === "") return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** Parse a JSON hidden field into a record, tolerating empty/invalid input. */
function parseJsonObject(raw: FormDataEntryValue | null): Record<string, string> {
  if (typeof raw !== "string" || raw.trim() === "") return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, string>;
    }
    return {};
  } catch {
    return {};
  }
}

export async function createProductAction(formData: FormData): Promise<void> {
  const title = String(formData.get("productTitle") || "").trim();
  const slug = String(formData.get("productSlug") || "").trim();
  const description = String(formData.get("productDescription") || "").trim();
  const variantName = String(formData.get("productVariantName") || "Default").trim();
  const sku = String(formData.get("productSku") || "").trim();
  const priceInCents = parseInt(String(formData.get("productPrice") || "0"), 10);
  const currency = String(formData.get("productCurrency") || "USD").trim();
  const initialStock = parseInt(String(formData.get("productInitialStock") || "0"), 10);
  const locale = String(formData.get("locale") || "en");
  const user = await getCurrentUser();
  if (!user || !can(user.role, "catalog:manage")) {
    throw new Error("Forbidden: catalog:manage required");
  }

  if (!title || !slug || !sku || priceInCents <= 0) {
    redirect(`/${locale}/admin/products/new?error=invalid_input`);
  }

  // Create product
  const [product] = await db
    .insert(products)
    .values({
      title,
      slug,
      description,
    })
    .returning({ id: products.id });

  if (!product) {
    redirect(`/${locale}/admin/products/new?error=create_failed`);
  }

  // Create variant
  const [variant] = await db
    .insert(productVariants)
    .values({
      productId: product.id,
      name: variantName,
      sku,
      priceInCents,
      currency,
      options: {},
      isActive: true,
    })
    .returning({ id: productVariants.id });

  if (!variant) {
    redirect(`/${locale}/admin/products/new?error=variant_failed`);
  }

  // Create inventory level
  await db
    .insert(inventoryLevels)
    .values({
      variantId: variant.id,
      totalStock: initialStock,
      reservedStock: 0,
    });

  redirect(`/${locale}/admin/products/new?success=created`);
}

/**
 * Save an existing product (ISS-117 DASH-P1-AC-03). Server-side `catalog:manage`
 * guard (not layout-only). Nested variant/option/attribute rows arrive as JSON
 * hidden fields written by the client editor; the catalog service reconciles
 * them by id in one transaction. Maps validation/slug collisions to a redirect
 * with an error code so the merchant never sees a raw stack.
 */
export async function updateProductAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "catalog:manage")) {
    throw new Error("Forbidden: catalog:manage required");
  }

  const productId = String(formData.get("productId") || "");
  const locale = String(formData.get("locale") || "en");
  const back = `/${locale}/admin/products/${productId}/edit`;
  if (!productId) {
    redirect(`/${locale}/admin/products?error=invalid_input`);
  }

  const variants = parseJsonArray<NonNullable<UpdateProductInput["variants"]>[number]>(
    formData.get("variants"),
  );
  const options = parseJsonArray<NonNullable<UpdateProductInput["options"]>[number]>(
    formData.get("options"),
  );
  const attributes = parseJsonObject(formData.get("attributes"));

  const categoryIdRaw = String(formData.get("categoryId") || "").trim();

  const input: UpdateProductInput = {
    title: String(formData.get("title") || "").trim(),
    slug: String(formData.get("slug") || "").trim(),
    description: String(formData.get("description") || "").trim() || null,
    productType: (String(formData.get("productType") || "physical").trim() ||
      "physical") as UpdateProductInput["productType"],
    isArchived: formData.get("isArchived") === "on",
    attributes,
    categoryId: categoryIdRaw === "" ? null : categoryIdRaw,
    variants: variants.length > 0 ? variants : [],
    options,
  };

  try {
    await catalogService.updateProduct(productId, input);
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    // Unique violation on slug (or any constraint failure) → friendly redirect.
    if (/duplicate key|unique|slug/i.test(message)) {
      redirect(`${back}?error=slug_taken`);
    }
    redirect(`${back}?error=save_failed`);
  }

  revalidatePath(`/${locale}/admin/products`);
  revalidatePath(back);
  revalidatePath(`/${locale}/admin`);
  redirect(`${back}?success=saved`);
}

/** Archive (soft-delete) a product — reversible via the edit screen (ISS-117). */
export async function archiveProductAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "catalog:manage")) {
    throw new Error("Forbidden: catalog:manage required");
  }
  const productId = String(formData.get("productId") || "");
  const locale = String(formData.get("locale") || "en");
  if (!productId) {
    redirect(`/${locale}/admin/products?error=invalid_input`);
  }
  await catalogService.archiveProduct(productId);
  revalidatePath(`/${locale}/admin/products`);
  revalidatePath(`/${locale}/admin`);
  redirect(`/${locale}/admin/products?success=archived`);
}
