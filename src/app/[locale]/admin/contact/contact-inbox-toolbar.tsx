import type { getTranslations } from "next-intl/server";
import { AdminFilterBar } from "@/components/surfaces/admin/admin-filter-bar";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { CONTACT_STATUSES, type ContactStatus } from "@/modules/contact/service";
import { contactStatusLabel } from "./contact-inbox-labels";

type Translator = Awaited<ReturnType<typeof getTranslations>>;

/** Status tabs plus the filter bar; separated to keep the route under budget. */
export function ContactInboxToolbar({
  locale,
  filter,
  totals,
  staff,
  tags,
  query,
  sort,
  t,
  tCommon,
}: {
  locale: string;
  filter: ContactStatus | "all";
  totals: Record<ContactStatus | "total", number>;
  staff: Array<{ id: string; email: string }>;
  tags: string[];
  query: { q?: string; assignee?: string; tag?: string; from?: string; to?: string };
  sort: "newest" | "oldest";
  t: Translator;
  tCommon: Translator;
}) {
  const statusLabel = (status: string) => contactStatusLabel(status, t);

  return (
    <>
      <AdminTabNav
        label={t("contact")}
        items={[
          {
            id: "open",
            label: `${t("contactStatusOpen")} (${totals.open})`,
            href: `/${locale}/admin/contact`,
            current: filter === "open",
            testId: "contact-filter-open",
          },
          ...CONTACT_STATUSES.filter((status): status is ContactStatus => status !== "open").map(
            (status) => ({
              id: status,
              label: `${statusLabel(status)} (${totals[status]})`,
              href: `/${locale}/admin/contact?status=${status}`,
              current: filter === status,
              testId: `contact-filter-${status}`,
            }),
          ),
          {
            id: "all",
            label: `${t("contactFilterAll")} (${totals.total})`,
            href: `/${locale}/admin/contact?status=all`,
            current: filter === "all",
            testId: "contact-filter-all",
          },
        ]}
      />
      <AdminFilterBar
        data-testid="contact-filters"
        submitLabel={t("filter")}
        resetLabel={tCommon("resetFilters")}
        resetHref={`/${locale}/admin/contact?status=${filter}`}
        hiddenFields={{ status: filter }}
        controls={[
          {
            kind: "search",
            name: "q",
            label: t("contactSearchPlaceholder"),
            placeholder: t("contactSearchPlaceholder"),
            defaultValue: query.q,
          },
          {
            kind: "select",
            name: "assignee",
            label: t("contactFilterAssignee"),
            options: [
              { value: "", label: t("contactFilterAll") },
              ...staff.map((member) => ({ value: member.id, label: member.email })),
              { value: "unassigned", label: t("contactUnassigned") },
            ],
            defaultValue: query.assignee ?? "",
          },
          {
            kind: "select",
            name: "tag",
            label: t("contactFilterTag"),
            options: [
              { value: "", label: t("contactFilterAll") },
              ...tags.map((tag) => ({ value: tag, label: tag })),
            ],
            defaultValue: query.tag ?? "",
          },
          {
            kind: "select",
            name: "sort",
            label: t("contactFilterSort"),
            options: [
              { value: "newest", label: t("contactSortNewest") },
              { value: "oldest", label: t("contactSortOldest") },
            ],
            defaultValue: sort,
          },
          { kind: "date", name: "from", label: t("contactFromDate"), defaultValue: query.from },
          { kind: "date", name: "to", label: t("contactToDate"), defaultValue: query.to },
        ]}
      />
    </>
  );
}
