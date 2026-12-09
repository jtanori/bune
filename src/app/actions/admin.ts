"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { catalogService } from "@/modules/catalog/service";
import { isUniqueViolation } from "@/modules/catalog/errors";
import { CreateProductSchema, type UpdateProductInput } from "@/modules/catalog/types";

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

/** Parse optional create-form JSON without silently discarding malformed input. */
function parseOptionalCreateJson(raw: FormDataEntryValue | null): unknown {
  if (raw === null || (typeof raw === "string" && raw.trim() === "")) return undefined;
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function createProductAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const user = await getCurrentUser();
  if (!user || !can(user.role, "catalog:manage")) {
    redirect(`/${locale}/login`);
  }

  const back = (code: string) => `/${locale}/admin/products/new?error=${code}`;

  // Everything below goes through catalogService.createProduct, which is the
  // only write path that validates with CreateProductSchema and runs in a
  // transaction. The previous implementation inserted product -> variant ->
  // inventory in three separate statements and:
  //   - omitted `availableStock` on the inventory row, so every product made
  //     here was created with zero *sellable* stock while the admin screen
  //     showed the entered quantity (DASHBOARD-AUDIT C-02a). Checkout then
  //     threw InsufficientStockError on a product that looked in stock.
  //   - ignored productType/category/attributes/metadata/images/options
  //   - leaked a raw 23505 as a 500 on a duplicate slug or SKU
  // The API route already used the service, so the two surfaces had diverged
  // on the same operation.
  const rawStock = String(formData.get("productInitialStock") ?? "0").trim();
  const initialStock = rawStock === "" ? 0 : Number(rawStock);
  const rawPrice = String(formData.get("productPrice") ?? "").trim();
  const priceInCents = rawPrice === "" ? Number.NaN : Number(rawPrice);

  const unparsed = {
    title: String(formData.get("productTitle") || "").trim(),
    slug: String(formData.get("productSlug") || "").trim(),
    description: String(formData.get("productDescription") || "").trim(),
    productType: String(formData.get("productType") || "physical"),
    categoryId: String(formData.get("categoryId") || "").trim() || undefined,
    attributes: parseOptionalCreateJson(
      formData.get("productAttributes") ?? formData.get("attributes"),
    ),
    metadata: parseOptionalCreateJson(formData.get("metadata") ?? formData.get("productMetadata")),
    images: parseOptionalCreateJson(formData.get("images") ?? formData.get("productImages")),
    options: parseOptionalCreateJson(formData.get("options") ?? formData.get("productOptions")),
    variants: [
      {
        name: String(formData.get("productVariantName") || "Default").trim() || "Default",
        sku: String(formData.get("productSku") || "").trim(),
        priceInCents,
        currency: String(formData.get("productCurrency") || "USD").trim(),
        initialStock,
      },
    ],
  };

  const parsed = CreateProductSchema.safeParse(unparsed);
  if (!parsed.success) {
    // A non-numeric price or stock arrives as NaN and is rejected by the
    // schema's .int()/.nonnegative() rules — the old action wrote NaN into the
    // column instead.
    redirect(back("invalid_input"));
  }

  try {
    const product = await catalogService.createProduct(parsed.data);
    revalidatePath("/[locale]/admin/products", "page");
    revalidatePath("/[locale]", "layout");
    // Land on the product, not back on the empty create form. Landing on the
    // form is part of why the zero-stock bug went unnoticed: the operator never
    // saw the result they had just created.
    redirect(`/${locale}/admin/products/${product.id}/edit?success=created`);
  } catch (error) {
    // Postgres unique violation (slug or SKU). The old code let this escape as
    // a 500; updateProductAction already mapped it to a friendly redirect.
    // `isUniqueViolation` unwraps DrizzleQueryError — reading `.code` directly
    // finds undefined under drizzle 0.45 and the friendly redirect would never
    // fire, which is a bug that only appears on the duplicate path.
    if (isUniqueViolation(error)) {
      redirect(back("duplicate_slug"));
    }
    throw error;
  }
}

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
    // Classify only the typed Postgres unique violation. Matching on arbitrary
    // exception text would let unrelated errors (or provider/database messages
    // that happen to contain "slug") drive the redirect, and is the pattern
    // DBSEC-03 requires us to avoid.
    if (isUniqueViolation(error)) {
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
