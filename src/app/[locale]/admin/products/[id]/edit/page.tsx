import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { categories } from "@/infrastructure/db/schema";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { catalogService } from "@/modules/catalog/service";
import { buildMarketingPrompts, type PromptLocale } from "@/modules/catalog/marketing-prompts";
import { productImageUrl } from "@/modules/catalog/image-upload";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { Alert } from "@/components/ui/alert";
import { ProductEditTabs } from "./product-edit-tabs";
import { ProductDetailsForm } from "./product-details-form";
import { PromptsPanel } from "./prompts-panel";
import { ProductImagesPanel } from "./product-images-panel";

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

  const categoryRows = await db
    .select({ id: categories.id, name: categories.name })
    .from(categories);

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

  const imageLabels = {
    sectionTitle: t("imagesSectionTitle"),
    sectionHint: t("imagesSectionHint"),
    savedBanner: t("imageUploaded"),
    removedBanner: t("imageRemoved"),
    removeFailed: t("imageRemoveFailed"),
    dropHere: t("imageDropHere"),
    browse: t("imageBrowse"),
    limits: t("imageLimits"),
    altLabel: t("imageAltLabel"),
    altPlaceholder: t("imageAltPlaceholder"),
    upload: t("imageUpload"),
    uploading: t("imageUploading"),
    remove: t("remove"),
    removeLabel: t("clearRejections"),
    retry: t("imageRetry"),
    emptyTitle: t("noFiles"),
    emptyHint: t("noFilesHint"),
    rejectType: t("imageRejectType"),
    rejectSize: t("imageRejectSize"),
    rejectCount: t("imageRejectCount"),
    rejectEmpty: t("imageRejectEmpty"),
    rejectDuplicate: t("imageRejectDuplicate"),
    rejectAltLength: t("imageRejectAltLength"),
    rejectUploadFailed: t("imageRejectUploadFailed"),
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
    <AdminTemplate
      title={`${t("editProduct")}: ${product.title}`}
      breadcrumbs={[
        { label: t("products"), href: `/${locale}/admin/products` },
        { label: product.title },
      ]}
      data-testid="admin-product-edit"
    >
      {success === "saved" && (
        <Alert tone="success" data-testid="product-saved">
          {t("productSaved")}
        </Alert>
      )}
      {error && (
        <Alert tone="danger" live="assertive" data-testid="product-save-error">
          {error === "slug_taken" ? t("slugTakenError") : t("saveFailedError")}
        </Alert>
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
            // State 10 lives here: the gallery is where images are dropped, and
            // an image-less product says so instead of showing an empty frame.
            id: "images",
            label: t("imagesTab"),
            node: (
              <ProductImagesPanel
                productId={product.id}
                initialImages={(product.images ?? []).map((image) => ({
                  id: image.id,
                  url: productImageUrl(product.id, image.id, image.url),
                  name: image.url.split("/").pop() ?? image.url,
                  altText: image.altText,
                  sortOrder: image.sortOrder,
                }))}
                labels={imageLabels}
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
    </AdminTemplate>
  );
}
