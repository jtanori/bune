"use server";

import { redirect } from "next/navigation";
import { db } from "@/infrastructure/db/client";
import { products, productVariants, inventoryLevels } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";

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
