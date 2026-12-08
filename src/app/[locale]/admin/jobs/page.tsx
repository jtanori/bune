import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { jobs } from "@/infrastructure/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { drainJobsAction, retryJobAction } from "@/app/actions/portal";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { AdminEmptyState } from "@/components/surfaces/admin/admin-empty-state";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

interface QueueSummary {
  queue: string;
  pending: number;
  processing: number;
  failed: number;
}

interface AdminJobsPageProps {
  params: Promise<{ locale: string }>;
}

/**
 * Jobs queue health (ISS-117 DASH-P3-AC-01): per-queue pending/processing/
 * failed counts, the failed list with last error and a retry button that
 * re-enqueues through the existing jobs service, plus the existing recent
 * jobs table and drain action. Read-only health — retry is the only mutation.
 * Admin-only (`jobs:manage`).
 */
export default async function AdminJobsPage({ params }: AdminJobsPageProps) {
  const { locale } = await params;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "jobs:manage")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });

  const [queueCounts, failedJobs, recentJobs] = await Promise.all([
    db
      .select({
        queue: jobs.queue,
        status: jobs.status,
        count: sql<number>`count(*)::int`,
      })
      .from(jobs)
      .groupBy(jobs.queue, jobs.status),
    db.select().from(jobs).where(eq(jobs.status, "failed")).orderBy(desc(jobs.createdAt)).limit(50),
    db.select().from(jobs).orderBy(desc(jobs.createdAt)).limit(50),
  ]);

  // Fold (queue, status) counts into one row per queue.
  const summaryMap = new Map<string, QueueSummary>();
  for (const row of queueCounts) {
    const summary = summaryMap.get(row.queue) ?? {
      queue: row.queue,
      pending: 0,
      processing: 0,
      failed: 0,
    };
    if (row.status === "pending") summary.pending += row.count;
    else if (row.status === "processing") summary.processing += row.count;
    else if (row.status === "failed") summary.failed += row.count;
    summaryMap.set(row.queue, summary);
  }
  const summaries = [...summaryMap.values()].sort((a, b) => a.queue.localeCompare(b.queue));

  return (
    <AdminTemplate
      title={t("jobs")}
      description={t("jobsSubtitle")}
      data-testid="admin-jobs"
      actions={
        <form action={drainJobsAction}>
          <Button type="submit" variant="primary" size="sm">
            {t("drainQueue")}
          </Button>
        </form>
      }
    >
      {/* Per-queue health */}
      <AdminFormSection title={t("queueHealth")}>
        {summaries.length === 0 ? (
          // State 9 — "no alerts" starts with an honest empty health panel: an
          // all-zero list is a real answer ("nothing has run"), not a missing one.
          <AdminEmptyState
            data-testid="queue-health-empty"
            title={t("noQueuesYet")}
            description={t("queuesEmptyHint")}
          />
        ) : (
          <div
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
            data-testid="queue-summary"
          >
            {summaries.map((summary) => (
              <div
                key={summary.queue}
                data-tone={summary.failed > 0 ? "danger" : "default"}
                className="rounded-card border-control border-border-subtle bg-surface-card p-card data-[tone=danger]:border-status-error-border"
              >
                <p className="font-mono text-xs font-semibold text-fg-default">{summary.queue}</p>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <div>
                    <dt className="text-2xs font-semibold uppercase text-status-warning">
                      {t("pending")}
                    </dt>
                    <dd className="text-lg font-semibold tabular-nums text-fg-default">
                      {summary.pending}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-2xs font-semibold uppercase text-status-info">
                      {t("processing")}
                    </dt>
                    <dd className="text-lg font-semibold tabular-nums text-fg-default">
                      {summary.processing}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-2xs font-semibold uppercase text-status-error">
                      {t("failedJobs")}
                    </dt>
                    <dd
                      className={
                        summary.failed > 0
                          ? "text-lg font-semibold tabular-nums text-status-error"
                          : "text-lg font-semibold tabular-nums text-fg-default"
                      }
                    >
                      {summary.failed}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        )}
      </AdminFormSection>

      {/* Failed jobs with retry */}
      <AdminFormSection title={t("failedJobsList")}>
        <AdminDataTable
          caption={t("failedJobsList")}
          columns={[
            { id: "queue", header: t("queue") },
            { id: "jobType", header: t("jobType") },
            { id: "attempts", header: t("attempts"), align: "end" },
            { id: "lastError", header: t("lastError") },
            { id: "actions", header: t("actions"), align: "end" },
          ]}
          rows={failedJobs}
          rowKey={(job) => job.id}
          emptyTitle={t("noFailedJobs")}
          emptyDescription={t("failedJobsListHint")}
          footer={<p className="text-2xs text-fg-muted">{t("retryNote")}</p>}
          renderRow={(job) => (
            <TableRow>
              <TableCell className="font-mono text-xs">{job.queue}</TableCell>
              <TableCell className="font-mono text-xs">{job.name}</TableCell>
              <TableCell className="text-end text-xs">
                {job.attempts} / {job.maxAttempts}
              </TableCell>
              <TableCell
                className="max-w-xs truncate text-xs text-status-error"
                title={job.lastError ?? ""}
              >
                {job.lastError ?? "—"}
              </TableCell>
              <TableCell className="text-end">
                <form action={retryJobAction}>
                  <input type="hidden" name="jobId" value={job.id} />
                  <Button
                    type="submit"
                    variant="destructive"
                    size="sm"
                    data-testid={`retry-job-${job.id}`}
                  >
                    {t("retryJob")}
                  </Button>
                </form>
              </TableCell>
            </TableRow>
          )}
        />
      </AdminFormSection>

      {/* Recent jobs (existing view) */}
      <AdminFormSection title={t("jobs")}>
        <AdminDataTable
          caption={t("jobs")}
          columns={[
            { id: "queue", header: t("queue") },
            { id: "jobType", header: t("jobType") },
            { id: "status", header: t("status") },
            { id: "attempts", header: t("attempts"), align: "end" },
          ]}
          rows={recentJobs}
          rowKey={(job) => job.id}
          emptyTitle={t("noQueuesYet")}
          emptyDescription={t("queuesEmptyHint")}
          renderRow={(job) => (
            <TableRow>
              <TableCell className="font-mono text-xs">{job.queue}</TableCell>
              <TableCell className="font-mono text-xs">{job.name}</TableCell>
              <TableCell>
                <AdminStatusBadge status={job.status} />
              </TableCell>
              <TableCell className="text-end text-xs">
                {job.attempts} / {job.maxAttempts}
              </TableCell>
            </TableRow>
          )}
        />
      </AdminFormSection>
    </AdminTemplate>
  );
}
