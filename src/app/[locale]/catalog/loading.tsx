import { StorefrontTemplate } from "@/components/surfaces/storefront-template";

/** Catalog loading skeleton (audit F-P03). Mirrors the 12-card grid. */
export default function CatalogLoading() {
  return (
    <StorefrontTemplate state="loading">
      <div className="mx-auto max-w-page animate-pulse px-4 py-12 sm:px-6 lg:px-8">
        <div className="h-8 w-56 rounded bg-skeleton-highlight" />
        <div className="mt-2 h-4 w-96 max-w-full rounded bg-skeleton-base" />
        <div className="mt-8 flex gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-9 w-28 rounded-lg bg-skeleton-base" />
          ))}
        </div>
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="overflow-hidden rounded-xl border border-border-subtle">
              <div className="aspect-square bg-skeleton-base" />
              <div className="space-y-2 p-4">
                <div className="h-4 w-3/4 rounded bg-skeleton-highlight" />
                <div className="h-4 w-1/3 rounded bg-skeleton-base" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </StorefrontTemplate>
  );
}
