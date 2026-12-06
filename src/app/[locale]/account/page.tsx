import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { orders, deliverables, bookings, users } from "@/infrastructure/db/schema";
import { eq, desc } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { logoutAction } from "@/app/actions/auth";
import { changeCustomerPasswordAction, toggleCustomerMfaAction } from "@/app/actions/portal";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import DeliverableDownloadButton from "../orders/[orderNumber]/download-button";
import { isFallbackDeliverable, isSkippedDeliverable } from "@/modules/ai-deliverables/cost-controls";

interface AccountPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export default async function AccountPage({ params, searchParams }: AccountPageProps) {
  const { locale } = await params;
  const { tab = "overview" } = await searchParams;
  const sessionUser = await getCurrentUser();

  if (!sessionUser) {
    redirect(`/${locale}/login`);
  }

  const [dbUser] = await db.select().from(users).where(eq(users.id, sessionUser.id)).limit(1);
  const t = await getTranslations({ locale, namespace: "Account" });
  const tAuth = await getTranslations({ locale, namespace: "Auth" });
  const tBooking = await getTranslations({ locale, namespace: "Booking" });

  const userOrders = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, sessionUser.id))
    .orderBy(desc(orders.createdAt));

  const userDeliverables = await db
    .select()
    .from(deliverables)
    .where(eq(deliverables.userId, sessionUser.id))
    .orderBy(desc(deliverables.createdAt));
  // ISS-157: budget-skipped rows have no file and are not customer-facing.
  const visibleDeliverables = userDeliverables.filter(
    (item) => !isSkippedDeliverable(item.metadata as Record<string, unknown>)
  );

  const userBookings = await db
    .select()
    .from(bookings)
    .where(eq(bookings.userId, sessionUser.id))
    .orderBy(desc(bookings.scheduledStartAt));

  const tabs = [
    { id: "overview", label: t("tabOverview") },
    { id: "sessions", label: t("tabSessions") },
    { id: "orders", label: t("tabOrders") },
    { id: "deliverables", label: t("tabDeliverables") },
    { id: "security", label: t("tabSecurity") },
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6">
        <div>
          <h1 className="text-3xl font-extrabold text-zinc-900">{t("title")}</h1>
          <p className="mt-1 text-sm text-zinc-600">
            {sessionUser.email} · <span className="font-semibold uppercase">{sessionUser.role}</span>
          </p>
        </div>
        <div className="flex items-center gap-3">
          {can(sessionUser.role, "portal:access") && (
            <Link
              href={`/${locale}/admin`}
              className="rounded-md bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
            >
              {tAuth("adminLink")}
            </Link>
          )}
          <form action={logoutAction}>
            <button
              type="submit"
              className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              {tAuth("logout")}
            </button>
          </form>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-zinc-200 pb-3">
        {tabs.map((item) => (
          <Link
            key={item.id}
            href={`/${locale}/account?tab=${item.id}`}
            className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
              tab === item.id
                ? "bg-zinc-900 text-white"
                : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </div>

      {/* Tab Content */}
      <div className="mt-8">
        {tab === "overview" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-zinc-200 bg-white p-6">
              <p className="text-xs font-bold uppercase text-zinc-500">{t("tabOrders")}</p>
              <p className="mt-2 text-3xl font-extrabold text-zinc-900">{userOrders.length}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-6">
              <p className="text-xs font-bold uppercase text-zinc-500">{t("tabSessions")}</p>
              <p className="mt-2 text-3xl font-extrabold text-zinc-900">{userBookings.length}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-6">
              <p className="text-xs font-bold uppercase text-zinc-500">{t("tabDeliverables")}</p>
              <p className="mt-2 text-3xl font-extrabold text-zinc-900">{visibleDeliverables.length}</p>
            </div>
          </div>
        )}

        {tab === "sessions" && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6">
            <h2 className="text-lg font-bold text-zinc-900">{t("tabSessions")}</h2>
            {userBookings.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-500">{tBooking("noBookings")}</p>
            ) : (
              <div className="mt-4 space-y-4">
                {userBookings.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-zinc-200 p-4">
                    <div>
                      <p className="font-mono text-sm font-bold text-zinc-900">{b.bookingNumber}</p>
                      <p className="text-xs text-zinc-600">
                        {new Date(b.scheduledStartAt).toUTCString()} ({b.durationMinutes} min)
                      </p>
                      <span className="mt-1 inline-block rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold capitalize">
                        {b.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {b.meetingUrl && (
                        <a
                          href={b.meetingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          {tBooking("joinVideoCall")}
                        </a>
                      )}
                      {b.voiceOnlyUrl && (
                        <a
                          href={b.voiceOnlyUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded border border-zinc-300 px-3 py-1.5 text-xs font-semibold text-zinc-700"
                        >
                          {tBooking("joinVoiceOnly")}
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "orders" && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6">
            <h2 className="text-lg font-bold text-zinc-900">{t("orderHistory")}</h2>
            {userOrders.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-500">{t("noOrders")}</p>
            ) : (
              <div className="mt-4 divide-y divide-zinc-200">
                {userOrders.map((ord) => (
                  <div key={ord.id} className="flex items-center justify-between py-4 text-sm">
                    <div>
                      <p className="font-mono font-bold text-zinc-900">{ord.orderNumber}</p>
                      <p className="text-xs text-zinc-500 capitalize">{ord.status}</p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-semibold">
                        {formatMoney(ord.totalInCents, ord.currency as CurrencyCode, locale)}
                      </span>
                      <Link
                        href={`/${locale}/orders/${ord.orderNumber}`}
                        className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        {t("viewOrder")}
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "deliverables" && (
          <div className="rounded-xl border border-zinc-200 bg-white p-6">
            <h2 className="text-lg font-bold text-zinc-900">{t("downloadDeliverables")}</h2>
            {visibleDeliverables.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-500">{t("noDeliverables")}</p>
            ) : (
              <div className="mt-4 space-y-3">
                {visibleDeliverables.map((d) => (
                  <div key={d.id} className="flex items-center justify-between rounded-lg border border-zinc-200 p-4">
                    <div>
                      <p className="font-semibold text-zinc-900">{d.title}</p>
                      <p className="text-xs text-zinc-500">{d.contentType}</p>
                      {/* ISS-157: deterministic fallback output is labelled, never disguised. */}
                      {isFallbackDeliverable(d.metadata as Record<string, unknown>) && (
                        <p
                          className="mt-1 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                          data-testid={`fallback-badge-${d.id}`}
                        >
                          {t("fallbackBadge")}
                        </p>
                      )}
                    </div>
                    <DeliverableDownloadButton deliverableId={d.id} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "security" && (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-200 bg-white p-6">
              <h2 className="text-base font-bold text-zinc-900">{t("changePassword")}</h2>
              <form action={changeCustomerPasswordAction} className="mt-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700">{t("newPassword")}</label>
                  <input
                    type="password"
                    name="newPassword"
                    minLength={8}
                    required
                    className="mt-1 w-full rounded border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white"
                >
                  {t("updatePasswordButton")}
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-6">
              <h2 className="text-base font-bold text-zinc-900">{t("mfaTitle")}</h2>
              <p className="mt-1 text-xs text-zinc-600">
                Status: <strong>{dbUser?.mfaEnabled ? t("mfaEnabled") : t("mfaDisabled")}</strong>
              </p>
              {dbUser?.mfaEnabled && dbUser.mfaSecret && (
                <p className="mt-2 rounded bg-zinc-100 p-2 font-mono text-xs text-zinc-800">
                  Secret: {dbUser.mfaSecret}
                </p>
              )}
              <form action={toggleCustomerMfaAction} className="mt-4">
                <input
                  type="hidden"
                  name="mfaAction"
                  value={dbUser?.mfaEnabled ? "disable" : "enable"}
                />
                <button
                  type="submit"
                  className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-50"
                >
                  {dbUser?.mfaEnabled ? t("disableMfa") : t("enableMfa")}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
