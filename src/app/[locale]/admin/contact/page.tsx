import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  CONTACT_STATUSES,
  countContactMessages,
  listContactMessages,
  type ContactStatus,
} from "@/modules/contact/service";
import { updateContactStatusAction } from "@/app/actions/contact";

export const dynamic = "force-dynamic";

interface AdminContactPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string; updated?: string; error?: string }>;
}

/**
 * Contact inbox (ISS-167 AC4). Capability-gated with `contact:manage`; status
 * transitions go through `updateContactMessageStatus`, which enforces the state
 * machine and writes an audit row. Spam is filtered out of the default view so
 * a spam wave cannot bury real enquiries.
 */
export default async function AdminContactPage({ params, searchParams }: AdminContactPageProps) {
  const { locale } = await params;
  const { status: statusParam, updated, error } = await searchParams;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "contact:manage")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });

  const isStatusFilter = (value: string | undefined): value is ContactStatus =>
    !!value && (CONTACT_STATUSES as readonly string[]).includes(value);
  const filter = (isStatusFilter(statusParam) ? statusParam : "open") as ContactStatus | "all";

  const [messages, totals] = await Promise.all([
    listContactMessages({ status: filter }),
    countContactMessages(),
  ]);

  const statusLabel = (status: string) => {
    switch (status) {
      case "read":
        return t("contactStatusRead");
      case "replied":
        return t("contactStatusReplied");
      case "spam":
        return t("contactStatusSpam");
      default:
        return t("contactStatusOpen");
    }
  };

  const errorMessage =
    error === "invalid_transition"
      ? t("contactErrorInvalidTransition")
      : error === "not_found"
        ? t("contactErrorNotFound")
        : error
          ? t("contactErrorGeneric")
          : null;

  const transitionsFor = (status: string): Array<{ value: ContactStatus; label: string }> => {
    switch (status) {
      case "open":
        return [
          { value: "read", label: t("contactMarkRead") },
          { value: "replied", label: t("contactMarkReplied") },
          { value: "spam", label: t("contactMarkSpam") },
        ];
      case "read":
        return [
          { value: "replied", label: t("contactMarkReplied") },
          { value: "spam", label: t("contactMarkSpam") },
        ];
      case "replied":
        return [
          { value: "read", label: t("contactMarkRead") },
          { value: "spam", label: t("contactMarkSpam") },
        ];
      default:
        return [{ value: "open", label: t("contactRestore") }];
    }
  };

  return (
    <div className="space-y-6" data-testid="admin-contact">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">{t("contact")}</h1>
        <p className="mt-1 text-xs text-slate-500">{t("contactSubtitle")}</p>
      </div>

      {updated && (
        <p
          data-testid="contact-updated"
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800"
        >
          {t("contactUpdated")}
        </p>
      )}
      {errorMessage && (
        <p
          data-testid="contact-error"
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-800"
        >
          {errorMessage}
        </p>
      )}

      <nav
        className="flex flex-wrap items-center gap-2 text-xs font-semibold"
        aria-label={t("contact")}
      >
        <Link
          href={`/${locale}/admin/contact`}
          data-testid="contact-filter-open"
          className={`rounded-md px-3 py-1.5 ${filter === "open" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
        >
          {t("contactStatusOpen")} ({totals.open})
        </Link>
        {CONTACT_STATUSES.filter((status): status is ContactStatus => status !== "open").map(
          (status) => (
            <Link
              key={status}
              href={`/${locale}/admin/contact?status=${status}`}
              data-testid={`contact-filter-${status}`}
              className={`rounded-md px-3 py-1.5 ${filter === status ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
            >
              {statusLabel(status)} ({totals[status]})
            </Link>
          ),
        )}
        <Link
          href={`/${locale}/admin/contact?status=all`}
          data-testid="contact-filter-all"
          className={`rounded-md px-3 py-1.5 ${filter === "all" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
        >
          {t("contactFilterAll")} ({totals.total})
        </Link>
      </nav>

      {messages.length === 0 ? (
        <p
          data-testid="contact-empty"
          className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500"
        >
          {t("contactEmpty")}
        </p>
      ) : (
        <ul className="space-y-4">
          {messages.map((message) => (
            <li
              key={message.id}
              data-testid={`contact-row-${message.id}`}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {message.subject || t("contactDetail")}
                    {message.orderNumber ? ` · ${message.orderNumber}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {message.name} ·{" "}
                    <a href={`mailto:${message.email}`} className="underline">
                      {message.email}
                    </a>{" "}
                    · {new Date(message.createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wide">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                    {statusLabel(message.status)}
                  </span>
                  {message.notificationStatus === "failed" ? (
                    <span
                      data-testid="contact-notification-failed"
                      className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800"
                    >
                      {t("contactNotificationFailed")}
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-50 px-2 py-0.5 text-slate-500">
                      {t("contactNotificationStatus")}: {message.notificationStatus}
                    </span>
                  )}
                </div>
              </div>

              <p
                data-testid={`contact-body-${message.id}`}
                className="mt-4 whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm text-slate-700"
              >
                {message.body}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {transitionsFor(message.status).map((transition) => (
                  <form key={transition.value} action={updateContactStatusAction}>
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="id" value={message.id} />
                    <input type="hidden" name="status" value={transition.value} />
                    <button
                      type="submit"
                      data-testid={`contact-transition-${transition.value}-${message.id}`}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {transition.label}
                    </button>
                  </form>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs text-slate-400">{t("contactSpamNote")}</p>
    </div>
  );
}
