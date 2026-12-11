import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter } from "../_pagination";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { bookings, users } from "@/infrastructure/db/schema";
import { and, asc, desc, eq, gte, lte, lt, type SQL } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { assignBookingAction, updateBookingSessionStatusAction } from "@/app/actions/portal";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFilterBar } from "@/components/surfaces/admin/admin-filter-bar";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { SESSION_STATUSES, SessionsTable } from "./sessions-table";

export const dynamic = "force-dynamic";

type WhenFilter = "upcoming" | "past" | "all";

interface AdminSessionsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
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
async function AdminSessionsPage({ params, searchParams }: AdminSessionsPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const page = pageNumber(query.page);
  const { when: whenRaw, collaborator = "", status = "", from = "", to = "" } = query;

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

  const result = await db
    .select({ booking: bookings, collaboratorEmail: users.email })
    .from(bookings)
    .leftJoin(users, eq(bookings.collaboratorId, users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(
      when === "upcoming" ? asc(bookings.scheduledStartAt) : desc(bookings.scheduledStartAt),
      asc(bookings.id),
    )
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  const rows = result.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/sessions`,
    { ...query, when },
    page,
    result.length > PAGE_SIZE,
  );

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
    <AdminTemplate
      title={t("sessions")}
      description={t("sessionsSubtitle")}
      data-testid="admin-sessions"
      toolbar={
        <div className="flex flex-col gap-3">
          <AdminTabNav
            label={t("sessions")}
            items={tabs.map((tab) => ({
              id: tab.id,
              label: tab.label,
              href: filterQuery({ when: tab.id }),
              current: when === tab.id,
              testId: `sessions-tab-${tab.id}`,
            }))}
          />
          <AdminFilterBar
            data-testid="sessions-filter"
            submitLabel={t("filter")}
            // Not `t("allSessions")`: that is the tab label ("All") and would
            // read as a third filter tab. This is a link that clears every
            // filter, so it says so.
            resetLabel={t("clearFilters")}
            resetHref={filterQuery({ when, collaborator: "", status: "", from: "", to: "" })}
            hiddenFields={{ when }}
            controls={[
              {
                kind: "select",
                name: "collaborator",
                label: t("collaborator"),
                defaultValue: collaborator,
                options: [
                  { value: "", label: t("allCollaborators") },
                  ...collaborators.map((c) => ({ value: c.id, label: c.email })),
                ],
              },
              {
                kind: "select",
                name: "status",
                label: t("status"),
                defaultValue: status,
                options: [
                  { value: "", label: t("allStatuses") },
                  ...SESSION_STATUSES.map((s) => ({ value: s, label: s })),
                ],
              },
              { kind: "date", name: "from", label: t("fromDate"), defaultValue: from },
              { kind: "date", name: "to", label: t("toDate"), defaultValue: to },
            ]}
          />
        </div>
      }
    >
      <SessionsTable
        footer={footer}
        rows={rows}
        locale={locale}
        collaborators={collaborators}
        assignAction={assignBookingAction}
        updateStatusAction={updateBookingSessionStatusAction}
        labels={{
          caption: t("sessions"),
          bookingNumber: t("bookingNumber"),
          customer: t("customer"),
          start: t("start"),
          duration: t("duration"),
          status: t("status"),
          assignTo: t("assignTo"),
          meetingLinks: t("meetingLinks"),
          updateStatus: t("updateStatus"),
          collaborator: t("collaborator"),
          unassigned: t("unassigned"),
          assign: t("assign"),
          meetingLink: t("meetingLink"),
          voiceOnlyLink: t("voiceOnlyLink"),
          copyAction: t("copyAction"),
          copied: t("copied"),
          updateStatusButton: t("updateStatus"),
          empty: t("noSessionsFound"),
          bookingConflict: t("bookingConflict"),
          mutationFailed: t("mutationFailed"),
        }}
      />
    </AdminTemplate>
  );
}

const AuthorizedList = withListBoundary(AdminSessionsPage);

export default async function AuthorizedAdminSessionsPage(
  props: Parameters<typeof AdminSessionsPage>[0],
) {
  const { locale } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "bookings:manage_all")) redirect(`/${locale}/admin`);
  return <AuthorizedList {...props} />;
}
