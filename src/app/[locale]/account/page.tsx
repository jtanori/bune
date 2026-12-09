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
import { cancelAccountDeletionAction, requestAccountDeletionAction } from "@/app/actions/privacy";
import { getActiveAccountDeletion } from "@/modules/privacy/deletion";
import { deletionErrorMessage, deletionPanelState, resolveDeletionNotice } from "./account-labels";
import {
  isFallbackDeliverable,
  isSkippedDeliverable,
} from "@/modules/ai-deliverables/cost-controls";
import { Button } from "@/components/ui/button";
import { AccountSurface } from "@/components/surfaces/account/account-surface";
import {
  AccountDeliverableList,
  AccountOrderList,
  AccountSecurityPanel,
  AccountSessionList,
} from "@/components/surfaces/account/account-sections";
import DeliverableDownloadButton from "../orders/[orderNumber]/download-button";

interface AccountPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    tab?: string;
    deletionRequested?: string;
    deletionCancelled?: string;
    deletionError?: string;
  }>;
}

/**
 * The account route (ISS-203).
 *
 * Responsibilities that stay here (§5.7): the session check and redirect, the
 * four queries, the tab choice, money formatting for the rows, and passing the
 * two server actions. The presentation lives in
 * `src/components/surfaces/account/*`, which cannot reach the session or the DB.
 */
export default async function AccountPage({ params, searchParams }: AccountPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const { tab = "overview" } = query;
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
    (item) => !isSkippedDeliverable(item.metadata as Record<string, unknown>),
  );

  const userBookings = await db
    .select()
    .from(bookings)
    .where(eq(bookings.userId, sessionUser.id))
    .orderBy(desc(bookings.scheduledStartAt));

  const activeDeletion = await getActiveAccountDeletion(sessionUser.id);
  const deletionError = deletionErrorMessage(query.deletionError, t);
  const deletionNotice = resolveDeletionNotice(query, t);
  const deletionState = deletionPanelState(activeDeletion, locale);

  const tabs = [
    { id: "overview", label: t("tabOverview") },
    { id: "sessions", label: t("tabSessions") },
    { id: "orders", label: t("tabOrders") },
    { id: "deliverables", label: t("tabDeliverables") },
    { id: "security", label: t("tabSecurity") },
  ].map((item) => ({
    ...item,
    href: `/${locale}/account?tab=${item.id}`,
    current: tab === item.id,
    testId: `account-tab-${item.id}`,
  }));

  const identity = (
    <>
      {sessionUser.email} · <span className="font-semibold uppercase">{sessionUser.role}</span>
    </>
  );

  const utilities = (
    <>
      {can(sessionUser.role, "portal:access") && (
        <Button asChild variant="primary" size="sm">
          <Link href={`/${locale}/admin`}>{tAuth("adminLink")}</Link>
        </Button>
      )}
      <form action={logoutAction}>
        <Button type="submit" variant="outline" size="sm">
          {tAuth("logout")}
        </Button>
      </form>
    </>
  );

  const metrics = [
    {
      id: "orders",
      label: t("tabOrders"),
      value: userOrders.length,
      testId: "account-metric-orders",
    },
    {
      id: "sessions",
      label: t("tabSessions"),
      value: userBookings.length,
      testId: "account-metric-sessions",
    },
    {
      id: "deliverables",
      label: t("tabDeliverables"),
      value: visibleDeliverables.length,
      testId: "account-metric-deliverables",
    },
  ];

  return (
    <AccountSurface
      title={t("title")}
      identity={identity}
      utilities={utilities}
      activeTab={tab}
      tabs={tabs}
      navLabel={t("title")}
      metrics={metrics}
      sessions={
        <AccountSessionList
          rows={userBookings.map((booking) => ({
            id: booking.id,
            bookingNumber: booking.bookingNumber,
            scheduledStartAt: booking.scheduledStartAt,
            durationMinutes: booking.durationMinutes,
            status: booking.status,
            meetingUrl: booking.meetingUrl,
            voiceOnlyUrl: booking.voiceOnlyUrl,
          }))}
          title={t("tabSessions")}
          emptyLabel={tBooking("noBookings")}
          emptyHint={t("noSessionsHint")}
          joinVideoLabel={tBooking("joinVideoCall")}
          joinVoiceLabel={tBooking("joinVoiceOnly")}
        />
      }
      orders={
        <AccountOrderList
          rows={userOrders.map((order) => ({
            id: order.id,
            orderNumber: order.orderNumber,
            status: order.status,
            totalInCents: order.totalInCents,
            currency: order.currency,
            href: `/${locale}/orders/${order.orderNumber}`,
          }))}
          title={t("orderHistory")}
          emptyLabel={t("noOrders")}
          emptyHint={t("noOrdersHint")}
          viewLabel={t("viewOrder")}
          caption={t("orderHistory")}
          locale={locale}
        />
      }
      deliverables={
        <AccountDeliverableList
          rows={visibleDeliverables.map((item) => ({
            id: item.id,
            title: item.title,
            contentType: item.contentType,
            isFallback: isFallbackDeliverable(item.metadata as Record<string, unknown>),
          }))}
          title={t("downloadDeliverables")}
          emptyLabel={t("noDeliverables")}
          emptyHint={t("noDeliverablesHint")}
          fallbackLabel={t("fallbackBadge")}
          renderAction={(row) => <DeliverableDownloadButton deliverableId={row.id} />}
        />
      }
      security={
        <AccountSecurityPanel
          passwordTitle={t("changePassword")}
          passwordLabel={t("newPassword")}
          passwordButton={t("updatePasswordButton")}
          passwordAction={changeCustomerPasswordAction}
          mfaTitle={t("mfaTitle")}
          statusLabel={t("statusLabel")}
          mfaEnabled={Boolean(dbUser?.mfaEnabled)}
          enabledLabel={t("mfaEnabled")}
          disabledLabel={t("mfaDisabled")}
          mfaSecret={dbUser?.mfaEnabled ? dbUser.mfaSecret : null}
          secretLabel={t("mfaSecretLabel")}
          enableLabel={t("enableMfa")}
          disableLabel={t("disableMfa")}
          mfaAction={toggleCustomerMfaAction}
          mfaActionValue={dbUser?.mfaEnabled ? "disable" : "enable"}
          dataTitle={t("dataTitle")}
          dataDescription={t("dataDescription")}
          dataButton={t("dataButton")}
          dataHref="/api/v1/account/export"
          deletion={{
            locale,
            title: t("deletionTitle"),
            description: t("deletionDescription"),
            passwordLabel: t("deletionPasswordLabel"),
            totpLabel: t("deletionTotpLabel"),
            confirmationLabel: t("deletionConfirmationLabel"),
            confirmationHint: t("deletionConfirmationHint"),
            submitLabel: t("deletionSubmit"),
            requestAction: requestAccountDeletionAction,
            cancelAction: cancelAccountDeletionAction,
            cancelLabel: t("deletionCancel"),
            scheduledFor: deletionState.scheduledFor,
            blocked: deletionState.blocked,
            executing: deletionState.executing,
            scheduledLabel: t("deletionScheduled"),
            blockedLabel: t("deletionBlocked"),
            executingLabel: t("deletionExecuting"),
            error: deletionError,
            notice: deletionNotice,
          }}
        />
      }
    />
  );
}
