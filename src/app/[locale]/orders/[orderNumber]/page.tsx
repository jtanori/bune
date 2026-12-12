import { db } from "@/infrastructure/db/client";
import { orders, orderItems, deliverables } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { canAccessOrder } from "@/modules/orders/authorization";
import { ORDER_PROOF_COOKIE, hasValidStoredProof } from "@/modules/orders/order-proof";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import DeliverableDownloadButton from "./download-button";
import ClearCartOnMount from "./clear-cart-on-mount";
import {
  isFallbackDeliverable,
  isSkippedDeliverable,
} from "@/modules/ai-deliverables/cost-controls";
import { CommerceScreen } from "@/themes/screen-registry";
import { toOrderConfirmationScreenProps } from "@/themes/screen-props";

interface OrderPageProps {
  params: Promise<{
    locale: string;
    orderNumber: string;
  }>;
  searchParams: Promise<{ placed?: string; payment?: string }>;
}

export default async function OrderPage({ params, searchParams }: OrderPageProps) {
  const { locale, orderNumber } = await params;
  const { placed, payment } = await searchParams;
  const t = await getTranslations({ locale, namespace: "orders" });
  const tCheckout = await getTranslations({ locale, namespace: "Checkout" });

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);

  // ISS-181 / ACCOUNT-AUDIT U-C02. This page rendered any order to anyone, and
  // order numbers are guessable (`ORD-${Date.now().toString(36)}-${4 chars}`),
  // so items, money and deliverable download buttons were enumerable.
  //
  // Authorization is delegated to the same module the API route uses, so the
  // page and the route cannot drift again. A missing order and "not yours" are
  // the same 404 — a distinguishable response would confirm existence, which
  // is what makes enumeration worth attempting.
  const [caller, cookieStore] = await Promise.all([getCurrentUser(), cookies()]);
  const access = canAccessOrder(order ?? null, caller, {
    // A guest proves possession of the confirmation link via the signed cookie
    // set at checkout. No email form: the buyer just finished paying, and
    // asking them to retype their address here is friction for no security.
    email: null,
  });

  const hasProof =
    Boolean(order) && hasValidStoredProof(cookieStore.get(ORDER_PROOF_COOKIE)?.value, order!.id);

  if (!order || (!access.allowed && !hasProof)) {
    notFound();
  }

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const orderDeliverables = await db
    .select()
    .from(deliverables)
    .where(eq(deliverables.orderId, order.id));
  // ISS-157: budget-skipped rows carry no file and must never appear as downloads.
  const visibleDeliverables = orderDeliverables.filter(
    (item) => !isSkippedDeliverable(item.metadata as Record<string, unknown>),
  );

  const content = (
    <div className="mx-auto max-w-3xl px-4 py-12">
      {placed === "1" && <ClearCartOnMount />}
      {payment === "payment_not_configured" && (
        <div
          role="status"
          data-testid="payment-notice"
          className="mb-6 rounded-xl border border-status-info-border bg-status-info-bg px-4 py-3 text-sm font-medium text-status-info-fg"
        >
          {tCheckout("paymentNotConfigured")}
        </div>
      )}
      <div className="rounded-lg border border-border-subtle bg-surface-card p-8 shadow-sm">
        <div className="flex items-center justify-between border-b border-border-subtle pb-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-fg-default">{t("confirmed")}</h1>
            <p className="mt-1 text-sm text-fg-muted">
              {t("orderNumber")}:{" "}
              <span className="font-mono font-medium text-fg-default">{order.orderNumber}</span>
            </p>
          </div>
          <span className="inline-flex items-center rounded-full bg-status-success-bg px-3 py-1 text-xs font-medium text-status-success-fg capitalize">
            {order.status}
          </span>
        </div>

        {/* Deliverables Section */}
        {visibleDeliverables.length > 0 && (
          <div className="mt-8 rounded-lg bg-surface-sunken p-6 border border-border-subtle">
            <h2 className="text-base font-semibold text-fg-default">{t("download")}</h2>
            <div className="mt-4 space-y-3">
              {visibleDeliverables.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-md bg-surface-card p-4 shadow-sm border border-border-subtle"
                >
                  <div>
                    <p className="font-medium text-fg-default">{item.title}</p>
                    <p className="text-xs text-fg-muted">{item.contentType}</p>
                    {/* ISS-157: a provider outage must be visible, not silent. */}
                    {isFallbackDeliverable(item.metadata as Record<string, unknown>) && (
                      <p
                        className="mt-1 inline-flex rounded-full bg-status-warning-bg px-2 py-0.5 text-2xs font-medium text-status-warning-fg"
                        data-testid={`fallback-badge-${item.id}`}
                      >
                        {t("fallbackBadge")}
                      </p>
                    )}
                  </div>
                  <DeliverableDownloadButton deliverableId={item.id} />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Itemized Order Breakdown */}
        <div className="mt-8">
          <h2 className="text-base font-semibold text-fg-default">{t("items")}</h2>
          <ul className="mt-4 divide-y divide-border-subtle border-t border-b border-border-subtle">
            {items.map((item) => (
              <li key={item.id} className="flex items-center justify-between py-4 text-sm">
                <div>
                  <p className="font-medium text-fg-default">{item.productTitle}</p>
                  <p className="text-fg-muted">
                    {item.variantName} × {item.quantity}
                  </p>
                  {/* Immutable customization snapshot (ISS-115) */}
                  {item.optionsSnapshot.length > 0 && (
                    <div className="mt-1 space-y-0.5">
                      {item.optionsSnapshot.map((option) => (
                        <p key={option.optionId} className="text-xs text-fg-muted">
                          {option.optionName}: {option.text ?? option.valueLabel ?? ""}
                          {option.priceDeltaInCents > 0 && (
                            <span className="ml-1 font-semibold text-status-success-fg">
                              +
                              {formatMoney(
                                option.priceDeltaInCents,
                                order.currency as CurrencyCode,
                                locale,
                              )}
                            </span>
                          )}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                <p className="font-medium text-fg-default">
                  {formatMoney(item.totalPriceInCents, order.currency as CurrencyCode, locale)}
                </p>
              </li>
            ))}
          </ul>

          <div className="mt-6 space-y-2 text-sm text-fg-muted">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>
                {formatMoney(order.subtotalInCents, order.currency as CurrencyCode, locale)}
              </span>
            </div>
            {order.taxInCents > 0 && (
              <div className="flex justify-between">
                <span>Tax</span>
                <span>{formatMoney(order.taxInCents, order.currency as CurrencyCode, locale)}</span>
              </div>
            )}
            {order.shippingInCents > 0 && (
              <div className="flex justify-between">
                <span>Shipping</span>
                <span>
                  {formatMoney(order.shippingInCents, order.currency as CurrencyCode, locale)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-border-subtle pt-3 text-base font-bold text-fg-default">
              <span>Total</span>
              <span>{formatMoney(order.totalInCents, order.currency as CurrencyCode, locale)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <CommerceScreen
      name="OrderConfirmationScreen"
      props={toOrderConfirmationScreenProps({
        locale,
        orderNumber: order.orderNumber,
        totalInCents: order.totalInCents,
        currency: order.currency,
        status: order.status,
        items: items.map((item) => ({
          title: item.productTitle,
          quantity: item.quantity,
          unitPriceInCents: item.unitPriceInCents,
        })),
        deliverables: visibleDeliverables.map((item) => ({
          id: item.id,
          title: item.title,
          contentType: item.contentType,
          isFallback: isFallbackDeliverable(item.metadata as Record<string, unknown>),
        })),
      })}
      fallback={content}
    />
  );
}
