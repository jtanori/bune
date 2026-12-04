import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { jobs } from "@/infrastructure/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { drainJobsAction, retryJobAction } from "@/app/actions/portal";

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
    db
      .select()
      .from(jobs)
      .where(eq(jobs.status, "failed"))
      .orderBy(desc(jobs.createdAt))
      .limit(50),
    db.select().from(jobs).orderBy(desc(jobs.createdAt)).limit(50),
  ]);

  // Fold (queue, status) counts into one row per queue.
  const summaryMap = new Map<string, QueueSummary>();
  for (const row of queueCounts) {
    const summary =
      summaryMap.get(row.queue) ?? { queue: row.queue, pending: 0, processing: 0, failed: 0 };
    if (row.status === "pending") summary.pending += row.count;
    else if (row.status === "processing") summary.processing += row.count;
    else if (row.status === "failed") summary.failed += row.count;
    summaryMap.set(row.queue, summary);
  }
  const summaries = [...summaryMap.values()].sort((a, b) => a.queue.localeCompare(b.queue));

  return (
    <div className="space-y-6" data-testid="admin-jobs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-zinc-900">{t("jobs")}</h2>
          <p className="mt-1 text-xs text-zinc-500">{t("jobsSubtitle")}</p>
        </div>
        <form action={drainJobsAction}>
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            {t("drainQueue")}
          </button>
        </form>
      </div>

      {/* Per-queue health */}
      <section>
        <h3 className="text-sm font-bold uppercase text-slate-500">{t("queueHealth")}</h3>
        {summaries.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">{t("noQueuesYet")}</p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="queue-summary">
            {summaries.map((summary) => (
              <div
                key={summary.queue}
                className={`rounded-xl border bg-white p-4 shadow-sm ${
                  summary.failed > 0 ? "border-red-300" : "border-zinc-200"
                }`}
              >
                <p className="font-mono text-xs font-bold text-zinc-900">{summary.queue}</p>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                  <div>
                    <dt className="text-[10px] font-bold uppercase text-amber-600">{t("pending")}</dt>
                    <dd className="text-lg font-extrabold text-zinc-900">{summary.pending}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase text-sky-600">{t("processing")}</dt>
                    <dd className="text-lg font-extrabold text-zinc-900">{summary.processing}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] font-bold uppercase text-red-600">{t("failedJobs")}</dt>
                    <dd className={`text-lg font-extrabold ${summary.failed > 0 ? "text-red-700" : "text-zinc-900"}`}>
                      {summary.failed}
                    </dd>
                  </div>
                </dl>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Failed jobs with retry */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
        <h3 className="text-sm font-bold uppercase text-slate-500">{t("failedJobsList")}</h3>
        {failedJobs.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">{t("noFailedJobs")}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200 text-sm">
              <thead>
                <tr className="text-left text-xs font-bold uppercase text-zinc-500">
                  <th className="py-2 pr-4">{t("queue")}</th>
                  <th className="px-4 py-2">{t("jobType")}</th>
                  <th className="px-4 py-2">{t("attempts")}</th>
                  <th className="px-4 py-2">{t("lastError")}</th>
                  <th className="py-2 pl-4 text-right">{t("actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {failedJobs.map((job) => (
                  <tr key={job.id}>
                    <td className="py-2 pr-4 font-mono text-xs">{job.queue}</td>
                    <td className="px-4 py-2 font-mono text-xs">{job.name}</td>
                    <td className="px-4 py-2 text-xs">
                      {job.attempts} / {job.maxAttempts}
                    </td>
                    <td
                      className="max-w-xs truncate px-4 py-2 text-xs text-red-700"
                      title={job.lastError ?? ""}
                    >
                      {job.lastError ?? "—"}
                    </td>
                    <td className="py-2 pl-4 text-right">
                      <form action={retryJobAction}>
                        <input type="hidden" name="jobId" value={job.id} />
                        <button
                          type="submit"
                          data-testid={`retry-job-${job.id}`}
                          className="rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
                        >
                          {t("retryJob")}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[11px] text-slate-500">{t("retryNote")}</p>
      </section>

      {/* Recent jobs (existing view) */}
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-zinc-200 text-sm">
          <thead>
            <tr className="text-left text-xs font-bold uppercase text-zinc-500">
              <th className="py-3 pr-4">{t("queue")}</th>
              <th className="px-4 py-3">{t("jobType")}</th>
              <th className="px-4 py-3">{t("status")}</th>
              <th className="px-4 py-3">{t("attempts")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {recentJobs.map((j) => (
              <tr key={j.id}>
                <td className="py-3 pr-4 font-mono text-xs">{j.queue}</td>
                <td className="px-4 py-3 font-mono text-xs">{j.name}</td>
                <td className="px-4 py-3 capitalize">{j.status}</td>
                <td className="px-4 py-3 text-xs">
                  {j.attempts} / {j.maxAttempts}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
