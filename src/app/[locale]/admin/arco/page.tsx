import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  countPrivacyRequests,
  listPrivacyRequests,
  PRIVACY_REQUEST_TYPES,
  type PrivacyRequestStatus,
  type PrivacyRequestType,
} from "@/modules/privacy/requests";
import { createPrivacyRequestAction } from "@/app/actions/privacy";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter } from "../_pagination";
import { PrivacyRequestRow } from "./privacy-request-row";
import { privacyErrorMessage, privacyStatusLabel, privacyTypeLabel } from "./privacy-labels";

export const dynamic = "force-dynamic";

const STATUS_FILTERS = ["open", "resolved", "rejected", "cancelled", "all"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

interface AdminPrivacyPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    status?: string;
    type?: string;
    updated?: string;
    error?: string;
  }>;
}

function parseStatusFilter(value: string | undefined): StatusFilter {
  return (STATUS_FILTERS as readonly string[]).includes(value ?? "")
    ? (value as StatusFilter)
    : "open";
}

function parseTypeFilter(value: string | undefined): PrivacyRequestType | "all" {
  return (PRIVACY_REQUEST_TYPES as readonly string[]).includes(value ?? "")
    ? (value as PrivacyRequestType)
    : "all";
}

async function AdminPrivacyPage({ params, searchParams }: AdminPrivacyPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const page = pageNumber(query.page);
  const status = parseStatusFilter(query.status);
  const type = parseTypeFilter(query.type);
  const t = await getTranslations({ locale, namespace: "Admin" });

  const rows = await listPrivacyRequests({
    status,
    type,
    limit: PAGE_SIZE + 1,
    offset: (page - 1) * PAGE_SIZE,
  });
  const [totals, pager] = await Promise.all([
    countPrivacyRequests(),
    paginationFooter(
      locale,
      `/${locale}/admin/arco`,
      { ...query, status, type },
      page,
      rows.length > PAGE_SIZE,
    ),
  ]);
  const requests = rows.slice(0, PAGE_SIZE);
  const alert = privacyErrorMessage(query.error, t);

  return (
    <AdminTemplate
      title={t("privacy")}
      description={t("privacySubtitle")}
      data-testid="admin-arco"
      toolbar={
        <div className="flex flex-col gap-3">
          <AdminTabNav
            label={t("privacy")}
            items={STATUS_FILTERS.map((filter) => ({
              id: filter,
              label:
                filter === "open"
                  ? `${t("privacyFilterOpen")} (${totals.open})`
                  : filter === "all"
                    ? `${t("privacyFilterAll")} (${totals.total})`
                    : `${privacyStatusLabel(filter, t)} (${totals[filter]})`,
              href: `/${locale}/admin/arco?status=${filter}${type === "all" ? "" : `&type=${type}`}`,
              current: status === filter,
              testId: `privacy-filter-${filter}`,
            }))}
          />
          <form method="get" className="flex flex-wrap items-end gap-2">
            <NativeHiddenInput name="status" value={status} />
            <Field label={t("privacyTypeFilter")} className="w-48">
              <Select name="type" defaultValue={type}>
                <option value="all">{t("privacyTypeAll")}</option>
                {PRIVACY_REQUEST_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {privacyTypeLabel(value, t)}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" variant="outline" size="sm">
              {t("privacyApplyFilter")}
            </Button>
          </form>
          <Link
            href={`/${locale}/admin/arco/templates`}
            className="text-sm underline"
            data-testid="privacy-templates-link"
          >
            {t("privacyTemplatesLink")}
          </Link>
        </div>
      }
    >
      {query.updated && (
        <Alert tone="success" data-testid="privacy-updated">
          {query.updated === "created" ? t("privacyCreated") : t("privacyUpdated")}
        </Alert>
      )}
      {alert && (
        <Alert tone="danger" live="assertive" data-testid="privacy-error">
          {alert}
        </Alert>
      )}

      <AdminFormSection title={t("privacyNewTitle")} description={t("privacyNewHint")}>
        <form action={createPrivacyRequestAction} className="flex flex-col gap-3">
          <NativeHiddenInput name="locale" value={locale} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("privacyType")} required>
              <Select name="type" required defaultValue="access">
                {PRIVACY_REQUEST_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {privacyTypeLabel(value, t)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("privacySubjectEmail")} hint={t("privacySubjectEmailHint")} required>
              <Input type="email" name="subjectEmail" required maxLength={255} />
            </Field>
          </div>
          <Field label={t("privacyDetails")} hint={t("privacyDetailsHint")}>
            <Textarea name="details" rows={3} maxLength={5000} />
          </Field>
          <div>
            <Button type="submit" size="sm">
              {t("privacyCreate")}
            </Button>
          </div>
        </form>
      </AdminFormSection>

      {requests.length === 0 ? (
        <EmptyState
          title={t("privacyEmpty")}
          description={t("privacyEmptyHint")}
          data-testid="privacy-empty"
        />
      ) : (
        <ul className="space-y-4">
          {requests.map((request) => (
            <li key={request.id} data-testid={`privacy-row-${request.id}`}>
              <PrivacyRequestRow request={request} locale={locale} now={new Date()} t={t} />
            </li>
          ))}
        </ul>
      )}

      {pager}
    </AdminTemplate>
  );
}

const AuthorizedList = withListBoundary(AdminPrivacyPage);

export default async function AuthorizedAdminPrivacyPage(
  props: Parameters<typeof AdminPrivacyPage>[0],
) {
  const { locale } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "privacy:manage")) redirect(`/${locale}/admin`);
  return <AuthorizedList {...props} />;
}
