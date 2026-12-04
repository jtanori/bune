import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { categories } from "@/infrastructure/db/schema";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { catalogService } from "@/modules/catalog/service";
import {
  buildMarketingPrompts,
  type PromptLocale,
} from "@/modules/catalog/marketing-prompts";
import { ProductEditTabs } from "./product-edit-tabs";
import { ProductDetailsForm } from "./product-details-form";
import { PromptsPanel } from "./prompts-panel";

export const dynamic = "force-dynamic";

interface EditProductPageProps {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ success?: string; error?: string }>;
}

/**
 * Admin product edit screen (ISS-117 DASH-P1-AC-03 + ISS-116). Server-side
 * `catalog:manage` guard, loads the full product graph, computes the
 * deterministic marketing prompt drafts, and renders the tab container
 * (Details | Prompts). Collaborators/anonymous are redirected.
 */
export default async function EditProductPage({ params, searchParams }: EditProductPageProps) {
  const { locale, id } = await params;
  const { success, error } = await searchParams;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "catalog:manage")) {
    redirect(`/${locale}/admin`);
  }

  const product = await catalogService.getProductById(id);
  if (!product) notFound();

  const categoryRows = await db.select({ id: categories.id, name: categories.name }).from(categories);

  const t = await getTranslations({ locale, namespace: "Admin" });
  const promptLocale: PromptLocale = locale === "es-MX" ? "es-MX" : "en";

  const drafts = buildMarketingPrompts(
    {
      title: product.title,
      description: product.description,
      attributes: product.attributes,
      productType: product.productType,
      variants: (product.variants ?? []).map((v) => ({
        name: v.name,
        priceInCents: v.priceInCents,
        compareAtPriceInCents: v.compareAtPriceInCents,
        currency: v.currency,
      })),
      customOptions: (product.options ?? []).map((o) => ({
        name: o.name,
        type: o.type as "select" | "text" | "checkbox",
        values: o.values.map((val) => val.value),
      })),
    },
    promptLocale,
  );

  const initial = {
    title: product.title,
    slug: product.slug,
    description: product.description ?? "",
    productType: product.productType,
    isArchived: product.isArchived,
    categoryId: product.categoryId ?? null,
    attributes: Object.entries(product.attributes ?? {}).map(([key, value]) => ({ key, value })),
    variants: (product.variants ?? []).map((v) => ({
      id: v.id,
      name: v.name,
      sku: v.sku,
      priceInCents: String(v.priceInCents),
      currency: v.currency,
      compareAtPriceInCents: v.compareAtPriceInCents != null ? String(v.compareAtPriceInCents) : "",
      weightGrams: v.weightGrams != null ? String(v.weightGrams) : "",
      dimensionsJson: v.dimensionsJson ? JSON.stringify(v.dimensionsJson) : "",
      isActive: v.isActive,
      initialStock: String(v.inventoryLevel?.availableStock ?? 0),
    })),
    options: (product.options ?? []).map((o) => ({
      id: o.id,
      name: o.name,
      type: o.type as "select" | "text" | "checkbox",
      required: o.required,
      values: o.values.map((val) => ({
        id: val.id,
        value: val.value,
        priceDeltaInCents: String(val.priceDeltaInCents),
      })),
    })),
  };

  const detailsLabels = {
    save: t("saveProduct"),
    saving: t("savingProduct"),
    detailsSection: t("detailsSection"),
    title: t("productTitle"),
    slug: t("productSlug"),
    description: t("productDescription"),
    productType: t("productType"),
    category: t("category"),
    noCategory: t("noCategory"),
    attributesSection: t("attributesSection"),
    attributesHint: t("attributesHint"),
    attrKey: t("attrKey"),
    attrValue: t("attrValue"),
    addAttribute: t("addAttribute"),
    remove: t("remove"),
    variantsSection: t("variantsSection"),
    variantsHint: t("variantsHint"),
    variantName: t("variantName"),
    sku: t("productSku"),
    price: t("productPrice"),
    currency: t("productCurrency"),
    compareAt: t("compareAtPrice"),
    weightGrams: t("weightGrams"),
    dimensions: t("dimensions"),
    active: t("active"),
    inactive: t("inactive"),
    initialStock: t("initialStockLabel"),
    addVariant: t("addVariant"),
    optionsSection: t("optionsSection"),
    optionsHint: t("optionsHint"),
    optionName: t("optionName"),
    optionType: t("optionType"),
    required: t("required"),
    addValue: t("addValue"),
    addOption: t("addOption"),
    valueLabel: t("valueLabel"),
    valueDelta: t("valueDelta"),
    typeSelect: t("typeSelect"),
    typeText: t("typeText"),
    typeCheckbox: t("typeCheckbox"),
  };

  const promptsLabels = {
    heading: t("promptsHeading"),
    description: t("promptsDescription"),
    copy: t("copyPrompt"),
    copied: t("copiedPrompt"),
    download: t("downloadPrompt"),
    copyHintLabel: t("copyHintLabel"),
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <a href={`/${locale}/admin/products`} className="text-xs font-semibold text-sky-600 hover:underline">
          ← {t("backToProducts")}
        </a>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
          {t("editProduct")}: {product.title}
        </h1>
      </div>

      {success === "saved" && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
          {t("productSaved")}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
          {error === "slug_taken" ? t("slugTakenError") : t("saveFailedError")}
        </div>
      )}

      <ProductEditTabs
        tabs={[
          {
            id: "details",
            label: t("detailsTab"),
            node: (
              <ProductDetailsForm
                productId={product.id}
                locale={locale}
                categories={categoryRows}
                initial={initial}
                labels={detailsLabels}
              />
            ),
          },
          {
            id: "prompts",
            label: t("promptsTab"),
            node: <PromptsPanel drafts={drafts} labels={promptsLabels} />,
          },
        ]}
      />
    </div>
  );
}
