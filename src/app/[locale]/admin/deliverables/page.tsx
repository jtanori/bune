import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { deliverables, jobs, orders } from "@/infrastructure/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { retryJobAction } from "@/app/actions/portal";
import { PresignedLinkButton } from "./presigned-link-button";
import {
  isFallbackDeliverable,
  isSkippedDeliverable,
} from "@/modules/ai-deliverables/cost-controls";

export const dynamic = "force-dynamic";

interface AdminDeliverablesPageProps {
  params: Promise<{ locale: string }>;
}

/**
 * Deliverables viewer (ISS-117 DASH-P3-AC-02): per-order deliverable status
 * with on-demand presigned download links, plus failed generation jobs with
 * re-enqueue (retry reuses the jobs-service retry path). Viewing requires
 * `orders:view_all`; the re-enqueue button only renders for actors that also
 * hold `jobs:manage`.
 */
export default async function AdminDeliverablesPage({ params }: AdminDeliverablesPageProps) {
  const { locale } = await params;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "orders:view_all")) {
    redirect(`/${locale}/admin`);
  }
  const canRetry = can(actor.role, "jobs:manage");

  const t = await getTranslations({ locale, namespace: "Admin" });

  const [rows, failedGenerationJobs] = await Promise.all([
    db
      .select({
        deliverable: deliverables,
        orderNumber: orders.orderNumber,
      })
      .from(deliverables)
      .leftJoin(orders, eq(deliverables.orderId, orders.id))
      .orderBy(desc(deliverables.createdAt))
      .limit(100),
    db
      .select()
      .from(jobs)
      .where(and(eq(jobs.queue, "deliverables"), eq(jobs.status, "failed")))
      .orderBy(desc(jobs.createdAt))
      .limit(50),
  ]);

  return (
    <div className="space-y-6" data-testid="admin-deliverables">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">{t("deliverables")}</h1>
        <p className="mt-1 text-xs text-slate-500">{t("deliverablesSubtitle")}</p>
      </div>

      {/* Generated deliverables */}
      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 px-5 py-3 text-sm font-bold uppercase text-slate-500">
          {t("generatedDeliverables")}
        </h2>
        {rows.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">{t("noDeliverablesYet")}</p>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-2">{t("deliverableTitle")}</th>
                <th className="px-5 py-2">{t("orderNumber")}</th>
                <th className="px-5 py-2">{t("generatorColumn")}</th>
                <th className="px-5 py-2">{t("tokensColumn")}</th>
                <th className="px-5 py-2">{t("costColumn")}</th>
                <th className="px-5 py-2">{t("fileSize")}</th>
                <th className="px-5 py-2">{t("placedOn")}</th>
                <th className="px-5 py-2 text-right">{t("actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(({ deliverable, orderNumber }) => {
                const metadata = (deliverable.metadata ?? {}) as Record<string, unknown>;
                const tokens = Math.round(
                  Number((metadata.tokens as { totalTokens?: number } | undefined)?.totalTokens ?? 0)
                );
                const costUsd = Number(metadata.costUsd ?? 0);
                const skipped = isSkippedDeliverable(metadata);
                const fallback = isFallbackDeliverable(metadata);
                return (
                <tr key={deliverable.id}>
                  <td className="px-5 py-2 font-medium text-slate-900">
                    {deliverable.title}
                    {skipped && (
                      <span className="ml-2 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                        {t("skippedBudget")}
                      </span>
                    )}
                    {fallback && (
                      <span
                        className="ml-2 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700"
                        title={String(metadata.fallbackReason ?? "")}
                      >
                        {t("llmFallbackLabel")}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-2 font-mono text-xs">
                    {orderNumber ? (
                      <a
                        href={`/${locale}/admin/orders/${orderNumber}`}
                        className="text-sky-600 hover:underline"
                      >
                        {orderNumber}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-5 py-2 font-mono text-xs text-slate-700">
                    {String(metadata.generator ?? "—")}
                    <span className="ml-1 text-[10px] text-slate-400">
                      {String(metadata.model ?? "")}
                    </span>
                  </td>
                  <td className="px-5 py-2 font-mono text-xs text-slate-700">
                    {tokens.toLocaleString("en-US")}
                  </td>
                  <td className="px-5 py-2 font-mono text-xs text-slate-700">
                    ${costUsd.toFixed(costUsd < 1 ? 4 : 2)}
                  </td>
                  <td className="px-5 py-2 text-xs text-slate-600">
                    {Math.max(1, Math.round(deliverable.fileSize / 1024))} KB ·{" "}
                    {deliverable.contentType}
                  </td>
                  <td className="px-5 py-2 text-xs text-slate-600">
                    {deliverable.createdAt.toLocaleDateString(locale)}
                  </td>
                  <td className="px-5 py-2 text-right">
                    {skipped ? (
                      <span className="text-xs text-slate-400">—</span>
                    ) : (
                      <PresignedLinkButton
                        deliverableId={deliverable.id}
                        label={t("getDownloadLink")}
                        openLabel={t("openDownload")}
                        loadingLabel={t("preparingLink")}
                      />
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Failed generations with re-enqueue */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold uppercase text-slate-500">
          {t("failedGenerations")}
        </h2>
        {failedGenerationJobs.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">{t("noFailedGenerations")}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {failedGenerationJobs.map((job) => (
              <li
                key={job.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-semibold text-slate-900">{job.name}</p>
                  <p className="truncate text-[11px] text-red-700" title={job.lastError ?? ""}>
                    {job.lastError ?? "—"}
                  </p>
                </div>
                {canRetry && (
                  <form action={retryJobAction}>
                    <input type="hidden" name="jobId" value={job.id} />
                    <button
                      type="submit"
                      data-testid={`reenqueue-job-${job.id}`}
                      className="rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700"
                    >
                      {t("reenqueue")}
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
