import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { newsletterSubscribers } from "@/infrastructure/db/schema";
import { desc, sql } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";

export const dynamic = "force-dynamic";

interface AdminNewsletterPageProps {
  params: Promise<{ locale: string }>;
}

/**
 * Newsletter subscriber viewer (ISS-117 DASH-P3-AC-03): recent subscribers
 * + a server-route CSV export (streamed `text/csv`). Requires the ISS-114
 * `newsletter_subscribers` table. Admin-only (`users:manage` — the export is
 * PII; no email is ever logged). One-click unsubscribe remains out of scope
 * for v1 (see PAGES_SPEC §6.4).
 */
export default async function AdminNewsletterPage({ params }: AdminNewsletterPageProps) {
  const { locale } = await params;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "users:manage")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });

  const [subscribers, totals] = await Promise.all([
    db
      .select({
        id: newsletterSubscribers.id,
        email: newsletterSubscribers.email,
        source: newsletterSubscribers.source,
        createdAt: newsletterSubscribers.createdAt,
      })
      .from(newsletterSubscribers)
      .orderBy(desc(newsletterSubscribers.createdAt))
      .limit(200),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(newsletterSubscribers)
      .then((rows) => rows[0]?.count ?? 0),
  ]);

  return (
    <div className="space-y-6" data-testid="admin-newsletter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{t("newsletter")}</h1>
          <p className="mt-1 text-xs text-slate-500">{t("newsletterSubtitle")}</p>
        </div>
        <a
          href={`/${locale}/admin/newsletter/export`}
          data-testid="newsletter-export-link"
          className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          {t("exportCsv")}
        </a>
      </div>

      <p className="text-xs text-slate-500">
        {t("subscriberCount", { total: totals })} · {t("exportCsvNote")}
      </p>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3">{t("email")}</th>
              <th className="px-5 py-3">{t("source")}</th>
              <th className="px-5 py-3">{t("subscribedAt")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {subscribers.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-5 py-8 text-center text-sm text-slate-500">
                  {t("noSubscribers")}
                </td>
              </tr>
            ) : (
              subscribers.map((subscriber) => (
                <tr key={subscriber.id}>
                  <td className="px-5 py-2 font-medium text-slate-900">{subscriber.email}</td>
                  <td className="px-5 py-2 text-xs text-slate-600">{subscriber.source}</td>
                  <td className="px-5 py-2 text-xs text-slate-600">
                    {subscriber.createdAt.toLocaleString(locale)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
