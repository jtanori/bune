import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { bookings, users } from "@/infrastructure/db/schema";
import { and, asc, desc, eq, gte, lte, lt, type SQL } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { assignBookingAction, updateBookingSessionStatusAction } from "@/app/actions/portal";
import { CopyLinkButton } from "./copy-link-button";

export const dynamic = "force-dynamic";

const SESSION_STATUSES = ["pending", "confirmed", "completed", "no_show", "cancelled"] as const;
type WhenFilter = "upcoming" | "past" | "all";

interface AdminSessionsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    when?: string;
    collaborator?: string;
    status?: string;
    from?: string;
    to?: string;
  }>;
}

/**
 * Admin sessions (ISS-117 DASH-P2-AC-01): upcoming/past/all booking list with
 * collaborator/status/date filters, assign + reassign via `assignBookingAction`,
 * status transitions via the existing `updateBookingSessionStatusAction`, and
 * copyable Jitsi + voice-only meeting links. Admin-only
 * (`bookings:manage_all`); operational fields only — no monetary data
 * (DASH-P23-AC-04).
 */
export default async function AdminSessionsPage({ params, searchParams }: AdminSessionsPageProps) {
  const { locale } = await params;
  const {
    when: whenRaw,
    collaborator = "",
    status = "",
    from = "",
    to = "",
  } = await searchParams;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "bookings:manage_all")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const when: WhenFilter = whenRaw === "past" || whenRaw === "all" ? whenRaw : "upcoming";

  const now = new Date();
  const conditions: SQL[] = [];
  if (when === "upcoming") conditions.push(gte(bookings.scheduledStartAt, now));
  if (when === "past") conditions.push(lt(bookings.scheduledStartAt, now));
  if (collaborator) conditions.push(eq(bookings.collaboratorId, collaborator));
  if (status) conditions.push(eq(bookings.status, status));
  const fromDate = from ? new Date(`${from}T00:00:00`) : null;
  if (fromDate && !Number.isNaN(fromDate.getTime())) {
    conditions.push(gte(bookings.scheduledStartAt, fromDate));
  }
  const toDate = to ? new Date(`${to}T23:59:59.999`) : null;
  if (toDate && !Number.isNaN(toDate.getTime())) {
    conditions.push(lte(bookings.scheduledStartAt, toDate));
  }

  const rows = await db
    .select({ booking: bookings, collaboratorEmail: users.email })
    .from(bookings)
    .leftJoin(users, eq(bookings.collaboratorId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(when === "upcoming" ? asc(bookings.scheduledStartAt) : desc(bookings.scheduledStartAt))
    .limit(200);

  const collaborators = await db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(and(eq(users.role, "collaborator"), eq(users.isActive, true)))
    .orderBy(users.email);

  const filterQuery = (overrides: Record<string, string>) => {
    const q = new URLSearchParams();
    const merged = { when, collaborator, status, from, to, ...overrides };
    for (const [key, value] of Object.entries(merged)) {
      if (value) q.set(key, value);
    }
    const qs = q.toString();
    return `/${locale}/admin/sessions${qs ? `?${qs}` : ""}`;
  };

  const tabs: Array<{ id: WhenFilter; label: string }> = [
    { id: "upcoming", label: t("upcoming") },
    { id: "past", label: t("pastSessions") },
    { id: "all", label: t("allSessions") },
  ];

  return (
    <div className="space-y-6" data-testid="admin-sessions">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">{t("sessions")}</h1>
          <p className="mt-1 text-xs text-slate-500">{t("sessionsSubtitle")}</p>
        </div>
        <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {tabs.map((tab) => (
            <a
              key={tab.id}
              href={filterQuery({ when: tab.id })}
              data-testid={`sessions-tab-${tab.id}`}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                when === tab.id
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tab.label}
            </a>
          ))}
        </div>
      </div>

      <form
        method="GET"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        data-testid="sessions-filter"
      >
        <input type="hidden" name="when" value={when} />
        <div>
          <label htmlFor="filter-collaborator" className="block text-[11px] font-bold uppercase text-slate-500">
            {t("collaborator")}
          </label>
          <select
            id="filter-collaborator"
            name="collaborator"
            defaultValue={collaborator}
            className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
          >
            <option value="">{t("allCollaborators")}</option>
            {collaborators.map((c) => (
              <option key={c.id} value={c.id}>
                {c.email}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="filter-status" className="block text-[11px] font-bold uppercase text-slate-500">
            {t("status")}
          </label>
          <select
            id="filter-status"
            name="status"
            defaultValue={status}
            className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
          >
            <option value="">{t("allStatuses")}</option>
            {SESSION_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="filter-from" className="block text-[11px] font-bold uppercase text-slate-500">
            {t("fromDate")}
          </label>
          <input
            id="filter-from"
            type="date"
            name="from"
            defaultValue={from}
            className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
          />
        </div>
        <div>
          <label htmlFor="filter-to" className="block text-[11px] font-bold uppercase text-slate-500">
            {t("toDate")}
          </label>
          <input
            id="filter-to"
            type="date"
            name="to"
            defaultValue={to}
            className="mt-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs"
          />
        </div>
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
              <th className="px-4 py-3">{t("bookingNumber")}</th>
              <th className="px-4 py-3">{t("customer")}</th>
              <th className="px-4 py-3">{t("start")}</th>
              <th className="px-4 py-3">{t("duration")}</th>
              <th className="px-4 py-3">{t("status")}</th>
              <th className="px-4 py-3">{t("assignTo")}</th>
              <th className="px-4 py-3">{t("meetingLinks")}</th>
              <th className="px-4 py-3">{t("updateStatus")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                  {t("noSessionsFound")}
                </td>
              </tr>
            ) : (
              rows.map(({ booking: b, collaboratorEmail }) => {
                const assigneeInList = collaborators.some((c) => c.id === b.collaboratorId);
                return (
                  <tr key={b.id} className="align-top">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900">
                      {b.bookingNumber}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {b.customerName ?? "—"}
                      {b.customerEmail && (
                        <div className="text-slate-400">{b.customerEmail}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {new Date(b.scheduledStartAt).toLocaleString(locale)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{b.durationMinutes} min</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                        {b.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <form action={assignBookingAction} className="flex items-center gap-1">
                        <input type="hidden" name="bookingId" value={b.id} />
                        <select
                          name="collaboratorId"
                          defaultValue={b.collaboratorId}
                          aria-label={t("collaborator")}
                          className="max-w-[10rem] rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                        >
                          {!assigneeInList && (
                            <option value={b.collaboratorId}>
                              {collaboratorEmail ?? t("unassigned")}
                            </option>
                          )}
                          {collaborators.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.email}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="rounded bg-slate-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
                        >
                          {t("assign")}
                        </button>
                      </form>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        {b.meetingUrl && (
                          <CopyLinkButton
                            url={b.meetingUrl}
                            label={t("meetingLink")}
                            copyLabel={t("copyAction")}
                            copiedLabel={t("copied")}
                            testId={`copy-meeting-${b.id}`}
                          />
                        )}
                        {b.voiceOnlyUrl && (
                          <CopyLinkButton
                            url={b.voiceOnlyUrl}
                            label={t("voiceOnlyLink")}
                            copyLabel={t("copyAction")}
                            copiedLabel={t("copied")}
                            testId={`copy-voice-${b.id}`}
                          />
                        )}
                        {!b.meetingUrl && !b.voiceOnlyUrl && (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <form action={updateBookingSessionStatusAction} className="flex items-center gap-1">
                        <input type="hidden" name="bookingId" value={b.id} />
                        <select
                          name="status"
                          defaultValue={b.status}
                          aria-label={t("status")}
                          className="rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                        >
                          {SESSION_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {t("updateStatus")}
                        </button>
                      </form>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
