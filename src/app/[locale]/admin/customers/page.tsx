import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";

export const dynamic = "force-dynamic";

interface AdminCustomersPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string }>;
}

/**
 * Customer lookup list (ISS-117 DASH-P2-AC-02): search by email, link to the
 * support detail view. Deliberately free of analytics — lookup only.
 * Admin-only (`users:manage`).
 */
export default async function AdminCustomersPage({ params, searchParams }: AdminCustomersPageProps) {
  const { locale } = await params;
  const { q = "" } = await searchParams;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "users:manage")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const needle = q.trim();

  const customers = await db
    .select({
      id: users.id,
      email: users.email,
      isActive: users.isActive,
      mfaEnabled: users.mfaEnabled,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(
      needle
        ? and(
            eq(users.role, "customer"),
            sql`lower(${users.email}) like lower(${'%' + needle + '%'})`,
          )
        : eq(users.role, "customer"),
    )
    .orderBy(desc(users.createdAt))
    .limit(100);

  return (
    <div className="space-y-6" data-testid="admin-customers">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">{t("customers")}</h1>
        <p className="mt-1 text-xs text-slate-500">{t("customersSubtitle")}</p>
      </div>

      <form
        method="GET"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        data-testid="customers-filter"
      >
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder={t("searchCustomersPlaceholder")}
          aria-label={t("searchCustomersPlaceholder")}
          className="w-64 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs"
        />
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
        >
          {t("filter")}
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3">{t("email")}</th>
              <th className="px-5 py-3">{t("status")}</th>
              <th className="px-5 py-3">{t("mfa")}</th>
              <th className="px-5 py-3">{t("joined")}</th>
              <th className="px-5 py-3 text-right">{t("actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {customers.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-sm text-slate-500">
                  {t("noCustomersFound")}
                </td>
              </tr>
            ) : (
              customers.map((customer) => (
                <tr key={customer.id}>
                  <td className="px-5 py-3 font-medium text-slate-900">{customer.email}</td>
                  <td className="px-5 py-3">
                    {customer.isActive ? (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                        {t("active")}
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500">
                        {t("inactive")}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {customer.mfaEnabled ? t("mfaOn") : t("mfaOff")}
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {customer.createdAt.toLocaleDateString(locale)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <a
                      href={`/${locale}/admin/customers/${customer.id}`}
                      className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      data-testid="customer-detail-link"
                    >
                      {t("view")}
                    </a>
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
