import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter, type ListQuery } from "../_pagination";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { deliverables, jobs, orders } from "@/infrastructure/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { retryJobAction } from "@/app/actions/portal";
import { PresignedLinkButton } from "./presigned-link-button";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";
import {
  isFallbackDeliverable,
  isSkippedDeliverable,
} from "@/modules/ai-deliverables/cost-controls";

export const dynamic = "force-dynamic";

interface AdminDeliverablesPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<ListQuery>;
}

/**
 * Deliverables viewer (ISS-117 DASH-P3-AC-02): per-order deliverable status
 * with on-demand presigned download links, plus failed generation jobs with
 * re-enqueue (retry reuses the jobs-service retry path). Viewing requires
 * `orders:view_all`; the re-enqueue button only renders for actors that also
 * hold `jobs:manage`.
 */
async function AdminDeliverablesPage({
  params,
  searchParams,
  canRetry,
}: AdminDeliverablesPageProps & { canRetry: boolean }) {
  const { locale } = await params;
  const query = await searchParams;
  const page = pageNumber(query.page);
  const failedPage = pageNumber(query.failedPage);

  const t = await getTranslations({ locale, namespace: "Admin" });

  const [result, failedResult] = await Promise.all([
    db
      .select({
        deliverable: deliverables,
        orderNumber: orders.orderNumber,
      })
      .from(deliverables)
      .leftJoin(orders, eq(deliverables.orderId, orders.id))
      .orderBy(desc(deliverables.createdAt), desc(deliverables.id))
      .limit(PAGE_SIZE + 1)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select()
      .from(jobs)
      .where(and(eq(jobs.queue, "deliverables"), eq(jobs.status, "failed")))
      .orderBy(desc(jobs.createdAt), desc(jobs.id))
      .limit(PAGE_SIZE + 1)
      .offset((failedPage - 1) * PAGE_SIZE),
  ]);

  const rows = result.slice(0, PAGE_SIZE);
  const failedGenerationJobs = failedResult.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/deliverables`,
    query,
    page,
    result.length > PAGE_SIZE,
    "page",
    t("generatedDeliverables"),
  );
  const failedFooter = await paginationFooter(
    locale,
    `/${locale}/admin/deliverables`,
    query,
    failedPage,
    failedResult.length > PAGE_SIZE,
    "failedPage",
    t("failedGenerations"),
  );

  return (
    <AdminTemplate
      title={t("deliverables")}
      description={t("deliverablesSubtitle")}
      data-testid="admin-deliverables"
    >
      {/* Generated deliverables */}
      <AdminFormSection title={t("generatedDeliverables")}>
        <AdminDataTable
          caption={t("generatedDeliverables")}
          columns={[
            { id: "title", header: t("deliverableTitle") },
            { id: "orderNumber", header: t("orderNumber") },
            { id: "generator", header: t("generatorColumn") },
            { id: "tokens", header: t("tokensColumn"), align: "end" },
            { id: "cost", header: t("costColumn"), align: "end" },
            { id: "fileSize", header: t("fileSize") },
            { id: "placedOn", header: t("placedOn") },
            { id: "actions", header: t("actions"), align: "end" },
          ]}
          rows={rows}
          footer={footer}
          rowKey={({ deliverable }) => deliverable.id}
          emptyTitle={t("noDeliverablesYet")}
          renderRow={({ deliverable, orderNumber }) => {
            const metadata = (deliverable.metadata ?? {}) as Record<string, unknown>;
            const tokens = Math.round(
              Number((metadata.tokens as { totalTokens?: number } | undefined)?.totalTokens ?? 0),
            );
            const costUsd = Number(metadata.costUsd ?? 0);
            const skipped = isSkippedDeliverable(metadata);
            const fallback = isFallbackDeliverable(metadata);
            return (
              <TableRow>
                <TableCell className="font-medium">
                  <div className="flex flex-wrap items-center gap-2">
                    {deliverable.title}
                    {skipped && (
                      <AdminStatusBadge
                        status="skipped"
                        tone="warning"
                        label={t("skippedBudget")}
                      />
                    )}
                    {fallback && (
                      <AdminStatusBadge
                        status="fallback"
                        tone="warning"
                        label={t("llmFallbackLabel")}
                        title={String(metadata.fallbackReason ?? "")}
                      />
                    )}
                  </div>
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {orderNumber ? (
                    <a
                      href={`/${locale}/admin/orders/${orderNumber}`}
                      className="text-fg-link underline-offset-2 hover:text-fg-link-hover hover:underline"
                    >
                      {orderNumber}
                    </a>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="font-mono text-xs text-fg-muted">
                  {String(metadata.generator ?? "—")}
                  <span className="ml-1 text-2xs text-fg-subtle">
                    {String(metadata.model ?? "")}
                  </span>
                </TableCell>
                <TableCell className="text-end font-mono text-xs text-fg-muted">
                  {tokens.toLocaleString("en-US")}
                </TableCell>
                <TableCell className="text-end font-mono text-xs text-fg-muted">
                  ${costUsd.toFixed(costUsd < 1 ? 4 : 2)}
                </TableCell>
                <TableCell className="text-xs text-fg-muted">
                  {Math.max(1, Math.round(deliverable.fileSize / 1024))} KB ·{" "}
                  {deliverable.contentType}
                </TableCell>
                <TableCell className="text-xs text-fg-muted">
                  {deliverable.createdAt.toLocaleDateString(locale)}
                </TableCell>
                <TableCell className="text-end">
                  {skipped ? (
                    <span className="text-xs text-fg-subtle">—</span>
                  ) : (
                    <PresignedLinkButton
                      deliverableId={deliverable.id}
                      label={t("getDownloadLink")}
                      openLabel={t("openDownload")}
                      loadingLabel={t("preparingLink")}
                    />
                  )}
                </TableCell>
              </TableRow>
            );
          }}
        />
      </AdminFormSection>

      {/* Failed generations with re-enqueue */}
      <AdminFormSection title={t("failedGenerations")}>
        {failedGenerationJobs.length === 0 ? (
          <p className="text-xs text-fg-muted">{t("noFailedGenerations")}</p>
        ) : (
          <ul className="space-y-2">
            {failedGenerationJobs.map((job) => (
              <li
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border-control border-status-error-border bg-status-error-bg px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-fg-default">{job.name}</p>
                  <p className="truncate text-2xs text-status-error-fg" title={job.lastError ?? ""}>
                    {job.lastError ?? "—"}
                  </p>
                </div>
                {canRetry && (
                  <form action={retryJobAction}>
                    <input type="hidden" name="jobId" value={job.id} />
                    <Button
                      type="submit"
                      variant="destructive"
                      size="sm"
                      data-testid={`reenqueue-job-${job.id}`}
                    >
                      {t("reenqueue")}
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
        {failedFooter}
      </AdminFormSection>
    </AdminTemplate>
  );
}

const AuthorizedList = withListBoundary(AdminDeliverablesPage);

export default async function AuthorizedAdminDeliverablesPage(props: AdminDeliverablesPageProps) {
  const { locale } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "orders:view_all")) redirect(`/${locale}/admin`);
  return <AuthorizedList {...props} canRetry={can(actor.role, "jobs:manage")} />;
}
