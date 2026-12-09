import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { Select } from "@/components/ui/select";
import type { CatalogFilters } from "@/modules/catalog/browse-filters";

/**
 * Catalog filter bar (ISS-190 / #176).
 *
 * Route-owned, extracted from `page.tsx` so the page stays inside the
 * 250-line surface budget. It is a GET form over shared atoms only
 * (design-system §4.2) — no raw controls — and it carries the two filter
 * values that have no UI yet (`type`, and every `attr_*` facet from ISS-113) as
 * hidden inputs, so submitting a narrower search never silently drops them.
 *
 * A filter change resets `page` by omission: the form does not post it.
 */
export function CatalogFilterBar({
  filters,
  categories,
  labels,
}: {
  filters: CatalogFilters;
  categories: Array<{ id: string; slug: string; name: string }>;
  labels: {
    searchPlaceholder: string;
    allCategories: string;
    allStock: string;
    inStockOnly: string;
    sortFeatured: string;
    sortPriceAsc: string;
    sortPriceDesc: string;
    apply: string;
  };
}) {
  const { q, category, productType, inStock, sort, attributes } = filters;

  return (
    <form method="GET" className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-4">
      {attributes.map((facet) => (
        <NativeHiddenInput key={facet.key} name={`attr_${facet.key}`} value={facet.value} />
      ))}
      {/* The type select is ISS-192; preserve the value meanwhile. */}
      {productType && <NativeHiddenInput name="type" value={productType} />}
      <Input
        type="search"
        name="q"
        defaultValue={q}
        placeholder={labels.searchPlaceholder}
        aria-label={labels.searchPlaceholder}
      />
      <Select
        name="category"
        defaultValue={category}
        aria-label={labels.allCategories}
        options={[
          { value: "", label: labels.allCategories },
          ...categories.map((item) => ({ value: item.slug, label: item.name })),
        ]}
      />
      <Select
        name="inStock"
        defaultValue={inStock ? "1" : ""}
        aria-label={labels.inStockOnly}
        options={[
          { value: "", label: labels.allStock },
          { value: "1", label: labels.inStockOnly },
        ]}
      />
      <div className="flex gap-4">
        <Select
          name="sort"
          defaultValue={sort}
          aria-label={labels.sortFeatured}
          options={[
            { value: "featured", label: labels.sortFeatured },
            { value: "price-asc", label: labels.sortPriceAsc },
            { value: "price-desc", label: labels.sortPriceDesc },
          ]}
        />
        <Button type="submit" variant="primary">
          {labels.apply}
        </Button>
      </div>
    </form>
  );
}
