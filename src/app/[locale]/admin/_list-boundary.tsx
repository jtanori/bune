import { Suspense, type ComponentType } from "react";
import AdminLoading from "./_list-loading";

/** Re-key the data boundary when filters/pages change, not just on first entry.
 * The page still owns authorization, queries, and the ready/empty decision.
 * Rejections reach admin/error.tsx; never turn a failed query into empty data.
 */
export function withListBoundary<Props extends { searchParams: Promise<unknown> }>(
  Page: ComponentType<Props>,
) {
  return async function AdminListRoute(props: Props) {
    const query = await props.searchParams;
    return (
      <Suspense key={JSON.stringify(query)} fallback={<AdminLoading />}>
        <Page {...props} />
      </Suspense>
    );
  };
}
