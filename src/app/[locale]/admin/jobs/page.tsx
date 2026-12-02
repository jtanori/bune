import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { jobs } from "@/infrastructure/db/schema";
import { desc } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { drainJobsAction } from "@/app/actions/portal";

export default async function AdminJobsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "jobs:manage")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const recentJobs = await db.select().from(jobs).orderBy(desc(jobs.createdAt)).limit(50);

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
      <div className="flex items-center justify-between">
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

      <div className="mt-6 overflow-x-auto">
        <table className="min-w-full divide-y divide-zinc-200 text-sm">
          <thead>
            <tr className="text-left text-xs font-bold uppercase text-zinc-500">
              <th className="py-3 pr-4">Queue</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">{t("status")}</th>
              <th className="px-4 py-3">Attempts</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {recentJobs.map((j) => (
              <tr key={j.id}>
                <td className="py-3 pr-4 font-mono text-xs">{j.queue}</td>
                <td className="px-4 py-3 font-mono text-xs">{j.name}</td>
                <td className="px-4 py-3 capitalize">{j.status}</td>
                <td className="px-4 py-3 text-xs">{j.attempts} / {j.maxAttempts}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
