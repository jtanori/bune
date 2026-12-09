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
import { isFallbackDeliverable, isSkippedDeliverable } from "@/modules/ai-deliverables/cost-controls";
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

  const [order] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumber)).limit(1);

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
    Boolean(order) &&
    hasValidStoredProof(cookieStore.get(ORDER_PROOF_COOKIE)?.value, order!.id);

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
    (item) => !isSkippedDeliverable(item.metadata as Record<string, unknown>)
  );

  const content = (
    <div className="mx-auto max-w-3xl px-4 py-12">
      {placed === "1" && <ClearCartOnMount />}
      {payment === "payment_not_configured" && (
        <div
          role="status"
          data-testid="payment-notice"
          className="mb-6 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-medium text-sky-800"
        >
          {tCheckout("paymentNotConfigured")}
        </div>
      )}
      <div className="rounded-lg border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">{t("confirmed")}</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {t("orderNumber")}: <span className="font-mono font-medium text-zinc-900">{order.orderNumber}</span>
            </p>
          </div>
          <span className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 capitalize">
            {order.status}
          </span>
        </div>

        {/* Deliverables Section */}
        {visibleDeliverables.length > 0 && (
          <div className="mt-8 rounded-lg bg-zinc-50 p-6 border border-zinc-200">
            <h2 className="text-base font-semibold text-zinc-900">{t("download")}</h2>
            <div className="mt-4 space-y-3">
              {visibleDeliverables.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-md bg-white p-4 shadow-sm border border-zinc-200"
                >
                  <div>
                    <p className="font-medium text-zinc-900">{item.title}</p>
                    <p className="text-xs text-zinc-500">{item.contentType}</p>
                    {/* ISS-157: a provider outage must be visible, not silent. */}
                    {isFallbackDeliverable(item.metadata as Record<string, unknown>) && (
                      <p
                        className="mt-1 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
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
          <h2 className="text-base font-semibold text-zinc-900">{t("items")}</h2>
          <ul className="mt-4 divide-y divide-zinc-100 border-t border-b border-zinc-100">
            {items.map((item) => (
              <li key={item.id} className="flex items-center justify-between py-4 text-sm">
                <div>
                  <p className="font-medium text-zinc-900">{item.productTitle}</p>
                  <p className="text-zinc-500">
                    {item.variantName} × {item.quantity}
                  </p>
                  {/* Immutable customization snapshot (ISS-115) */}
                  {item.optionsSnapshot.length > 0 && (
                    <div className="mt-1 space-y-0.5">
                      {item.optionsSnapshot.map((option) => (
                        <p key={option.optionId} className="text-xs text-zinc-600">
                          {option.optionName}: {option.text ?? option.valueLabel ?? ""}
                          {option.priceDeltaInCents > 0 && (
                            <span className="ml-1 font-semibold text-emerald-700">
                              +{formatMoney(option.priceDeltaInCents, order.currency as CurrencyCode, locale)}
                            </span>
                          )}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                <p className="font-medium text-zinc-900">
                  {formatMoney(item.totalPriceInCents, order.currency as CurrencyCode, locale)}
                </p>
              </li>
            ))}
          </ul>

          <div className="mt-6 space-y-2 text-sm text-zinc-600">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatMoney(order.subtotalInCents, order.currency as CurrencyCode, locale)}</span>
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
                <span>{formatMoney(order.shippingInCents, order.currency as CurrencyCode, locale)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-zinc-200 pt-3 text-base font-bold text-zinc-900">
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

