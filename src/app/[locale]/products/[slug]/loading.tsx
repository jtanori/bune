/** PDP loading skeleton (audit F-P03). Mirrors gallery + buy-box columns. */
export default function ProductLoading() {
  return (
    <div className="mx-auto max-w-page animate-pulse px-4 py-12 sm:px-6 lg:px-8">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="aspect-square rounded-2xl bg-skeleton-base" />
        </div>
        <div className="space-y-4 lg:col-span-5">
          <div className="h-3 w-40 rounded bg-skeleton-base" />
          <div className="h-8 w-4/5 rounded bg-skeleton-highlight" />
          <div className="h-6 w-24 rounded bg-skeleton-base" />
          <div className="h-20 w-full rounded bg-skeleton-base" />
          <div className="h-11 w-full rounded-lg bg-skeleton-highlight" />
        </div>
      </div>
    </div>
  );
}
